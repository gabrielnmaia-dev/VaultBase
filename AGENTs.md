# AGENTS.md — VaultBase (backend)

Instruções para agentes de código (Claude Code, opencode, etc.) neste repositório.
Leia este arquivo inteiro antes de qualquer alteração.

## 1. O que é o projeto

VaultBase é um app de anotações **local-first** que une o melhor do Obsidian
(arquivos Markdown, links `[[ ]]`, backlinks, sem lock-in) com o melhor do Notion
(propriedades estilo database, views, templates), com agentes de IA que leem e
escrevem na vault.

Este repositório contém **somente o backend** (Python). A UI virá depois (Tauri + front web)
e falará com este backend por HTTP em `127.0.0.1`.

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

- Python 3.12, FastAPI, Uvicorn, `sqlite3` da stdlib (sem ORM), `python-frontmatter`, `watchdog`.
- Testes: `pytest`. Lint/format: `ruff` (adicionar ao `requirements-dev.txt`).
- Docker + docker compose para desenvolvimento.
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
├── main.py            # cria o FastAPI, registra routers, lifespan
├── config.py          # settings via env (sem lógica)
├── deps.py            # dependências do FastAPI (conexão do banco por requisição)
├── api/               # camada HTTP: routers + schemas Pydantic. Sem regra de negócio.
│   ├── health.py
│   ├── notes.py
│   ├── tags.py
│   └── index.py
├── services/          # casos de uso; orquestram core + db
└── core/              # lógica pura, sem HTTP
    ├── parser.py      # lê .md -> dict (título, tags, props, links, corpo)
    ├── db.py          # conexão e schema SQLite
    ├── indexer.py     # vault -> SQLite (incremental)
    ├── vault.py       # operações de arquivo seguras (resolver caminho, ler, escrever atômico)
    └── watcher.py     # observa a vault e reindexa (watchdog)
tests/                 # espelha a estrutura de app/
docs/
├── ARCHITECTURE.md
└── DECISIONS.md
```

### Regra de dependência

`api -> services -> core`. Nunca o contrário. `core` não conhece `services` nem `api`.

## 6. Convenções de código

- Identificadores em **inglês**; comentários, docstrings e docs em **português**.
- Type hints em tudo que for público. Funções pequenas, uma responsabilidade.
- Caminhos de nota na API e no banco são **relativos à vault**, com `/` (use `Path.as_posix()`).
- Sem estado global mutável. Conexão do SQLite é criada **por requisição** (`Depends` com `yield`
  e `close()` no `finally`), porque o `sqlite3` não é compartilhável entre threads.
- `PRAGMA foreign_keys = ON` e `PRAGMA journal_mode = WAL` em toda conexão.
- Erros de domínio viram exceções próprias em `core/`; a camada `api/` traduz para HTTP.
- Logging com o módulo `logging`, sem `print`.

## 7. Segurança (leia com atenção)

- **Path traversal:** todo caminho vindo de fora (API, agente) passa por `core/vault.py`,
  que resolve contra a raiz da vault e rejeita qualquer coisa que saia dela
  (`..`, links simbólicos, caminhos absolutos). Cobrir com testes.
- Aceitar apenas arquivos `.md` dentro da vault. Ignorar qualquer pasta que comece com `.`
  (`.obsidian`, `.trash`, `.git`).
- Nenhum endpoint executa comandos de shell nem lê arquivos fora da vault.
- Nada de segredos no repositório. Usar `.env` (já no `.gitignore`) e manter um `.env.example`.
- Contêiner roda como usuário não-root (`HOST_UID`/`HOST_GID`).

## 8. Formato da vault (invariantes)

- Nota = arquivo `.md` com frontmatter YAML opcional.
- Título: `title` do frontmatter; se ausente, nome do arquivo sem extensão.
- Tags: lista em `tags` (aceitar string única e normalizar para lista).
- Props: demais chaves do frontmatter. Listas e dicts são serializados como JSON texto no banco.
- Links: `[[Alvo]]`, `[[Alvo|alias]]`, `[[Alvo#seção]]` -> guardar apenas `Alvo`.
  Resolução de alvo é pelo **nome do arquivo**, sem diferenciar maiúsculas de minúsculas.
- YAML inválido em uma nota **não pode** derrubar a indexação: logar aviso e seguir.

## 9. Testes

- Todo comportamento novo tem teste. Todo bug corrigido ganha um teste que o reproduz antes.
- Testes usam `tmp_path` para vault e banco. **Nunca** tocar a vault real nem `./data`.
- Casos obrigatórios: lista em frontmatter, `tags` como string, link com alias e seção,
  arquivo em `.trash/`, YAML quebrado, nota removida do disco, nota editada (sem duplicar),
  tentativa de path traversal.

## 10. Escopo da tarefa atual: esqueleto da Fase 1

Já existem e **não devem ser reescritos do zero**: `core/parser.py`, `core/db.py`,
`core/indexer.py` (com testes do parser). Corrija, não substitua.

**Bugs conhecidos a corrigir no indexador** (cada um com teste):
1. `props` com valor lista/dict/data quebra o `sqlite3` -> serializar para texto.
2. `LINK_RE` captura `Alvo|alias` e `Alvo#seção` inteiros -> extrair só `Alvo`
   (idealmente reaproveitar o resultado do `parse_note`, uma única fonte da verdade).
3. `rglob("*.md")` inclui `.trash/` e pastas ocultas -> ignorar.
4. Uma nota com erro de parse derruba `index_vault` -> `try/except` com log.
5. Ler `st_mtime` **antes** de parsear.
6. Guardar o nome do arquivo (stem) em `notes` e comparar links com `COLLATE NOCASE`.

**Entregar:**
- `core/vault.py`, `deps.py`, `services/` e os routers abaixo.
- Endpoints (somente leitura + reindex):
  - `GET /health`
  - `GET /notes` (filtro opcional por `tag`)
  - `GET /notes/{path:path}` (nota + tags + props + links)
  - `GET /notes/{path:path}/backlinks`
  - `GET /tags`
  - `POST /index/rebuild`
- Reindexação ao subir a aplicação (`lifespan`) e `core/watcher.py` com opção de
  `PollingObserver` (eventos de arquivo não chegam em bind mount no Docker Desktop do Mac).
- Schemas Pydantic só na camada `api/`.

**Fora de escopo agora (não implementar):** escrita/edição de notas pela API, busca full-text,
embeddings/RAG, agentes, servidor MCP, autenticação, UI. Deixe apenas pontos de extensão
claros e documente-os.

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

- Fase 2: escrita atômica de notas, busca full-text (FTS5), propriedades tipadas e views salvas.
- Fase 3: servidor MCP expondo a vault + agentes (organizador de inbox, resumo diário) com diff e aprovação.
- Fase 4: embeddings locais (sqlite-vec) e "pergunte à sua vault".
- Fase 5: casca em Tauri, backend como sidecar.
