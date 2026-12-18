# PLAN — Fase 1 do backend do VaultBase

## 1. Estado atual lido

- `app/core/parser.py`: parser manual de frontmatter. Não entende lista/dict/data, não normaliza `tags` string e não extrai links.
- `app/core/db.py`: schema com `notes`, `tags`, `props`, `links`, cascade e índices. `get_conn` liga `foreign_keys`, mas não `WAL`.
- `app/core/indexer.py`: upsert + delete/reinsert das filhas. `rglob("*.md")` pega pastas ocultas, links são capturados crus (alias/seção juntos) e erro de parse derruba a vault inteira.
- `app/api/__init__.py`: tem um `/health` solto que será substituído por um router próprio.
- `app/main.py`: só `/ping`.
- `tests/`: testes do parser e do indexador; usam `tmp_path` corretamente.
- `docker-compose.yml` / `Dockerfile`: instalam apenas `requirements.txt`; não há `ruff` na imagem.
- Não existe repositório git, `docs/`, `.gitignore`, `.env.example` nem `requirements-dev.txt`.

## 2. Decisões de implementação propostas

- **Parser**: evoluir o existente para usar `python-frontmatter` (já previsto no stack do AGENTS.md), mantendo a assinatura `parse_note(path) -> dict` e acrescentando `links`.
- **Props**: strings ficam como estão; `date`/`datetime` viram ISO 8601; lista/dict/número/bool viram JSON texto com `json.dumps(..., default=str)`. Motivo: `sqlite3` não aceita esses tipos nativamente.
- **Tags**: aceitar lista ou string; string é quebrada por vírgula, normalizada para lista de strings sem vazios.
- **Links**: extrair no parser, de uma vez, com regex que para em `|` e `#`. Alvo preserva o caso original; comparação de backlink é `COLLATE NOCASE`.
- **Schema**: acrescentar `notes.stem`. Como o SQLite é índice descartável, a migração será por `PRAGMA user_version`: se a versão for antiga, derruba e recria as tabelas do índice (nunca toca na vault). Isso evita `ALTER TABLE` condicional e backfill parcial.
- **Backlinks**: buscar por `notes.stem` da nota pedida contra `links.target` com `COLLATE NOCASE`. Vault com dois arquivos de mesmo stem fica ambígua, como no Obsidian; registrarei em DECISIONS.
- **Caminhos**: `core/vault.py` terá `resolve_note_path(vault, path) -> Path` e `UnsafePathError`. Rejeita absoluto, `..`, symlink que resolve para fora, extensão diferente de `.md` e qualquer parte começando com `.`.
- **API**: routers finos, schemas Pydantic em `app/api/schemas.py`, regra de negócio em `services/`. Erros de domínio viram HTTP 404/400 nos routers.
- **App factory**: `create_app(vault_path=None, db_path=None, start_watcher=True)` no `main.py`, com `app = create_app()`. Os testes injetam vault/banco temporários e desligam o watcher, sem tocar `./vault` nem `./data`.
- **Watcher**: `core/watcher.py` com handler que reindexa/remove `.md`, ignorando ocultas e não-`.md`; `make_observer(polling: bool)` escolhe `PollingObserver` ou `Observer`. Variável `WATCHER_POLLING` (0/1) e `WATCHER_ENABLED` (0/1).
- **Dependências**: `python-frontmatter` e `watchdog` já estão no stack do AGENTS.md; `ruff` vai para `requirements-dev.txt`. Qualquer uma delas será justificada em `docs/DECISIONS.md`.

## 3. Arquivos por passo

### Passo 0 — preparação (necessário para os commits)
- `git init`
- `.gitignore` mínimo já aqui (`.env`, `__pycache__`, `.pytest_cache`, `.ruff_cache`, `data/*.db*`) para não versionar segredo/índice.
- Commit inicial do estado atual.

### Passo 1 — testes vermelhos
- Alterar `tests/test_parser.py`:
  - lista, dict e data em props;
  - `tags` como string única e como string com vírgulas;
  - links `[[Alvo]]`, `[[Alvo|alias]]`, `[[Alvo#seção]]`;
  - YAML inválido (espera `ParseError`).
- Alterar `tests/test_indexer.py`:
  - props lista/dict/data gravados como texto;
  - links com alias/seção gravados como `Alvo`;
  - `.trash/` e `.obsidian/` ignorados;
  - YAML inválido não derruba a indexação dos demais;
  - nota editada não duplica nota/tags/props/links;
  - nota removida do disco some do índice e leva filhas por cascade;
  - stem gravado e backlink case-insensitive.
- Rodar `pytest` e confirmar que os testes novos falham.
- Commit dos testes vermelhos (ver dúvida 2).

### Passo 2 — parser/indexer/db
- `app/core/parser.py`: `python-frontmatter`, normalização de tags/props, extração de links, `ParseError`.
- `app/core/indexer.py`: mtime antes do parse, `try/except` com `logging.warning`, filtro de ocultas, uso de `parsed["links"]`, gravação de `stem`, backlink com `COLLATE NOCASE`.
- `app/core/db.py`: `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON` em toda conexão, `notes.stem`, índice `links(target COLLATE NOCASE)`, migração por `user_version`.
- `requirements.txt`: `python-frontmatter`, `watchdog`.
- Rodar testes e `ruff check .` até verde.

### Passo 3 — core/vault.py
- `app/core/vault.py`: `resolve_note_path`, `UnsafePathError`, validações de extensão/ocultas/symlink/absoluto/`..`.
- `tests/test_vault.py`: traversal clássico, absoluto, symlink para fora, `.txt`, `.trash/`, `.obsidian/`, caminho válido aninhado.
- Testes + ruff verdes.

### Passo 4 — deps e services
- `app/deps.py`: `get_db()` com `yield`/`finally close()`, lendo `config.DB_PATH` em tempo de chamada; `get_vault_path()`.
- `app/services/notes.py`: `list_notes(conn, tag=None)`, `get_note(conn, rel_path)`, `get_backlinks(conn, rel_path)`.
- `app/services/tags.py`: `list_tags(conn)`.
- `app/services/indexing.py`: `rebuild(conn, vault)`.
- `app/services/__init__.py` vazio.
- Testes de serviço com `tmp_path` e banco temporário.
- Testes + ruff verdes.

### Passo 5 — routers e schemas
- `app/api/schemas.py`: `NoteSummary`, `NoteDetail`, `Backlink`, `TagCount` ou `list[str]` (ver dúvida 5), `Health`.
- `app/api/health.py`: `GET /health`.
- `app/api/notes.py`: `GET /notes`, `GET /notes/{path:path}/backlinks` **antes** de `GET /notes/{path:path}` para o `:path` não engolir `backlinks`, e `GET /notes/{path:path}`.
- `app/api/tags.py`: `GET /tags`.
- `app/api/index.py`: `POST /index/rebuild`.
- `app/main.py`: `create_app`, inclusão dos routers; `/ping` removido ou mantido como alias? (ver dúvida 6).
- `tests/test_api.py`: `TestClient` com app factory e vault/banco temporários; health, lista, filtro por tag, detalhe, 404, backlinks case-insensitive, tags, rebuild duas vezes sem duplicar, traversal retornando 400.
- Testes + ruff verdes.

### Passo 6 — lifespan e watcher
- `app/main.py`: lifespan com `init_schema`, `index_vault` e start/stop do watcher.
- `app/core/watcher.py`: handler e `make_observer(polling)`.
- `tests/test_watcher.py`: observer polling/normal sem iniciar; handler indexa `.md`, ignora ocultas/não-`.md`, remove ao deletar; teste de lifespan com `TestClient` e `start_watcher=False` garante reindexação ao subir.
- Testes + ruff verdes.

### Passo 7 — ambiente e lint
- `.env.example` com `VAULT_PATH`, `DB_PATH`, `WATCHER_ENABLED`, `WATCHER_POLLING`, `HOST_UID`, `HOST_GID`.
- `.gitignore` final.
- `requirements-dev.txt` com `-r requirements.txt` e `ruff`.
- `Dockerfile` instala `requirements-dev.txt` para o comando `docker compose run --rm api ruff` funcionar.
- Ajustar `docker-compose.yml` só se necessário (ex.: variável de watcher).
- Testes + ruff verdes.

### Passo 8 — documentação
- `docs/ARCHITECTURE.md`: mermaid, responsabilidades, fluxo de requisição e de indexação.
- `docs/DECISIONS.md`: contexto, alternativas, escolha, trade-offs, reavaliação; seções “Dúvidas abertas” e “Pontos que eu revisaria primeiro”.
- Rodar a suíte final e `ruff check .`.

## 4. Dúvidas reais para aprovar antes de codar

1. **Git**: o diretório não é repositório. Posso rodar `git init` e fazer um commit inicial do estado atual antes dos commits por passo? Sem isso não há como cumprir “um commit por passo”.
2. **Passo 1 vermelho x “só siga verde”**: a instrução pede testes que falham primeiro, mas também diz para só seguir com a suíte verde. Proponho commitar o Passo 1 vermelho (documentado) e exigir verde do Passo 2 em diante. Confirma?
3. **Título**: o AGENTS.md (seção 8) manda `title` do frontmatter ou stem do arquivo. O parser atual prioriza o heading `# `. Vou alinhar ao AGENTS.md e atualizar o teste existente, ou mantenho o heading como fallback? Recomendo alinhar ao AGENTS.md.
4. **Migração do índice**: posso derrubar/recriar as tabelas do SQLite quando `PRAGMA user_version` for antigo? É índice descartável e evita migração parcial. Recomendo sim.
5. **Formato de `/tags`**: lista simples `["dev", "python"]` ou objetos com contagem `[{"tag": "dev", "count": 3}]`? Recomendo lista simples para a Fase 1.
6. **`/ping`**: mantenho como alias de `/health` ou removo? Recomendo remover, já que não está no escopo.
7. **Props na API**: devolvo os valores como texto cru do banco (`dict[str, str]`) ou tento desserializar JSON? Recomendo texto cru na Fase 1 e registrar o ponto de extensão.

Se estiver tudo certo, é só aprovar; começo pelo Passo 0/1 e não avanço um passo sem fechar o anterior.

---

# Fase 1.5 — busca full-text, resolução de links e grafo

## 1. Estado atual lido

- `core/parser.py` já captura `[[pasta/Nota]]` e `[[Nota.md]]` (o regex aceita `/`
  e preserva o alvo cru), mas **não distingue embeds** `![[arquivo]]` e **não
  ignora crases inline**; só remove code fences.
- `core/indexer.py` ignora pastas ocultas e captura erros por nota, mas um
  symlink dentro da vault apontando para fora entra em `files`; `index_note`
  levanta `ValueError` (logado e engolido) e a entrada antiga **não é removida**
  do índice.
- `core/db.py` tem WAL, `foreign_keys` e `busy_timeout`, mas não
  `synchronous = NORMAL`; `SCHEMA_VERSION = 1` e não existe FTS5.
- `services/notes.get_backlinks` resolve backlink só por `stem`, então
  `[[pasta/Nota]]` e `[[Nota.md]]` não geram backlink.
- Não existem `/search`, `/graph` nem `/graph/local`.

## 2. Decisões propostas

### 2.1 Embeds `![[arquivo]]`: ignorar

- **Escolha**: o parser não indexa alvos precedidos por `!`.
- **Motivo**: o modelo de dados só conhece notas `.md`; embeds costumam apontar
  para imagens/PDFs e virariam nós não resolvidos ruidosos no grafo. Marcar como
  embed exigiria coluna/tipo novo, mudança no contrato de `/notes/{path}` e um
  consumidor que ainda não existe.
- **Trade-off**: transclusão de nota (`![[Nota]]`) não vira aresta nesta fase.
- **Reavaliar**: quando anexos entrarem no escopo; aí `links.kind` (`link`/`embed`)
  passa a fazer sentido.

### 2.2 Onde resolver o alvo: na indexação (`links.target_path`) ou na consulta?

| Critério | `target_path` gravado na indexação | Resolver na consulta |
| --- | --- | --- |
| Consulta de grafo/backlinks | JOIN direto, mais simples e rápido | precisa carregar notas + links em lote e resolver em Python |
| Criar/remover/renomear nota | pode mudar a resolução de links de **outras** notas; exige re-resolver a vault inteira ou um passe global em cada evento | sempre consistente, sem invalidação |
| Escrita | mais colunas e mais lógica no indexador/watcher | indexador não muda |
| Diagnóstico | mantém `target` cru + `target_path` resolvido | mantém só `target` cru |

- **Escolha**: resolver na consulta, em `core/graph.py`, com **duas consultas em
  lote** (`notes` e `links`) e resolução em Python. É a opção mais simples que
  funciona e elimina o problema de invalidação cruzada.
- **Trade-off**: custo O(notas + links) por requisição de grafo/backlink. Para
  vault local de 2000 notas isso é irrelevante (tempo medido será registrado no
  `DECISIONS.md`); se virar gargalo, materializar um `links.target_path` mantido
  por um passe global.
- **Cobertura**: teste em que criar, remover e renomear nota muda a resolução de
  link de outra nota.

### 2.3 Regra de resolução determinística

1. Normalizar o alvo: `strip`, remover sufixo `.md` (case-insensitive).
2. Se o alvo contém `/`: casar por **sufixo do path** (`path` igual ao alvo ou
   terminando em `/alvo`), sem diferenciar maiúsculas.
3. Se não contém `/`: casar por **stem**, sem diferenciar maiúsculas.
4. Empate: menor `len(path)`, depois ordem alfabética do path.
5. O `target` cru continua em `links.target`; o resultado resolvido só existe na
   resposta (grafo/backlinks).

### 2.4 FTS5

- Tabela virtual independente `notes_fts(path UNINDEXED, title, body)` com
  `tokenize = 'unicode61 remove_diacritics 2'`; o vínculo é `notes.rowid`.
- Triggers `AFTER INSERT/UPDATE/DELETE ON notes`; update = delete por `old.rowid`
  + insert por `new.rowid`. Nunca delete por `path`.
- `SCHEMA_VERSION` sobe para 2; a migração derruba `notes_fts` e os triggers
  junto com as demais tabelas e a próxima indexação repopula.
- `core/search.py`:
  - `build_match_query(q)`: `\w+`, cada palavra entre aspas duplas, `*` só na
    última, unidas por espaço (AND); `None` se não sobrar palavra.
  - `search_notes`: `snippet(notes_fts, 2, ...)` no corpo, `bm25(notes_fts, 0.0,
    5.0, 1.0)` crescente, filtro de tag por `EXISTS`, `limit`/`offset` sempre
    parametrizados.
- Nunca rodar `VACUUM` no índice (documentado em `db.py` e `DECISIONS.md`).

### 2.5 Grafo

- `GET /graph`: filtros aplicados aos nós; arestas só entre nós visíveis.
  `folder` é prefixo com fronteira (`sub` casa `sub/...`, não `submarino.md`).
- Nós não resolvidos só com `include_unresolved=true`, id
  `unresolved:<alvo em minúsculas>`; eles não têm tag/path, então somem quando há
  filtro de `tag`/`folder`.
- Arestas deduplicadas, auto-links ignorados, `degree` = entradas + saídas
  (calculado no conjunto visível, antes do truncamento).
- `max_nodes`: mantém os maiores `degree` (desempate por id) e devolve
  `truncated=true`.
- `GET /graph/local`: caminho validado por `core/vault.py`; BFS não direcionado
  com `depth` 1–3; devolve o subgrafo induzido; sem `max_nodes` explícito,
  `truncated=false`.
- Ordenação estável de nós por `id` para respostas reproduzíveis.

### 2.6 Contratos

- `SearchHit(path, title, snippet, score)` — `score` é o `bm25` cru (negativo;
  quanto menor, melhor), consistente com a ordenação crescente.
- `GraphResponse(nodes, edges, truncated)` com `GraphNode(id, title, tags,
  degree, resolved)` e `GraphEdge(source, target)`.
- `/notes/{path}` continua devolvendo `links` crus (agora também com caminho) e
  não inclui embeds.

## 3. Passos e commits

Cada passo começa com teste vermelho, termina com `pytest` e `ruff check .`
verdes e um commit Conventional Commits em português.

1. **docs** — este plano + seção 10 do `AGENTS.md` (já commitada).
2. **parser** — testes de links com caminho, embed ignorado, crases inline e
   code fence; ajuste em `core/parser.py`. Commit `fix(parser): ...`.
3. **indexer** — teste de symlink para fora (não indexa, não estoura, remove
   entrada antiga); ajuste em `index_vault`. Commit `fix(indexer): ...`.
4. **db** — teste de `synchronous = NORMAL`; ajuste em `get_conn`. Commit
   `perf(db): ...`.
5. **FTS5** — schema v2, triggers e migração; testes de trigger, edição,
   remoção e rebuild idempotente. Commit `feat(db): ...`.
6. **busca** — `core/search.py`, `services/search.py`, schema e router
   `/search`; testes de corpo, título, acento, prefixo, peso, atualização,
   remoção, rebuild, entradas especiais, só símbolos e tag. Commit
   `feat(search): ...`.
7. **resolução** — `core/graph.py` com resolução em lote; `get_backlinks` passa a
   usá-la; testes de caminho, ambiguidade, criação/remoção/renomeação. Commit
   `feat(graph): ...`.
8. **endpoints de grafo** — `/graph` e `/graph/local`, schemas, filtros,
   truncamento, BFS, path inválido. Commit `feat(api): ...`.
9. **performance** — índices que faltarem, teste com vault gerada de 2000 notas e
   links aleatórios; registrar tempo. Commit `test(graph): ...`.
10. **docs** — fluxos em `ARCHITECTURE.md`, decisões/tempos em `DECISIONS.md`,
    validação ao vivo com `docker compose`. Commit `docs: ...`.

## 4. Arquivos previstos

| Arquivo | Mudança |
| --- | --- |
| `app/core/parser.py` | embeds e crases inline; links com caminho. |
| `app/core/indexer.py` | ignora symlink que resolve para fora. |
| `app/core/db.py` | `synchronous`, FTS5, triggers, schema v2, drops. |
| `app/core/search.py` | novo: match query, snippet e bm25. |
| `app/core/graph.py` | novo: resolução de alvos e montagem do grafo. |
| `app/services/search.py` | novo: caso de uso de busca. |
| `app/services/graph.py` | novo: grafo global/local com validação de path. |
| `app/services/notes.py` | backlinks pela resolução nova. |
| `app/api/search.py`, `app/api/graph.py` | novos routers. |
| `app/api/schemas.py` | `SearchHit`, `GraphNode`, `GraphEdge`, `GraphResponse`. |
| `app/main.py` | registra os routers novos. |
| `tests/test_parser.py`, `test_indexer.py`, `test_deps.py` | pendências A. |
| `tests/test_search.py`, `test_graph.py`, `test_api.py` | busca, grafo e HTTP. |
| `docs/ARCHITECTURE.md`, `docs/DECISIONS.md` | fluxos e decisões. |

## 5. Dúvidas para aprovar antes de codar

1. **Embeds**: ignorar (proposta) ou marcar com `links.kind` e expor no detalhe?
2. **Resolução**: resolver na consulta (proposta) ou gravar `target_path`?
3. **`/graph/local`**: incluir vizinhos não resolvidos como folhas? A proposta
   devolve só notas resolvidas, porque o endpoint não tem `include_unresolved`.
4. **`folder`**: prefixo com fronteira de pasta (proposta) ou `startswith` puro?
5. **`score`**: expor o `bm25` negativo cru (proposta) ou inverter o sinal para
   “maior é melhor”?

Se estiver tudo certo, aprovo e começo pelo passo 2, sem avançar sem fechar o
anterior.
