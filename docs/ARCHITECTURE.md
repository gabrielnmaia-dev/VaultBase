# Arquitetura do VaultBase — Fases 1, 1.5, 3 e escrita de notas

## Visão geral

O backend é um índice local da vault. Os arquivos `.md` são a fonte da verdade;
o SQLite em `data/index.db` é descartável e pode ser reconstruído a qualquer
momento. A API permite leitura, escrita de notas (criação e edição completa),
databases `.vbase` e rebuild do índice; toda escrita passa pelo mesmo contrato
de concorrência otimista e escrita atômica.

A Fase 1.5 acrescenta busca full-text (FTS5), resolução determinística de links
e endpoints de grafo, sem sair do modelo local-first. A entrega atual adiciona
`POST /notes` e `PUT /notes/{path}` (ver adendo ao final), além da Fase 3
(Databases).

```mermaid
flowchart LR
    Client[Cliente local<br/>Tauri / HTTP] -->|127.0.0.1:8000| API[FastAPI<br/>app.main]
    API --> Routers[api/<br/>routers + schemas]
    Routers --> Services[services/<br/>casos de uso]
    Services --> Core[core/<br/>parser, vault, indexer, db,<br/>search, graph, watcher]
    Core --> Vault[(vault/<br/>arquivos .md)]
    Core --> SQLite[(data/index.db<br/>notes + FTS5)]
    Watcher[core/watcher.py] --> Core
    Lifespan[lifespan] --> Core
```

Regra de dependência: `api -> services -> core`. `core/` não importa FastAPI nem
nada de HTTP; é testável sozinho.

## Responsabilidade de cada módulo

| Módulo | Responsabilidade |
| --- | --- |
| `app/main.py` | Cria o app, registra routers e monta o lifespan (migração, reindexação + watcher). |
| `app/config.py` | Lê `VAULT_PATH`, `DB_PATH`, `WATCHER_ENABLED` e `WATCHER_POLLING` do ambiente. |
| `app/deps.py` | Dependências FastAPI: conexão SQLite por requisição e caminho da vault. |
| `app/api/` | Tradução HTTP: routers, validação de resposta com Pydantic e erros de domínio em HTTP. |
| `app/api/schemas.py` | Contratos Pydantic (`NoteDetail`, `SearchHit`, `GraphResponse`, ...). |
| `app/services/` | Casos de uso: notas, tags, busca, grafo, rebuild. |
| `app/core/parser.py` | Lê um `.md` e devolve título, tags, props, links e corpo; ignora code fences, crases inline e embeds. |
| `app/core/vault.py` | Resolve caminho relativo com segurança (sem traversal/symlink para fora). |
| `app/core/db.py` | Conexão SQLite, PRAGMAs, schema versionado, FTS5 e triggers. |
| `app/core/indexer.py` | Converte a vault em linhas do SQLite de forma incremental. |
| `app/core/search.py` | Monta a consulta FTS5 `MATCH` e executa busca com `snippet`/`bm25`. |
| `app/core/graph.py` | Resolve alvos de link por stem/sufixo de path e monta o grafo global/local em lote. |
| `app/core/watcher.py` | Observa a vault e reindexa/remove notas em tempo quase real (com debounce). |

## Modelo de dados

```mermaid
erDiagram
    notes ||--o{ tags : "note_path"
    notes ||--o{ props : "note_path"
    notes ||--o{ links : "source_path"
    notes ||--|| notes_fts : "rowid (virtual)"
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
    notes_fts {
        text path UNINDEXED
        text title
        text body
    }
```

- `path` é relativo à vault e usa `/`.
- `stem` é o nome do arquivo sem `.md`; a resolução de links usa o stem (sem
  diferenciar maiúsculas) e, quando o alvo contém `/`, o sufixo do path.
- `links.target` guarda só o alvo cru (`Alvo`, `pasta/Nota`, `Nota.md`), nunca o
  alias nem a seção. `target_path` não é gravado: a resolução acontece na
  consulta (ver `DECISIONS.md` D22).
- Filhas usam `ON DELETE CASCADE`; apagar a nota limpa tags, props e links.
- `notes_fts` é uma tabela virtual FTS5 **independente** (guarda o próprio
  conteúdo) com `tokenize = 'unicode61 remove_diacritics 2'`. É ligada a
  `notes.rowid` e mantida por triggers `AFTER INSERT/UPDATE/DELETE` em `notes`;
  o delete usa sempre `old.rowid`, nunca `path`.

## Fluxo de uma requisição

### Nota — `GET /notes/sub/nota.md`

1. FastAPI chama `get_db`, que abre uma conexão SQLite com `foreign_keys`,
   `WAL`, `synchronous = NORMAL` e `busy_timeout`.
2. O router de notas chama `services.notes.get_note`.
3. O service passa o caminho por `core.vault.resolve_note_path`: rejeita
   absoluto, `..`, ocultas, extensão diferente de `.md` e symlink para fora.
4. O service consulta `notes`, `tags`, `props` e `links` pelo `path` relativo.
5. O router devolve `NoteDetail`; 404 se não existir, 400 se o caminho for
   inválido.
6. O `finally` de `get_db` fecha a conexão.

### Busca — `GET /search?q=...&tag=...&limit=...&offset=...`

1. O router valida `q` (`min_length=1`), `limit` (1–50) e `offset` (≥ 0).
2. `services.search.search` delega para `core.search.search_notes`.
3. `build_match_query(q)` extrai palavras com `\w+`, coloca cada uma entre aspas
   duplas (protegendo símbolos como `+`, `-`, `"`, `:`, `(`) e adiciona `*` só
   na última palavra (prefixo), unidas por espaço (AND). Sem palavras, retorna
   `None` e a resposta é `200` com `[]`.
4. A consulta SQL (sempre parametrizada) faz `notes_fts MATCH ?`, junta com
   `notes` por `rowid`, calcula `snippet(notes_fts, 2, ...)` no corpo e ordena
   por `bm25(notes_fts, 0.0, 5.0, 1.0)` crescente (título pesa 5× o corpo).
5. Filtro opcional por tag usa `EXISTS` em `tags`. Não há N+1 nem concatenação
   de entrada do usuário no SQL.

### Grafo — `GET /graph`

1. O router repassa filtros (`tag`, `folder`, `include_unresolved`,
   `include_orphans`, `max_nodes` 1–10000) para `services.graph.get_graph`.
2. `core.graph.build_graph` faz 4 consultas em lote, independente do tamanho da
   vault: títulos das notas, tags, stems das notas e links. Não há consulta por
   nota/link.
3. Cada link é resolvido: alvo com `/` casa por sufixo do path; alvo simples
   casa por stem; empate escolhe o menor path e depois o alfabeticamente menor.
4. Nós visíveis recebem filtros de tag e pasta (prefixo com fronteira de pasta).
   Arestas só entram se as duas pontas estiverem visíveis; auto-links e
   duplicatas são ignorados. `include_unresolved=true` cria nós
   `unresolved:<alvo em minúsculas>` (sem filtros de tag/pasta).
5. `degree` = entradas + saídas no conjunto visível; órfãos saem se
   `include_orphans=false`. Acima de `max_nodes`, mantém os maiores `degree`
   (desempate por `id`) e marca `truncated=true`.
6. Resposta: `{nodes, edges, truncated}`, com nós ordenados por `id` e arestas
   por `(source, target)`.

### Grafo local — `GET /graph/local?path=...&depth=1..3`

1. `services.graph.get_local_graph` valida o caminho com
   `core.vault.resolve_note_path` (400 se inválido) e verifica se a nota existe
   no índice (404 se não existir).
2. `core.graph.build_local_graph` monta a adjacência não direcionada com os
   links resolvidos e faz BFS a partir da nota até `depth` (1–3).
3. Devolve o subgrafo induzido pelas notas visitadas (arestas com as duas pontas
   visitadas), mantendo a direção original das arestas. `degree` é medido dentro
   desse subgrafo. Nós não resolvidos não aparecem.

## Fluxo de indexação

### Na subida (`lifespan`)

1. Abre conexão e garante o schema (`init_schema`). Se `PRAGMA user_version` for
   menor que `SCHEMA_VERSION` (2), derruba triggers, `notes_fts` e tabelas do
   índice e recria o schema; a vault nunca é tocada.
2. `index_vault` varre `*.md`, ignorando qualquer parte do caminho que comece
   com `.` e symlinks que resolvem para fora da vault.
3. Compara o `mtime` com `notes.updated_at`; só reindexa o que mudou.
4. Remove do banco caminhos que não existem mais no disco.
5. Se o watcher estiver ligado, agenda a vault, inicia o observer e cria o
   handler com conexão própria.

### Manual (`POST /index/rebuild`)

1. `services.indexing.rebuild` garante o schema sob um lock global (serializa
   rebuilds concorrentes e evita disputa com o watcher).
2. Executa o mesmo `index_vault`.
3. É idempotente: rodar duas vezes não duplica notas, tags, props, links nem
   linhas da FTS.

### Watcher

1. `created`/`modified` de `.md` agendam a reindexação com debounce (0.5 s por
   caminho; os testes usam `debounce_seconds=0`).
2. `deleted` remove a nota (cascade limpa as filhas).
3. `moved` remove o caminho antigo e agenda a indexação do novo.
4. Eventos de pasta, não-`.md` e caminhos ocultos são ignorados.
5. A conexão do handler usa `check_same_thread=False` e um lock próprio, porque
   os timers de debounce rodam em threads separadas.

### Indexação de uma nota

1. Lê o `mtime` **antes** de parsear.
2. `parse_note` usa `python-frontmatter` e devolve metadados crus; links dentro
   de code fences/crases inline e embeds `![[...]]` são descartados.
3. Em uma transação (`with conn`): apaga filhas, faz upsert em `notes`, insere
   tags, props serializadas e links. O upsert dispara o trigger `notes_au`, que
   apaga a linha antiga da FTS por `old.rowid` e insere a nova por `new.rowid`.
4. Se o YAML estiver inválido, gera `ParseError`; o `index_vault` loga aviso e
   continua com as outras notas.

## Segurança

- Todo caminho externo passa por `core/vault.py`.
- Apenas `.md` dentro da vault; nada de `.obsidian`, `.trash`, `.git`.
- Symlink dentro da vault que resolve para fora é ignorado pelo indexador.
- Consultas de busca e grafo são parametrizadas; entrada do usuário nunca é
  concatenada no SQL.
- A API fica em `127.0.0.1` no host.
- Sem telemetria, sem log de conteúdo de nota.
- Nunca se roda `VACUUM` no índice.

## Fora de escopo na Fase 1/1.5 (histórico)

Escrita/edição de notas pela API, propriedades tipadas, embeddings/RAG, agentes,
MCP, autenticação e UI. Esses itens foram sendo entregues nos adendos abaixo.
Os pontos de extensão naturais são:

- `services/` para novos casos de uso;
- `core/vault.py` para escrita atômica futura;
- `core/graph.py` para materializar `target_path` se a resolução em consulta
  virar gargalo;
- `links.target` + `notes.stem` para evoluir a resolução de links;
- `POST /index/rebuild` e watcher para manter o índice atualizado.

---

# Adendo — Base mínima de escrita e Fase 3 (Databases)

## Visão geral

A Fase 3 acrescenta arquivos de definição `.vbase` (YAML), propriedades tipadas
no índice SQLite (`SCHEMA_VERSION = 4`, com `content_hash` na `notes`), motor de consulta em árvore com SQL
100% parametrizado e a base mínima de escrita da Fase 2 (`atomic_write_*`,
`version`/`ETag`, `If-Match` `412`/`428` e round-trip YAML via `ruamel.yaml`).

## Novos módulos

| Módulo | Responsabilidade |
| --- | --- |
| `app/core/yaml_rt.py` | Round-trip YAML com `ruamel.yaml` (preserva comentários, ordem e wikilinks entre aspas). |
| `app/core/props.py` | Inferência de tipo, coerção tolerante (`valid: false` sem quebrar), relações nas duas formas YAML e colunas indexadas. |
| `app/core/database_schema.py` | Validação Pydantic de `.vbase` (`DatabaseDefinition`, `ViewDefinition`, `PropertyDefinition`). |
| `app/core/query.py` | Compilação de árvore de filtros (`and`/`or`/folha), whitelist fechada de 13 operadores, limites de profundidade/nós, ordenação, paginação e grupos de board. |
| `app/services/databases.py` | Casos de uso de listagem, detalhe, consulta, criação, atualização (`If-Match` + round-trip) e criação de linha. |
| `app/api/databases.py` | Router `/databases` (`GET`, `POST`, `PUT`, `GET/POST .../rows`). |
| `frontend/src/features/databases/` | Views Tabela (`@tanstack/react-table` + `@tanstack/react-virtual`), Kanban (`@dnd-kit/core`), Calendário (CSS Grid), construtor de filtros, editor de propriedades e criação de `.vbase`. |

## Schema SQLite v3

- `props` agora tem `(note_path, key, value_json, value_type, value_text, value_num, value_date)` com índices compostos `(key, value_text)`, `(key, value_num)` e `(key, value_date)`.
- Nova tabela `databases(path, name, definition_json, errors_json, updated_at)`.
- `.vbase` **não** entra em `notes`, `notes_fts`, `tags`, `links` nem no grafo.

## Fluxo de escrita com concorrência otimista

1. Leitura (`GET /notes/{path}`, `GET /databases/{path}`, ou linhas de
   `/databases/{path}/rows`) devolve `version` (SHA-256 curto dos bytes) e
   header `ETag`.
2. Escrita (`PUT /notes/{path}`, `PATCH /notes/{path}/properties`,
   `PUT /databases/{path}`) exige `If-Match`; ausente retorna `428`, divergente
   retorna `412`.
3. `ruamel.yaml` atualiza apenas as chaves alteradas preservando comentários e
   corpo; wikilinks de relação são sempre gravados entre aspas.
4. `atomic_write_text` grava em `.tmp-*` no mesmo diretório, faz `fsync` e
   executa `os.replace`.
5. O índice SQLite é atualizado imediatamente na mesma requisição.

## Criação e edição completa de notas

- **`POST /notes`**: recebe `title`, `body`, `tags`, e opcionalmente `path` ou
  `folder`. O caminho é resolvido por `core/vault.py` (sem traversal, ocultas,
  symlink para fora ou extensão diferente de `.md`); pastas ausentes são
  criadas e um arquivo existente retorna `409` sem sobrescrita. O corpo é
  renderizado literalmente com o frontmatter novo (título/tags) e a nota é
  reindexada na mesma requisição, devolvendo `NoteDetail` + `ETag` (`201`).
- **`PUT /notes/{path}`**: atualiza `title`, `body`, `tags` e opcionalmente
  `set`/`unset` de propriedades. Exige `If-Match` com a `version` lida
  (`428` sem cabeçalho, `412` se o disco mudou). O frontmatter é editado em
  round-trip por `ruamel.yaml` (`update_note_content`), preservando comentários
  e ordem; a escrita é atômica e o índice é atualizado antes da resposta, que
  devolve `NoteDetail` + novo `ETag`.
- **Frontend**: `NoteView` alterna leitura/edição, exibe a nota em blocos
  (cabeçalho, corpo, propriedades) e mantém a `version` capturada ao entrar em
  edição para que um salvamento após alteração externa falhe com `412` em vez
  de sobrescrever. `NoteEditor` + `NoteProperties` cuidam do formulário,
  atalho `Ctrl/Cmd+S`, descarte com confirmação e feedback de salvamento;
  `CreateNoteDialog` cobre a criação com preview do caminho final.
