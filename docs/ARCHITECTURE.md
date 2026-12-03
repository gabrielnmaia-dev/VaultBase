# Arquitetura do VaultBase — Fase 1

## Visão geral

O backend é um índice local da vault. Os arquivos `.md` são a fonte da verdade;
o SQLite em `data/index.db` é descartável e pode ser reconstruído a qualquer
momento. A API é somente leitura, exceto por `POST /index/rebuild`.

```mermaid
flowchart LR
    Client[Cliente local<br/>Tauri / HTTP] -->|127.0.0.1:8000| API[FastAPI<br/>app.main]
    API --> Routers[api/<br/>routers + schemas]
    Routers --> Services[services/<br/>casos de uso]
    Services --> Core[core/<br/>parser, vault, indexer, db]
    Core --> Vault[(vault/<br/>arquivos .md)]
    Core --> SQLite[(data/index.db)]
    Watcher[core/watcher.py] --> Core
    Lifespan[lifespan] --> Core
```

Regra de dependência: `api -> services -> core`. `core/` não importa FastAPI nem
nada de HTTP; é testável sozinho.

## Responsabilidade de cada módulo

| Módulo | Responsabilidade |
| --- | --- |
| `app/main.py` | Cria o app, registra routers e monta o lifespan (reindexação + watcher). |
| `app/config.py` | Lê `VAULT_PATH`, `DB_PATH`, `WATCHER_ENABLED` e `WATCHER_POLLING` do ambiente. |
| `app/deps.py` | Dependências FastAPI: conexão SQLite por requisição e caminho da vault. |
| `app/api/` | Tradução HTTP: routers, validação de resposta com Pydantic e erros de domínio em HTTP. |
| `app/services/` | Casos de uso: listar/buscar notas, tags, backlinks e rebuild. |
| `app/core/parser.py` | Lê um `.md` e devolve título, tags, props, links e corpo. |
| `app/core/vault.py` | Resolve caminho relativo com segurança (sem traversal/symlink para fora). |
| `app/core/db.py` | Conexão SQLite, PRAGMAs e schema versionado. |
| `app/core/indexer.py` | Converte a vault em linhas do SQLite de forma incremental. |
| `app/core/watcher.py` | Observa a vault e reindexa/remove notas em tempo quase real. |

## Modelo de dados

```mermaid
erDiagram
    notes ||--o{ tags : "note_path"
    notes ||--o{ props : "note_path"
    notes ||--o{ links : "source_path"
    notes {
        text path PK
        text stem
        text title
        text body
        real updated_at
    }
    tags {
        text note_path FK
        text tag
    }
    props {
        text note_path FK
        text key
        text value
    }
    links {
        text source_path FK
        text target
    }
```

- `path` é relativo à vault e usa `/`.
- `stem` é o nome do arquivo sem `.md`; é usado para resolver backlinks.
- `links.target` guarda só o alvo (`Alvo`), nunca o alias nem a seção.
- Filhas usam `ON DELETE CASCADE`; apagar a nota limpa tags, props e links.

## Fluxo de uma requisição

Exemplo: `GET /notes/sub/nota.md`

1. FastAPI chama `get_db`, que abre uma conexão SQLite com `foreign_keys` e WAL.
2. O router de notas chama `services.notes.get_note`.
3. O service passa o caminho por `core.vault.resolve_note_path`: rejeita
   absoluto, `..`, ocultas, extensão diferente de `.md` e symlink para fora.
4. O service consulta `notes`, `tags`, `props` e `links` pelo `path` relativo.
5. O router devolve `NoteDetail`; se não existir, `NoteNotFound` vira 404; se o
   caminho for inválido, `UnsafePathError` vira 400.
6. O `finally` de `get_db` fecha a conexão.

## Fluxo de indexação

### Na subida (`lifespan`)

1. Abre conexão e garante o schema (`init_schema`).
2. `index_vault` varre `*.md`, ignorando qualquer parte do caminho que comece
   com `.`.
3. Compara o `mtime` com `notes.updated_at`; só reindexa o que mudou.
4. Remove do banco caminhos que não existem mais no disco.
5. Se o watcher estiver ligado, agenda a vault e inicia o observer.

### Manual (`POST /index/rebuild`)

1. `services.indexing.rebuild` garante o schema.
2. Executa o mesmo `index_vault`.
3. É idempotente: rodar duas vezes não duplica notas, tags, props nem links.

### Watcher

1. `created`/`modified` de `.md` reindexam a nota.
2. `deleted` remove a nota (cascade limpa as filhas).
3. `moved` remove o caminho antigo e indexa o novo.
4. Eventos de pasta, não-`.md` e caminhos ocultos são ignorados.

## Indexação de uma nota

1. Lê o `mtime` **antes** de parsear.
2. `parse_note` usa `python-frontmatter` e devolve metadados crus.
3. Em uma transação (`with conn`): apaga filhas, faz upsert em `notes`, insere
   tags, props serializadas e links.
4. Se o YAML estiver inválido, gera `ParseError`; o `index_vault` loga aviso e
   continua com as outras notas.

## Segurança

- Todo caminho externo passa por `core/vault.py`.
- Apenas `.md` dentro da vault; nada de `.obsidian`, `.trash`, `.git`.
- A API fica em `127.0.0.1` no host.
- Sem telemetria, sem log de conteúdo de nota.
- Escape de HTML da UI é responsabilidade da fase seguinte; o backend devolve
  texto puro.

## Fora de escopo nesta fase

Escrita/edição de notas pela API, busca full-text, embeddings/RAG, agentes,
MCP, autenticação e UI. Os pontos de extensão naturais são:

- `services/` para novos casos de uso;
- `core/vault.py` para escrita atômica futura;
- `links.target` + `notes.stem` para resolução de links mais sofisticada;
- `POST /index/rebuild` e watcher para manter o índice atualizado.
