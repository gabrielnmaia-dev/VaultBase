# VaultBase

Backend local-first para uma vault de notas em Markdown. Junta a simplicidade do
Obsidian (arquivos `.md`, links `[[ ]]`, backlinks, sem lock-in) com a ideia de
propriedades do Notion, mantendo os arquivos como fonte da verdade.

**Status:** Fase 1, somente leitura de notas. O SQLite é apenas um índice e pode
ser apagado e reconstruído a qualquer momento.

## O que já funciona

- Indexação incremental de uma vault em SQLite.
- Extração de título, tags, propriedades e links `[[Alvo]]`, `[[Alvo|alias]]` e
  `[[Alvo#seção]]`.
- Backlinks por nome de arquivo, sem diferenciar maiúsculas de minúsculas.
- API HTTP local com notas, tags, backlinks e rebuild do índice.
- Reindexação automática ao subir a aplicação.
- Watcher opcional, com `PollingObserver` para bind mounts no Docker Desktop.
- Caminhos validados contra path traversal e symlinks para fora da vault.
- Testes com vault e banco temporários; a vault real nunca é tocada.

## Stack

- Python 3.12
- FastAPI + Uvicorn
- `sqlite3` da stdlib, sem ORM
- `python-frontmatter` para YAML
- `watchdog` para o watcher
- Pytest e Ruff
- Docker + Docker Compose

## Arquitetura

```mermaid
flowchart LR
    Client[Cliente local] -->|HTTP 127.0.0.1:8000| API[FastAPI]
    API --> Routers[api/]
    Routers --> Services[services/]
    Services --> Core[core/]
    Core --> Vault[(vault/*.md)]
    Core --> SQLite[(data/index.db)]
    Watcher[core/watcher.py] --> Core
    Lifespan[lifespan] --> Core
```

Regra de dependência: `api -> services -> core`. `app/core/` não importa FastAPI
e pode ser testado sozinho.

Mais detalhes em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) e decisões em
[`docs/DECISIONS.md`](docs/DECISIONS.md).

## Endpoints

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/health` | Status da API. |
| `GET` | `/notes` | Lista notas. Filtro opcional: `?tag=dev`. |
| `GET` | `/notes/{path}` | Detalhe da nota: corpo, tags, props e links. |
| `GET` | `/notes/{path}/backlinks` | Notas que apontam para ela. |
| `GET` | `/tags` | Lista de tags únicas. |
| `POST` | `/index/rebuild` | Reconstrói o índice a partir da vault. |

Caminhos são relativos à vault e usam `/`, por exemplo `sub/nota.md`.
A documentação interativa fica em `http://127.0.0.1:8000/docs`.

## Como rodar

```bash
cp .env.example .env
docker compose up --build
```

A API sobe em `http://127.0.0.1:8000`. Coloque suas notas em `vault/`; o índice
fica em `data/index.db`.

### Variáveis de ambiente

| Variável | Padrão | Uso |
| --- | --- | --- |
| `VAULT_PATH` | `./vault` | Caminho da vault fora do Docker. |
| `DB_PATH` | `./data/index.db` | Caminho do índice fora do Docker. |
| `WATCHER_ENABLED` | `1` | `1` liga o watcher, `0` desliga. |
| `WATCHER_POLLING` | `0` | `1` usa `PollingObserver` (recomendado no Docker Desktop do Mac). |
| `HOST_UID` | `1000` | Usuário do host usado pelo container. |
| `HOST_GID` | `1000` | Grupo do host usado pelo container. |

Dentro do Docker Compose os caminhos são fixados em `/vault` e `/data`.

## Exemplos

```bash
curl http://127.0.0.1:8000/health
curl http://127.0.0.1:8000/notes
curl "http://127.0.0.1:8000/notes?tag=projeto"
curl http://127.0.0.1:8000/notes/ideia.md
curl http://127.0.0.1:8000/notes/ideia.md/backlinks
curl http://127.0.0.1:8000/tags
curl -X POST http://127.0.0.1:8000/index/rebuild
```

## Como a indexação funciona

1. A aplicação varre `vault/**/*.md`, ignorando qualquer pasta ou arquivo que
   comece com `.` (`.trash`, `.obsidian`, `.git`).
2. Compara o `mtime` do arquivo com `notes.updated_at`; só reindexa o que mudou.
3. Em uma transação por nota, apaga as filhas e faz upsert da nota, tags, props
   e links.
4. Remove do banco os caminhos que não existem mais no disco.
5. O watcher reindexa em `created`/`modified`, remove em `deleted` e troca o
   caminho em `moved`.

YAML inválido em uma nota gera aviso de log e não derruba a indexação das demais.

## Modelo de dados

| Tabela | Conteúdo |
| --- | --- |
| `notes` | `path`, `stem`, `title`, `body`, `updated_at`. |
| `tags` | `note_path` + `tag`. |
| `props` | `note_path` + `key` + `value` em texto (listas/dicts/datas serializados). |
| `links` | `source_path` + `target` cru, sem alias/seção. |

As tabelas filhas usam `ON DELETE CASCADE`. O schema é versionado por
`PRAGMA user_version`; quando a versão muda, o índice é recriado.

## Desenvolvimento

```bash
docker compose run --rm api pytest
docker compose run --rm api ruff check .
docker compose run --rm api ruff format .
docker compose up --build
```

Estrutura:

```text
app/
├── main.py          # app factory, routers e lifespan
├── config.py        # variáveis de ambiente
├── deps.py          # conexão SQLite por requisição
├── api/             # routers e schemas Pydantic
├── services/        # casos de uso
└── core/            # parser, vault, db, indexer e watcher
tests/               # testes com tmp_path
docs/                # arquitetura, decisões e plano
vault/               # vault de exemplo
data/                # índice SQLite (ignorado no git)
```

## Segurança e limites

- A API escuta em `127.0.0.1` no host.
- Todo caminho externo passa por `core/vault.py`.
- Apenas arquivos `.md` dentro da vault são aceitos.
- Nenhum conteúdo de nota é logado.
- Sem telemetria.

Fora de escopo nesta fase: escrita/edição de notas pela API, busca full-text,
embeddings, agentes, MCP, autenticação e UI.

## Commits

O projeto segue [Conventional Commits](https://www.conventionalcommits.org/):
`feat:`, `fix:`, `test:`, `docs:`, `chore:` e afins.
