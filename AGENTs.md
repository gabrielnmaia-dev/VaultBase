# AGENTS.md — VaultBase (backend)

Instruções para agentes de código (Claude Code, opencode, etc.) neste repositório.
Leia este arquivo inteiro antes de qualquer alteração.

## 1. O que é o projeto

VaultBase é um app de anotações **local-first** que une o melhor do Obsidian
(arquivos Markdown, links `[[ ]]`, backlinks, sem lock-in) com o melhor do Notion
(propriedades estilo database, views, templates), com agentes de IA que leem e
escrevem na vault.

Este repositório contém o backend Python e o front em `frontend/`. A fase atual
também inclui o aplicativo desktop em Tauri 2 (`frontend/src-tauri/`), que inicia
este backend como sidecar local e fala com ele por HTTP em `127.0.0.1`. O Docker
continua sendo o modo de desenvolvimento do backend, não requisito do usuário
final.

O dono do projeto é dev backend (Django/DRF, PostgreSQL, Docker), **novo em FastAPI**.
Ele vai **estudar e revisar tudo que você gerar**. Então:
- prefira código simples, explícito e legível a código "esperto";
- comente o **porquê** das decisões não óbvias (em português);
- registre as decisões de arquitetura (ver seção 11).

## 2. Princípios inegociáveis

1. **Os arquivos `.md` são a fonte da verdade.** O SQLite é só um índice e pode ser apagado
   e reconstruído a qualquer momento a partir da vault.
2. **A vault pertence ao usuário.** Nunca apague, mova ou sobrescreva notas sem uma operação
   explícita e testada. Escritas devem ser atômicas (escrever em arquivo temporário e `os.replace`).
3. **Núcleo puro.** `app/core/` não importa FastAPI nem nada de HTTP. Deve ser testável sozinho.
4. **Local-first e privado.** Nenhum dado de nota sai da máquina sem configuração explícita.
   Sem telemetria. Não logar o conteúdo das notas.
5. **Agente propõe, humano aprova.** Qualquer alteração em notas feita por agente de IA
   passa por um fluxo de proposta (diff) e confirmação. Isso é para fases futuras, mas o
   design de hoje não pode impedir.

## 3. Stack

- Python 3.12+, FastAPI, Uvicorn, `sqlite3` da stdlib (sem ORM), `python-frontmatter`,
  `ruamel.yaml` (round-trip YAML preservando comentários na escrita de notas e `.vbase`),
  `watchdog`, `pydantic` (já trazido pelo FastAPI).
- Testes: `pytest`. Lint/format: `ruff` (em `requirements-dev.txt`).
- Docker + docker compose para desenvolvimento do backend.
- Desktop: Tauri 2 (Rust) + front React em `frontend/`; backend empacotado como
  sidecar com PyInstaller (`scripts/build_sidecar.sh`). Versões exatas e sem
  pacotes publicados nos últimos 14 dias.
- **Não adicionar dependências novas sem justificar** no `docs/DECISIONS.md`.

## 4. Comandos

```bash
docker compose up --build                 # sobe a API em http://127.0.0.1:8000 (docs em /docs)
docker compose run --rm api pytest        # roda os testes
docker compose run --rm api ruff check .  # lint
docker compose run --rm api ruff format . # formatação
```

Variáveis de ambiente: `VAULT_PATH`, `DB_PATH` (ver `app/config.py`).
A API é exposta só em `127.0.0.1`. Nunca mudar para `0.0.0.0` no host.

## 5. Estrutura alvo

```
app/
├── main.py            # cria o FastAPI, registra routers, lifespan e segurança
├── sidecar.py         # entry point empacotável: env -> Uvicorn em loopback
├── config.py          # settings via env (sem lógica)
├── deps.py            # dependências do FastAPI (conexão do banco por requisição)
├── api/               # camada HTTP: routers + schemas Pydantic. Sem regra de negócio.
│   ├── health.py
│   ├── notes.py
│   ├── tags.py
│   ├── index.py
│   ├── search.py      # busca full-text
│   └── graph.py       # grafo de links
├── services/          # casos de uso; orquestram core + db
└── core/              # lógica pura, sem HTTP
    ├── parser.py      # lê .md -> dict (título, tags, props, links, corpo)
    ├── db.py          # conexão e schema SQLite (inclui FTS5)
    ├── indexer.py     # vault -> SQLite (incremental)
    ├── vault.py       # operações de arquivo seguras (resolver caminho, ler, escrever atômico)
    ├── search.py      # consulta FTS5 (match, snippet, bm25)
    ├── graph.py       # resolução de links e montagem do grafo
    └── watcher.py     # observa a vault e reindexa (watchdog)
tests/                 # espelha a estrutura de app/
docs/
├── ARCHITECTURE.md
├── DECISIONS.md
├── DESKTOP.md
├── DESKTOP_PLAN.md
└── DESKTOP_SMOKE_TEST.md
scripts/
└── build_sidecar.sh   # PyInstaller -> frontend/src-tauri/binaries/
frontend/
└── src-tauri/         # casca Tauri 2, comandos Rust, capabilities e ícones
```

### Regra de dependência

`api -> services -> core`. Nunca o contrário. `core` não conhece `services` nem `api`.

## 6. Convenções de código

- Identificadores em **inglês**; comentários, docstrings e docs em **português**.
- Type hints em tudo que for público. Funções pequenas, uma responsabilidade.
- Caminhos de nota na API e no banco são **relativos à vault**, com `/` (use `Path.as_posix()`).
- Sem estado global mutável. Conexão do SQLite é criada **por requisição** (`Depends` com `yield`
  e `close()` no `finally`), porque o `sqlite3` não é compartilhável entre threads.
- `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL` e `PRAGMA synchronous = NORMAL` em toda conexão.
- Erros de domínio viram exceções próprias em `core/`; a camada `api/` traduz para HTTP.
- Logging com o módulo `logging`, sem `print`.

## 7. Segurança (leia com atenção)

- **Path traversal:** todo caminho vindo de fora (API, agente) passa por `core/vault.py`,
  que resolve contra a raiz da vault e rejeita qualquer coisa que saia dela
  (`..`, links simbólicos, caminhos absolutos). Cobrir com testes.
- Aceitar apenas arquivos `.md` (notas) e `.vbase` (definições de database) dentro
  da vault, com validadores explícitos por tipo. Ignorar qualquer pasta que comece
  com `.` (`.obsidian`, `.trash`, `.git`).
- Nenhum endpoint executa comandos de shell nem lê arquivos fora da vault.
- SQL de consultas de database sempre parametrizado: nomes de propriedade como
  parâmetros, operadores por whitelist fechada, limite de profundidade/tamanho na
  árvore de filtros. Cobrir com testes de injeção de SQL.
- Nada de segredos no repositório. Usar `.env` (já no `.gitignore`) e manter um `.env.example`.
- Contêiner roda como usuário não-root (`HOST_UID`/`HOST_GID`).

## 8. Formato da vault (invariantes)

- Nota = arquivo `.md` com frontmatter YAML opcional.
- Título: `title` do frontmatter; se ausente, nome do arquivo sem extensão.
- Tags: lista em `tags` (aceitar string única e normalizar para lista).
- Props: demais chaves do frontmatter. Listas e dicts são serializados como JSON texto no banco.
- Links: `[[Alvo]]`, `[[Alvo|alias]]`, `[[Alvo#seção]]` -> guardar apenas `Alvo`.
  O alvo pode incluir caminho (`[[pasta/Nota]]`, `[[Nota.md]]`). Resolução: por
  **nome do arquivo** (stem) e, se o alvo tiver caminho, por **sufixo do path**,
  sem diferenciar maiúsculas de minúsculas.
- Embeds `![[arquivo]]` são ignorados nesta fase (não viram link nem aresta).
  Links dentro de code fences e de crases inline também são ignorados.
- YAML inválido em uma nota **não pode** derrubar a indexação: logar aviso e seguir.

## 9. Testes

- Todo comportamento novo tem teste. Todo bug corrigido ganha um teste que o reproduz antes.
- Testes usam `tmp_path` para vault e banco. **Nunca** tocar a vault real nem `./data`.
- Casos obrigatórios: lista em frontmatter, `tags` como string, link com alias e seção,
  arquivo em `.trash/`, YAML quebrado, nota removida do disco, nota editada (sem duplicar),
  tentativa de path traversal.

## 10. Escopo da tarefa atual: escrita de notas + Fase 3 (Databases) + UI/UX

As fases 1, 1.5, a base de escrita, a Fase 3 (Databases) e o desktop Tauri 2 +
sidecar estão concluídos. A entrega atual inclui a **escrita completa de notas**
(`POST /notes`, `PUT /notes/{path}` com `If-Match`/ETag, round-trip YAML e
reindexação imediata) e a **reformulação de UI/UX** guiada pelas heurísticas de
Nielsen (editor de nota por blocos, estados de salvamento/erro/conflito,
criação de notas e navegação mais clara). O plano detalhado da Fase 3 está em
`docs/PLAN_FASE3.md`.

### Regras de escrita (base mínima da Fase 2 — continuam valendo para a Fase 3)

- **Escrita atômica** em `core/vault.py`: gravar em arquivo temporário no mesmo
  diretório da vault e substituir com `os.replace`. Nunca apagar/mover notas sem
  operação explícita e testada.
- **Concorrência otimista (`If-Match` / `version`):** leituras que serão
  editadas expõem `version` (ex.: hash SHA-256 curto do conteúdo em bytes do
  arquivo). Operações de alteração (`PUT /notes/{path}`,
  `PATCH /notes/{path}/properties`, `PUT /databases/{path}`) exigem `If-Match`
  e devolvem `412 Precondition Failed` se a versão no disco divergir (ou `428`
  se o cabeçalho estiver ausente).
- **Round-trip YAML:** usar `ruamel.yaml` para editar frontmatter de notas e
  arquivos `.vbase`, preservando comentários, ordem e formatação sempre que
  possível.
- **Autenticação local:** todas as rotas de leitura e escrita seguem protegidas
  pelo token Bearer quando `API_TOKEN` está definido (modo sidecar).
- **Reindexação imediata:** após gravar/criar um arquivo `.md` ou `.vbase`,
  atualizar o índice SQLite na mesma requisição para consistência imediata.
- **Criação segura de nota:** validar pasta/nome com `core/vault.py` e nunca
  sobrescrever um arquivo já existente (`409 Conflict`).

### Fase 3 — Databases

- Arquivos de definição `<Nome>.vbase` (YAML) dentro da vault; não são notas e
  não entram no grafo nem na busca full-text (`notes_fts`).
- Tipos de propriedade: `text`, `number`, `checkbox`, `date`, `select`,
  `multi_select`, `url`, `relation`, `list`. Declarados na database (não na
  nota); coerção tolerante (valor inválido vira `valid: false` sem quebrar).
- Relação: wikilink (`"[[X]]"` e lista aninhada `[[X]]` sem aspas na leitura;
  ao escrever, sempre string entre aspas `"[[X]]"`).
- Pseudo-propriedades: `title`, `path`, `folder`, `tags`, `updated`.
- Índice SQLite `SCHEMA_VERSION = 4` (inclui `content_hash` na `notes`): tabela `props` tipada (`value_json`,
  `value_type`, `value_text`, `value_num`, `value_date`) com índices compostos
  e tabela `databases` (`path`, `name`, `definition_json`, `errors_json`,
  `updated_at`).
- Validação da definição com Pydantic; erros viram lista exibível ("com
  problemas") sem derrubar o indexador.
- Motor de filtro em árvore (`and`, `or`, `{prop, op, value}`) com lista fechada
  de operadores (`eq`, `neq`, `contains`, `not_contains`, `gt`, `gte`, `lt`,
  `lte`, `before`, `after`, `in`, `is_empty`, `is_not_empty`), limite de
  profundidade/tamanho e SQL 100% parametrizado (nomes de propriedade como
  parâmetros, operadores por whitelist).
- Endpoints de leitura: `GET /databases`, `GET /databases/{path}`,
  `GET /databases/{path}/rows` (com `view`, `limit`, `offset` e filtros/ordenação
  temporários).
- Endpoints de escrita: `POST /notes`, `PUT /notes/{path}`,
  `PATCH /notes/{path}/properties`, `POST /databases`, `PUT /databases/{path}`,
  `POST /databases/{path}/rows`.
- Entregar também: `docs/DATABASES.md` (formato `.vbase` para o usuário),
  `docs/DB_SMOKE_TEST.md`, atualização de `docs/ARCHITECTURE.md` e
  `docs/DECISIONS.md` (incluindo tempo de performance com 5000 notas e
  comparativo com Obsidian Bases se acessível).

**Fora de escopo agora (não implementar):** fórmulas, rollups, views
galeria/timeline, compatibilidade com Obsidian Bases, sincronização,
embeddings/RAG, agentes, servidor MCP, auto-update, assinatura/notarização de
código, macOS, Flatpak, Snap, bandeja, atalhos globais e mobile. **Empacotamento
e releases (AppImage/deb no Linux, NSIS .exe no Windows, pacote AUR
vaultbase-bin construído a partir do .deb, versionamento único e GitHub Release
com checksums) entram no escopo.** Publicação automática no AUR continua fora
(feita manualmente pelo mantenedor).

### Referência: escopo concluído — desktop com Tauri e sidecar

- `app/sidecar.py`: Uvicorn programático em `127.0.0.1`, configuração por
  `VAULT_PATH`, `DB_PATH`, `PORT` e `API_TOKEN`, com shutdown limpo em
  `SIGTERM`/`SIGINT`.
- Se `API_TOKEN` estiver definido, todas as rotas exigem `Authorization: Bearer <token>`
  com `secrets.compare_digest` e `401` genérico. Não adicionar CORS.
- `TrustedHostMiddleware` aceita apenas `127.0.0.1` e `localhost`.
- Fora do Docker, watcher usa `Observer` nativo; `PollingObserver` fica para Docker.
- `scripts/build_sidecar.sh` gera binário PyInstaller por target triple.
- O Tauri gerencia token aleatório por abertura, porta livre, DB por vault em
  `app_data_dir/indexes/`, logs em `app_log_dir/backend.log` e encerramento do sidecar.

### Referência: escopo concluído da Fase 1.5 — busca, links e grafo

A Fase 1 (esqueleto somente leitura) e a Fase 1.5 ampliaram o backend sem sair
do local-first e sem escrita de notas:

### A. Pendências da revisão da Fase 1 (cada uma com teste que falha antes)

1. Links com caminho: `[[pasta/Nota]]`, `[[pasta/Nota|alias]]` e `[[Nota.md]]`
   são indexados e resolvidos; o alvo cru é preservado para diagnóstico.
2. Embeds `![[arquivo]]` são ignorados nesta fase (não viram link).
3. Links dentro de crases inline (`` `[[x]]` ``) são ignorados, além dos code fences.
4. Symlink dentro da vault apontando para fora não pode ser indexado nem derrubar
   `index_vault`.
5. `PRAGMA synchronous = NORMAL` em toda conexão.

### B. Busca full-text (FTS5)

- Tabela virtual `notes_fts(path UNINDEXED, title, body)` com
  `tokenize = 'unicode61 remove_diacritics 2'`, mantida por triggers na `notes`
  e ligada pelo `rowid` (delete por rowid, nunca por path).
- `core/search.py`: `build_match_query` e `search_notes` com `snippet()` e
  `bm25` (pesos path 0.0, title 5.0, body 1.0).
- `GET /search?q=&tag=&limit=&offset=` com `SearchHit(path, title, snippet, score)`.
- Nunca rodar `VACUUM` no índice.

### C. Resolução de links e grafo

- Resolução determinística: stem sem diferenciar maiúsculas; alvo com caminho
  casa por sufixo do path; empate escolhe o caminho mais curto e depois a ordem
  alfabética.
- `GET /graph` com `tag`, `folder`, `include_unresolved`, `include_orphans` e
  `max_nodes`; `GET /graph/local?path=&depth=` (BFS não direcionado, depth ≤ 3).
- Nós, arestas e `degree` sem duplicatas; auto-links ignorados; nós não
  resolvidos só com `include_unresolved=true`.
- Montagem em lote (sem N+1), com teste de performance em vault de 2000 notas.

**Entregar:** testes vermelhos antes de cada correção; um commit por passo;
`pytest` e `ruff check .` verdes; `docs/ARCHITECTURE.md` com os fluxos de busca e
grafo; `docs/DECISIONS.md` com as decisões e trade-offs.

**Fora de escopo agora (não implementar):** escrita/edição de notas pela API,
tipos de propriedades, embeddings/RAG, agentes, servidor MCP, auto-update,
assinatura/notarização, Windows, bandeja, atalhos globais e mobile. A
autenticação permitida nesta fase é somente o token local do sidecar.

## 11. Como trabalhar

1. **Antes de codar**, leia o repositório e escreva um plano curto em `docs/PLAN.md`
   (arquivos que vai criar/alterar e por quê). Espere aprovação se houver dúvida real.
2. Trabalhe em passos pequenos, um tema por vez, rodando os testes a cada passo.
3. Não altere a arquitetura definida aqui sem registrar em `docs/DECISIONS.md`.
4. Se algo estiver ambíguo, **escolha a opção mais simples**, registre a dúvida e siga.
5. Ao final, produza **dois documentos para o dono estudar**:
   - `docs/ARCHITECTURE.md`: diagrama em texto (mermaid), responsabilidade de cada módulo,
     fluxo de uma requisição e fluxo de indexação.
   - `docs/DECISIONS.md`: uma entrada por decisão com **contexto, alternativas consideradas,
     escolha, trade-offs e o que reavaliar no futuro**. Inclua uma seção "Dúvidas abertas"
     e outra "Pontos que eu revisaria primeiro" (onde você tem menos certeza).

## 12. Definição de pronto

- [ ] `pytest` passa; `ruff check` sem erros.
- [ ] `docker compose up --build` sobe e `/docs` lista os endpoints.
- [ ] Rodar duas vezes `POST /index/rebuild` não duplica nada.
- [ ] Editar um arquivo na vault reflete no índice (watcher ou rebuild).
- [ ] Todos os casos da seção 9 têm teste.
- [ ] `docs/ARCHITECTURE.md` e `docs/DECISIONS.md` escritos.
- [ ] Nenhuma dependência nova sem justificativa registrada.

## 13. Próximas fases (para orientar o design, sem implementar)

- Fase 2: escrita atômica de notas, propriedades tipadas e views salvas.
- Fase 3: servidor MCP expondo a vault + agentes (organizador de inbox, resumo diário) com diff e aprovação.
- Fase 4: embeddings locais (sqlite-vec) e "pergunte à sua vault".
- Fase 5: casca em Tauri, backend como sidecar.
