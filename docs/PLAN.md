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
