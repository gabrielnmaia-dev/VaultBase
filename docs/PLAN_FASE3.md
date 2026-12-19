# PLAN — Fase 3: Databases (+ base mínima de escrita da Fase 2)

## 1. Estado atual verificado

Repositório na branch `main` (commit `8c6abac`). As fases 1, 1.5 e o desktop
Tauri 2 + sidecar estão concluídos, mas **a Fase 2 (escrita + editor) não está
presente neste repositório**:

- `app/api/notes.py`: apenas `GET /notes`, `GET /notes/{path}/backlinks` e
  `GET /notes/{path}`. Não há escrita, `version` nem `If-Match`.
- `app/core/vault.py`: apenas `resolve_note_path` (sem escrita atômica nem
  validação para `.vbase`).
- `app/core/db.py`: `SCHEMA_VERSION = 2` com `props(note_path, key, value TEXT)`.
  Não existe tabela `databases`.
- `requirements.txt`: `fastapi`, `uvicorn[standard]`, `python-frontmatter`,
  `watchdog`, `pytest`. Sem `ruamel.yaml`.
- `frontend/src/features/`: `notes`, `backlinks`, `search`, `graph`, `desktop`.
  Sem editor de notas, nem `@tanstack/react-table`, `@tanstack/react-virtual` ou
  `@dnd-kit/core`.
- `frontend/docs/BACKEND_GAPS.md` #7: bug aberto de concorrência SQLite em
  requisições paralelas (`sqlite3.ProgrammingError` quando `conn` é fechada em
  outra thread do pool do anyio).

Conforme aprovado, este plano inclui a **base mínima de escrita da Fase 2**
necessária para os Databases (`atomic_write`, `version`/`If-Match`,
`ruamel.yaml`, `PATCH /notes/{path}/properties`), sem implementar o editor
completo de corpo de notas.

## 2. Arquitetura e decisões propostas

### 2.1 Base mínima de escrita (regras da Fase 2)

- **Validação de caminhos (`app/core/vault.py`):**
  - Manter `resolve_note_path(vault, rel_path)` para `.md`.
  - Adicionar `resolve_vbase_path(vault, rel_path)` para `.vbase` (mesmas regras
    contra traversal, absoluto, `..`, pastas/arquivos ocultos e symlink para
    fora da vault).
  - Adicionar `resolve_vault_folder(vault, rel_folder)` para pasta de origem
    (`source.folder`), garantindo que permaneça dentro da vault e sem ocultas.
  - Adicionar `atomic_write_text(target, content)` / `atomic_write_bytes(target, data)`:
    cria diretórios pai quando explícito, grava em arquivo temporário no **mesmo
    diretório** (`tempfile.NamedTemporaryFile(dir=target.parent, delete=False)`),
    faz `flush` + `os.fsync` e substitui com `os.replace`. Remove o temporário
    em caso de erro.
- **Versão / concorrência otimista (`app/core/vault.py`):**
  - `compute_version(raw_bytes) -> str`: SHA-256 curto (primeiros 16 hex chars)
    dos bytes do arquivo. Estável, independente de `mtime` (que tem granularidade
    ruim em alguns filesystems).
  - Retornado em `version` (JSON) e no header `ETag: "<version>"` nas leituras
    editáveis (`GET /notes/{path}`, `GET /databases/{path}`, e por linha em
    `GET /databases/{path}/rows`).
  - Operações de alteração (`PATCH /notes/{path}/properties`,
    `PUT /databases/{path}`) exigem header `If-Match`:
    - ausente -> `428 Precondition Required`;
    - divergente (aceita com ou sem aspas, ignorando prefixo `W/`) ->
      `412 Precondition Failed` com `detail` claro.
- **Round-trip YAML (`app/core/yaml_rt.py`):**
  - Usa `ruamel.yaml.YAML(typ="rt")` com `preserve_quotes = True`.
  - `update_frontmatter(raw_text, updates, unset=()) -> str`: preserva
    comentários, ordem de chaves existentes e o corpo da nota byte a byte
    (inclusive quebra de linha `\r\n`/`\n` e ausência de frontmatter prévio).
  - Para propriedades de **relação**: ao escrever, sempre serializar como
    string entre aspas (`"[[Alvo]]"` ou lista de strings entre aspas).
  - Para `.vbase`: `dump_vbase_roundtrip(existing_text, new_data) -> str`
    atualiza o `CommentedMap` preservando comentários existentes.
- **Endpoint `PATCH /notes/{path}/properties`:**
  - Corpo: `{ "set": { ... }, "unset": [...] }` (ou mapa simples; proposta na
    seção 6).
  - Valida caminho, checa `If-Match`, atualiza frontmatter via `ruamel.yaml`,
    grava atomicamente, reindexa a nota na mesma requisição e devolve
    `NoteDetail` atualizado (com nova `version` e header `ETag`).
- **Watcher:** passa a reconhecer `.md` e `.vbase` (ignorando ocultas e outros
  tipos), indexando/removendo cada um na sua tabela.

### 2.2 Modelo de dados da Fase 3 (`.vbase` e tipos)

- **Arquivo `<Nome>.vbase`:** YAML dentro da vault, validado por Pydantic
  (`app/core/database_schema.py`):
  - `name` (opcional no YAML; padrão: stem do arquivo);
  - `source`: `{ folder?: str, where?: { tag?: str | list[str], ... } }`
    (também aceitar `where` como filtro de árvore no futuro sem quebrar);
  - `properties`: mapa `chave -> { type, options?, target? }` com tipos:
    `text`, `number`, `checkbox`, `date`, `select`, `multi_select`, `url`,
    `relation`, `list`;
  - `views`: lista de `{ id, name, type: table|board|calendar, columns?, sort?, filter?, group_by?, date_prop? }`.
  - Se houver YAML quebrado ou erro Pydantic, a database **não derruba** o
    indexador: é gravada em `databases` com `errors_json` preenchido e exibida
    como "com problemas".
- **Coerção e inferência (`app/core/props.py`):**
  - Quando a propriedade é declarada na database, o valor bruto do YAML é
    coagido conforme o tipo declarado; se não casar, retorna
    `{ value: <raw>, type: <declarado>, valid: false }`.
  - Sem tipo declarado, infere do YAML: `bool -> checkbox`, `int|float -> number`,
    `date|datetime -> date` (ISO), `list -> list`, resto `-> text`.
  - **Relação (`relation`):**
    - Na leitura, aceita `"[[X]]"`, `"[[X|alias]]"`, `"[[X#seção]]"`, lista de
      strings `"[[X]]"`, **e** lista aninhada produzida pelo YAML quando o
      usuário escreve `[[X]]` sem aspas (`[["X"]]` ou `[[["X"]]]`).
    - Na escrita, **sempre** grava string entre aspas (`"[[X]]"`).
  - **Pseudo-propriedades embutidas** (somente leitura nos filtros/colunas/ordenação,
    exceto `title` e `tags` que também podem ser editadas via frontmatter):
    - `title`: `notes.title`
    - `path`: `notes.path`
    - `folder`: prefixo de diretório de `notes.path` (ex.: `"Projetos/"` ou `""`)
    - `tags`: lista de `tags.tag` da nota
    - `updated`: `notes.updated_at` (ISO/timestamp)

### 2.3 Schema SQLite v3 (`app/core/db.py`)

Subir `SCHEMA_VERSION` para `3` (índice descartável; `init_schema` recria as
tabelas automaticamente):

```sql
CREATE TABLE IF NOT EXISTS props (
    note_path TEXT NOT NULL REFERENCES notes(path) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value_json TEXT,
    value_type TEXT NOT NULL,   -- text|number|checkbox|date|list|json|null
    value_text TEXT,
    value_num REAL,
    value_date TEXT,            -- ISO 8601 (YYYY-MM-DD ou YYYY-MM-DDTHH:MM:SS)
    PRIMARY KEY (note_path, key)
);

CREATE INDEX IF NOT EXISTS idx_props_key_text ON props(key, value_text);
CREATE INDEX IF NOT EXISTS idx_props_key_num  ON props(key, value_num);
CREATE INDEX IF NOT EXISTS idx_props_key_date ON props(key, value_date);

CREATE TABLE IF NOT EXISTS databases (
    path TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    definition_json TEXT,       -- JSON validado (ou null se inválido)
    errors_json TEXT NOT NULL,  -- lista JSON de mensagens de erro
    updated_at REAL NOT NULL
);
```

- Arquivos `.vbase` **não entram** em `notes`, `notes_fts`, `tags`, `links` nem
  no grafo.
- `notes` ganha também cuidado para `get_note` / `list_notes` continuarem
  compatíveis: no `NoteDetail`, manter `props: dict[str, str]` compatível com
  o front atual e adicionar `version: str` (e opcionalmente `props_raw` ou usar
  `GET /databases/{path}/rows` para valores tipados — ver dúvida 2).

### 2.4 Motor de consulta e segurança contra SQL injection (`app/core/query.py`)

- Árvore de filtro:
  - `{ "and": [node, ...] }`
  - `{ "or": [node, ...] }`
  - `{ "prop": "<nome>", "op": "<operador>", "value": <valor opcional> }`
- Operadores (whitelist fechada):
  `eq`, `neq`, `contains`, `not_contains`, `gt`, `gte`, `lt`, `lte`, `before`,
  `after`, `in`, `is_empty`, `is_not_empty`.
- Limites de segurança:
  - Profundidade máxima da árvore (ex.: `MAX_FILTER_DEPTH = 6`).
  - Quantidade máxima de nós/condições (ex.: `MAX_FILTER_NODES = 50`).
  - Tamanho máximo de `sort` (ex.: 5 chaves).
  - Rejeição de nomes de propriedade vazios/longos (> 128 chars) ou com null byte.
- SQL **100% parametrizado**:
  - Nomes de propriedade entram sempre como parâmetro `?` (`p.key = ?`).
  - Operadores são mapeados por dicionário/match fechado — nenhuma string vinda
    do usuário entra na query SQL.
  - Pseudo-propriedades usam expressões fixas hardcoded (`n.title`, `n.path`,
    `n.updated_at`, `EXISTS (SELECT 1 FROM tags ...)` e cálculo de pasta).
  - `LIMIT ? OFFSET ?` sempre parametrizados e com teto (`limit` 1..500).
- Ordenação:
  - `sort: [{ prop, dir: "asc"|"desc" }]` (whitelist fechada para `dir`).
  - Ordenação estável com desempate por `n.path ASC`.
  - Coerção na exibição/agrupamento: após filtrar/paginar (ou antes quando
    necessário para tipo declarado divergente do inferido, ex.: número guardado
    como string), devolver `{ value, type, valid }` por propriedade.
- Board (`type: board`):
  - Agrupar por `group_by` usando as `options` da propriedade `select` na ordem
    declarada + grupo `"Sem valor"` para valores vazios/inválidos/fora da lista.
  - Resposta inclui `groups: [{ key, label, count, rows }]`.

### 2.5 Endpoints

| Método e rota | Descrição |
| --- | --- |
| `PATCH /notes/{path:path}/properties` | Base Fase 2: atualiza frontmatter (`If-Match` obrigatório, `ruamel.yaml`, atômico, reindexa). |
| `GET /databases` | Lista todas as databases (`path`, `name`, `has_errors`, `errors`, `updated_at`, `views_count`). |
| `GET /databases/{path:path}` | Retorna definição validada, `errors`, `version` (+ header `ETag`), `raw_yaml` opcional para diagnóstico. |
| `GET /databases/{path:path}/rows` | Params: `view`, `limit`, `offset`, `filter` (JSON opcional temporário), `sort` (JSON opcional temporário). Retorna `{ rows, total, groups }`. |
| `POST /databases` | `{ path, name, source, properties?, views? }`: cria `.vbase` (`409` se já existir), indexa e devolve `DatabaseDetail`. |
| `PUT /databases/{path:path}` | Salva definição completa (`If-Match` obrigatório, round-trip `ruamel.yaml` preservando comentários), valida, reindexa e devolve `DatabaseDetail`. |
| `POST /databases/{path:path}/rows` | `{ title, props?, template?, view? }`: cria nota `.md` na `source.folder`, aplica defaults da database + propriedades que garantam casar com `source.where`, grava atomicamente, reindexa e devolve a linha criada. |

### 2.6 Frontend (`frontend/src/features/databases/`)

- **Rotas hash (`src/app/router.ts`):** adicionar `#/database/<path>` (com
  `encodeNotePath`/`decodeNotePathParam`).
- **Sidebar:** seção "Databases" com lista de `.vbase`, ícone de aviso quando
  `has_errors === true`, e botão "Nova database" (modal simples: nome, pasta de
  origem, tag opcional).
- **Página da database (`DatabasePage.tsx`):**
  - Cabeçalho com nome, estado de erro (lista exibível caso `.vbase` tenha
    problemas), botão "Propriedades" (editor de esquema), "Salvar view" (PUT com
    `If-Match`), e "Nova linha".
  - Abas por view (Radix Tabs já instalado) com suporte a `table`, `board` e
    `calendar`.
- **Tabela (`DatabaseTableView.tsx`):**
  - `@tanstack/react-table` + `@tanstack/react-virtual` para listas grandes.
  - Renderizadores e editores por tipo: `text`, `number`, `checkbox`, `date`,
    `select` (com criação de nova opção), `multi_select` (chips), `url` (link
    seguro, bloqueia `javascript:`), `relation` (seletor de notas da vault),
    `list` e `tags`.
  - Valores com `valid: false` exibem badge "inválido" + valor cru sem quebrar.
  - Ordenação ao clicar no cabeçalho.
  - Construtor de filtros simples (linhas "propriedade / operador / valor",
    com combinador `AND`/`OR`).
  - Edição direta com atualização otimista no TanStack Query e reversão em erro
    (inclusive `412` com mensagem de conflito).
  - Ação para abrir a nota da linha no visualizador (`#/note/<path>`).
- **Kanban (`DatabaseBoardView.tsx`):**
  - `@dnd-kit/core`: colunas pelas `options` do `select` em `group_by` + coluna
    "Sem valor".
  - Arrastar cartão altera a propriedade via `PATCH /notes/{path}/properties`
    com atualização otimista e reversão em erro/`412`.
  - Criar cartão direto na coluna (chama `POST /databases/{path}/rows` já com a
    propriedade da coluna preenchida).
- **Calendário (`DatabaseCalendarView.tsx`):**
  - Grade mensal simples em CSS Grid (sem biblioteca pesada).
  - Posiciona linhas pela propriedade `date_prop`.
  - Clicar em um dia cria uma nova linha já com aquela data.
- **Editor de propriedades (`PropertiesEditorDialog.tsx`):**
  - Adicionar/remover propriedades, escolher tipo, editar `options` de
    `select`/`multi_select`, salvar via `PUT /databases/{path}` (`If-Match`).
- **Cliente API (`src/api/`):**
  - Suporte a headers `If-Match` / leitura de `ETag`, e regeneração de
    `src/api/schema.d.ts` (`npm run gen:api`).
  - Avaliar remoção da fila serial de requisições caso o bug #7 seja corrigido
    (ver dúvida 4).

## 3. Dependências novas (justificativa em `DECISIONS.md`)

- **Backend:** `ruamel.yaml` (versão exata, >= 14 dias) — único parser/dumper
  Python confiável para round-trip YAML preservando comentários e aspas.
- **Frontend:** (versões exatas, >= 14 dias, respeitando `.npmrc` `save-exact=true`):
  - `@tanstack/react-table` — colunas, ordenação e estado tabular headless.
  - `@tanstack/react-virtual` — virtualização para databases com milhares de linhas.
  - `@dnd-kit/core` — drag-and-drop acessível para o Kanban (sem libs abandonadas).
- Nenhuma biblioteca de calendário (grade mensal simples).

## 4. Passos e commits previstos

Cada passo segue: testes vermelhos -> implementação -> checks verdes (`pytest` +
`ruff check .` no backend; `npm run lint`, `npm run test`, `npm run build` no
frontend) -> commit Conventional Commits em português.

1. **docs (este commit):** atualizar `AGENTs.md`, `frontend/AGENTS.md` e criar
   `docs/PLAN_FASE3.md`. **Parar para aprovação.**
2. **base escrita (backend):** `ruamel.yaml`, `resolve_vbase_path`,
   `resolve_vault_folder`, `atomic_write_*`, `compute_version`, `yaml_rt.py` +
   testes unitários.
3. **API escrita de propriedades:** `version`/`ETag` em `GET /notes/{path}`,
   `PATCH /notes/{path}/properties` (`If-Match`, `412`, `428`, reindexação
   imediata, relação sempre entre aspas) + testes.
4. **schema v3 + props tipadas:** migração `SCHEMA_VERSION = 3`, colunas
   tipadas em `props`, tabela `databases`, `core/props.py` (coerção, inferência,
   relação nas duas formas) + testes.
5. **definição `.vbase` + indexador/watcher:** Pydantic `database_schema.py`,
   indexação de `.vbase` isolada de `notes`/`notes_fts`/grafo, erros sem
   derrubar indexador, watcher para `.vbase` + testes.
6. **motor de consulta + segurança SQL:** `core/query.py` (árvore AND/OR, todos
   os 13 operadores, pseudo-propriedades, limites, ordenação, paginação, grupos
   do board) + testes de injeção de SQL.
7. **endpoints de databases (leitura):** `GET /databases`,
   `GET /databases/{path}`, `GET /databases/{path}/rows` (com filtro/sort
   temporários) + testes.
8. **endpoints de databases (escrita):** `POST /databases`,
   `PUT /databases/{path}` (round-trip `ruamel`, `If-Match`),
   `POST /databases/{path}/rows` (defaults + garante match com `source.where`,
   template opcional) + testes.
9. **performance 5000 notas:** teste `tests/test_database_perf.py` medindo
   indexação e consulta com filtro/ordenação/board em vault temporária de 5000
   notas; registrar tempo em `docs/DECISIONS.md`.
10. **front — cliente API + rotas + sidebar:** instalar deps, `gen:api`,
    endpoints no `client.ts`, `queryKeys.ts`, rota `#/database/<path>`, seção
    "Databases" na sidebar com aviso de erro e modal de criação.
11. **front — página da database + Tabela:** abas de view, renderizadores e
    editores por tipo, virtualização (TanStack Table + Virtual), ordenação,
    construtor de filtros, edição otimista com reversão (`412`), "Nova linha".
12. **front — Kanban e Calendário:** drag-and-drop (`@dnd-kit/core`), coluna
    "Sem valor", criação na coluna; grade mensal de calendário com criação no
    dia.
13. **front — Salvar view + Editor de propriedades:** `PUT /databases/{path}`
    com `If-Match`, adicionar/remover/editar propriedades e opções.
14. **front — testes Vitest:** renderização e edição por tipo, atualização
    otimista com reversão, construtor de filtros, drag do Kanban, criação no
    calendário e erro de `.vbase`.
15. **validação e documentação:** validação ponta a ponta em vault temporária;
    `docs/DATABASES.md`, `docs/DB_SMOKE_TEST.md`, atualização de
    `docs/ARCHITECTURE.md` e `docs/DECISIONS.md` (incluindo comparativo com
    Obsidian Bases se documentação acessível), resumo final com saídas de checks
    e os 5 pontos de menor certeza.

## 5. Arquivos previstos

| Área | Novos / Alterados |
| --- | --- |
| Backend core | `app/core/vault.py`, `app/core/yaml_rt.py` (novo), `app/core/db.py`, `app/core/props.py` (novo), `app/core/database_schema.py` (novo), `app/core/query.py` (novo), `app/core/indexer.py`, `app/core/watcher.py` |
| Backend services | `app/services/notes.py`, `app/services/databases.py` (novo) |
| Backend API | `app/api/schemas.py`, `app/api/notes.py`, `app/api/databases.py` (novo), `app/main.py` |
| Backend deps/testes | `requirements.txt`, `tests/test_vault.py`, `tests/test_yaml_rt.py`, `tests/test_props.py`, `tests/test_database_schema.py`, `tests/test_query.py`, `tests/test_databases_api.py`, `tests/test_database_perf.py`, `tests/test_api.py`, `tests/test_indexer.py`, `tests/test_watcher.py` |
| Frontend | `package.json`, `package-lock.json`, `src/api/{schema.d.ts,types.ts,paths.ts,client.ts,queryKeys.ts}`, `src/app/{router.ts,AppShell.tsx}`, `src/App.tsx`, `src/components/layout/Sidebar.tsx`, `src/features/databases/*` (novo) |
| Docs | `AGENTs.md`, `frontend/AGENTS.md`, `docs/PLAN_FASE3.md`, `docs/DATABASES.md`, `docs/DB_SMOKE_TEST.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `frontend/docs/DECISIONS.md` |

## 6. Dúvidas reais para aprovar antes de codar

1. **Formato de `PATCH /notes/{path}/properties`:** aceitar
   `{ "set": { "status": "fazendo" }, "unset": ["prazo"] }` (mais explícito
   para remover propriedades sem ambiguidade de `null`) ou um mapa direto
   `{ "status": "fazendo", "prazo": null }`? **Recomendo `{ set, unset }`.**
2. **`NoteDetail.props` na API:** manter `dict[str, str]` para não quebrar o
   front atual de visualização de notas, ou já mudar para objeto tipado?
   **Recomendo manter `dict[str, str]`** nesta fase (e expor `version`), usando
   `GET /databases/{path}/rows` para o contrato tipado `{ value, type, valid }`.
3. **Pastas de `databases` (`.vbase`):** permitir `.vbase` em qualquer pasta
   não oculta da vault (ex.: `Projetos.vbase` ou `Bases/Projetos.vbase`), ou
   restringir à raiz? **Recomendo qualquer pasta não oculta.**
4. **Bug #7 de concorrência SQLite (`BACKEND_GAPS.md`):** aproveitar para
   corrigir na mesma entrega (garantindo que `get_db` não feche conexão em outra
   thread) ou manter a fila serial no front? **Recomendo manter fora** se
   quiser PRs menores, ou incluir uma correção mínima se preferir.
5. **Comparação de `source.where` na criação de linha (`POST /databases/{path}/rows`):**
   quando `source.where` for `{ tag: "projeto" }`, adicionamos automaticamente
   `"projeto"` em `tags`. Para outras chaves simples (`{ tipo: "tarefa" }`),
   copiamos como propriedade padrão. Confirma?
6. **Nome do arquivo na raiz:** o repo usa `AGENTs.md` (com `s` minúsculo),
   enquanto o prompt menciona `AGENTS.md`. Mantive `AGENTs.md` para não quebrar
   referências/histórico — prefere manter ou renomear para `AGENTS.md`?

Se estiver tudo certo, responda aprovando (e indicando suas preferências nas
dúvidas acima) que eu inicio o Passo 2.
