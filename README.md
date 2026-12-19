# VaultBase

Backend local-first para uma vault de notas em Markdown. Junta a simplicidade do
Obsidian (arquivos `.md`, links `[[ ]]`, backlinks, sem lock-in) com a ideia de
propriedades do Notion, mantendo os arquivos como fonte da verdade.

**Status:** Fases 1, 1.5, 3 (Databases) e escrita de notas (criação e edição
completa pela UI). O SQLite é apenas um índice e pode ser apagado e
reconstruído a qualquer momento.

## O que já funciona

- Indexação incremental de uma vault em SQLite (schema v3).
- Extração de título, tags, propriedades e links `[[Alvo]]`, `[[Alvo|alias]]`,
  `[[Alvo#seção]]`, `[[pasta/Nota]]` e `[[Nota.md]]`.
- Embeds `![[arquivo]]` e links em code fences/crases inline são ignorados.
- Resolução de links por stem ou sufixo de path, sem diferenciar maiúsculas;
  backlinks usam a mesma resolução (auto-links ignorados).
- Busca full-text com FTS5 (`unicode61 remove_diacritics 2`), prefixo na última
  palavra, snippet no corpo e ranking `bm25` (título pesa mais que o corpo).
- Grafo global (`/graph`) com filtros de tag/pasta, órfãos, nós não resolvidos e
  truncamento; grafo local (`/graph/local`) por BFS não direcionado.
- API HTTP local com notas, tags, backlinks, busca, grafo e rebuild do índice.
- Escrita de notas: criação (`POST /notes`) e edição de título, corpo, tags e
  propriedades (`PUT /notes/{path}`) com escrita atômica, `If-Match`/ETag e
  round-trip de frontmatter via `ruamel.yaml`.
- Databases `.vbase` (Fase 3): propriedades tipadas, filtros e views Tabela,
  Kanban e Calendário na UI.
- Reindexação automática ao subir a aplicação.
- Watcher opcional com debounce, e `PollingObserver` para bind mounts no Docker Desktop.
- Caminhos validados contra path traversal e symlinks para fora da vault; symlinks
  para fora são ignorados pelo indexador.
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
| `POST` | `/notes` | Cria uma nota (título, pasta/path, tags e corpo); não sobrescreve (`409`). |
| `GET` | `/notes/{path}` | Detalhe da nota: corpo, tags, props, links e `version`/`ETag`. |
| `PUT` | `/notes/{path}` | Atualiza título, corpo, tags e propriedades. Exige `If-Match` (`428`/`412`). |
| `PATCH` | `/notes/{path}/properties` | Atualiza propriedades pontuais via database. Exige `If-Match`. |
| `GET` | `/notes/{path}/backlinks` | Notas que apontam para ela. |
| `GET` | `/tags` | Lista de tags únicas. |
| `GET` | `/search` | Busca full-text. Params: `q`, `tag`, `limit` (1–50), `offset`. |
| `GET` | `/graph` | Grafo da vault. Params: `tag`, `folder`, `include_unresolved`, `include_orphans`, `max_nodes` (1–10000). |
| `GET` | `/graph/local` | Subgrafo por BFS. Params: `path`, `depth` (1–3). |
| `GET` | `/databases` | Lista databases `.vbase`; `POST` cria e `PUT /databases/{path}` atualiza. |
| `GET` | `/databases/{path}/rows` | Consulta linhas de uma view; `POST` cria linha. |
| `POST` | `/index/rebuild` | Reconstrói o índice a partir da vault. |
| `GET` | `/version` | Versão única do VaultBase. |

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
curl -X POST http://127.0.0.1:8000/notes \
  -H 'Content-Type: application/json' \
  -d '{"title": "Nova nota", "folder": "Projetos", "body": "Conteúdo"}'
# Atualize usando o ETag devolvido pelo GET/POST anterior:
curl -X PUT http://127.0.0.1:8000/notes/ideia.md \
  -H 'Content-Type: application/json' \
  -H 'If-Match: "<etag>"' \
  -d '{"title": "Ideia", "body": "Novo corpo", "tags": ["projeto"]}'
curl http://127.0.0.1:8000/notes/ideia.md/backlinks
curl http://127.0.0.1:8000/tags
curl "http://127.0.0.1:8000/search?q=obsidian&limit=10"
curl "http://127.0.0.1:8000/graph?tag=projeto"
curl "http://127.0.0.1:8000/graph/local?path=ideia.md&depth=1"
curl -X POST http://127.0.0.1:8000/index/rebuild
```

## Como a indexação funciona

1. A aplicação varre `vault/**/*.md`, ignorando qualquer pasta ou arquivo que
   comece com `.` (`.trash`, `.obsidian`, `.git`) e symlinks que resolvem para
   fora da vault.
2. Compara o `mtime` do arquivo com `notes.updated_at`; só reindexa o que mudou.
3. Em uma transação por nota, apaga as filhas e faz upsert da nota, tags, props
   e links; triggers em `notes` mantêm a tabela FTS `notes_fts` em sincronia.
4. Remove do banco os caminhos que não existem mais no disco.
5. O watcher reindexa em `created`/`modified` (com debounce), remove em
   `deleted` e troca o caminho em `moved`.

YAML inválido em uma nota gera aviso de log e não derruba a indexação das demais.

## Modelo de dados

| Tabela | Conteúdo |
| --- | --- |
| `notes` | `path`, `stem`, `title`, `body`, `updated_at`. |
| `tags` | `note_path` + `tag`. |
| `props` | `note_path` + `key` + valor tipado em colunas indexadas (`value_text`, `value_num`, `value_date`). |
| `links` | `source_path` + `target` cru, sem alias/seção. |
| `databases` | Definições `.vbase` (`path`, `name`, `definition_json`, `errors_json`). |
| `notes_fts` | Tabela virtual FTS5 (`path UNINDEXED`, `title`, `body`), ligada por `notes.rowid`. |

As tabelas filhas usam `ON DELETE CASCADE`. O schema é versionado por
`PRAGMA user_version` (atual: 3); quando a versão muda, o índice (incluindo FTS
e triggers) é recriado. Nunca se roda `VACUUM` no índice.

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
└── core/            # parser, vault, db, indexer, search, graph e watcher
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

Fora de escopo nesta fase: escrita/edição de notas pela API, propriedades
tipadas, embeddings, agentes, MCP, autenticação e UI.

## Instalação

### Arch Linux — pacote nativo (.pkg.tar.zst)

O CI compila e empacota o VaultBase nativamente em um container Arch Linux
(`build-arch`). Baixe o pacote da release e instale com `pacman`:

```bash
sudo pacman -U vaultbase-bin-<versão>-1-x86_64.pkg.tar.zst
```

### Arch Linux — AUR (opcional)

O repositório mantém o `PKGBUILD` em `packaging/aur/vaultbase-bin`
(construído a partir do `.deb` da release publicada no GitHub). Se o pacote
for publicado no AUR, use `yay -S vaultbase-bin` ou `paru -S vaultbase-bin`;
caso contrário, construa localmente:

```bash
git clone https://github.com/gabrielnmaia-dev/VaultBase.git
cd VaultBase/packaging/aur/vaultbase-bin
makepkg -si
```

### Linux — AppImage

1. Baixe o `.AppImage` da [GitHub Release](https://github.com/gabrielnmaia-dev/VaultBase/releases).
2. Torne executável: `chmod +x vaultbase-<versão>-amd64.AppImage`.
3. Execute: `./vaultbase-<versão>-amd64.AppImage`.

> **FUSE 2:** o AppImage requer `fuse2`/`libfuse2`. Se o sistema tiver apenas
> FUSE 3, use o pacote nativo (`pacman -U`) ou o `.deb` como alternativa.

### Linux — .deb (Debian/Ubuntu)

```bash
sudo apt install ./vaultbase-<versão>-amd64.deb
```

### Windows — instalador NSIS (.exe)

1. Baixe `vaultbase-<versão>-x64-setup.exe` da [GitHub Release](https://github.com/gabrielnmaia-dev/VaultBase/releases).
2. Execute o instalador (instala por usuário, sem direitos de administrador).

> **SmartScreen:** o instalador não é assinado (fora de escopo). O Windows pode
> exibir o aviso "Protegido pelo Windows". Clique em "Mais informações" →
> "Executar assim mesmo".

## Commits

O projeto segue [Conventional Commits](https://www.conventionalcommits.org/):
`feat:`, `fix:`, `test:`, `docs:`, `chore:` e afins.
