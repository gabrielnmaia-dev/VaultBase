# Decisões de arquitetura — Fase 1

Cada entrada registra o contexto, as alternativas consideradas, a escolha, os
trade-offs e o que reavaliar. Decisões pequenas e óbvias ficaram de fora.

## D1 — Usar `python-frontmatter` no parser

- **Contexto**: o parser manual não entendia listas, dicts, datas nem YAML
  inválido. O stack do AGENTS.md já previa `python-frontmatter`.
- **Alternativas**: continuar com parser manual; usar PyYAML direto; usar
  `python-frontmatter`.
- **Escolha**: `python-frontmatter`, mantendo `parse_note(path) -> dict`.
- **Trade-offs**: ganha-se YAML real e menos código; perde-se controle fino de
  casos exóticos de frontmatter.
- **Reavaliar**: se precisarmos preservar a ordem das chaves ou fazer parsing
  incremental de frontmatter muito grande.

## D2 — Título vem do frontmatter ou do stem

- **Contexto**: o parser antigo priorizava o heading `# `; o AGENTS.md manda
  `title` do frontmatter e, se ausente, o nome do arquivo sem extensão.
- **Alternativas**: manter heading como prioridade; usar heading como fallback;
  seguir o AGENTS.md.
- **Escolha**: seguir o AGENTS.md. Heading não define título.
- **Trade-offs**: notas sem frontmatter e com H1 diferente do nome do arquivo
  mostram o stem. É previsível e casa com a especificação.
- **Reavaliar**: se o produto quiser que o H1 seja o título visual padrão.

## D3 — Normalizar `tags` para lista

- **Contexto**: o frontmatter aceita `tags: dev`, `tags: "dev, python"` e
  `tags: [dev, python]`.
- **Alternativas**: aceitar só lista; normalizar só string; normalizar tudo.
- **Escolha**: string é quebrada por vírgula; listas são mantidas; itens viram
  `str` sem espaços e vazios são descartados.
- **Trade-offs**: tags com vírgula no nome não são suportadas.
- **Reavaliar**: se tags compostas forem necessárias, aceitar apenas lista YAML.

## D4 — Serializar props como texto

- **Contexto**: `sqlite3` não aceita `date`, `list` ou `dict` como parâmetro.
- **Alternativas**: coluna JSON no SQLite; tabela de valores tipados; texto.
- **Escolha**: `str` fica como está; `date`/`datetime` viram ISO 8601; o resto
  vira JSON com `json.dumps(..., default=str)`.
- **Trade-offs**: a API devolve texto; o cliente precisa interpretar. Perde-se o
  tipo original no banco.
- **Reavaliar**: na Fase 2, com propriedades tipadas, provavelmente haverá uma
  coluna de tipo ou serialização estruturada.

## D5 — Extrair links no parser

- **Contexto**: o indexador tinha uma regex própria que guardava
  `Alvo|alias` e `Alvo#seção` inteiros.
- **Alternativas**: regex no indexador; regex no parser; biblioteca de Markdown.
- **Escolha**: regex no parser, parando em `|` e `#`, com deduplicação e
  preservação do caso. Uma única fonte da verdade para o conteúdo.
- **Trade-offs**: links dentro de blocos de código ou comentários também são
  capturados; links quebrados em várias linhas não são suportados.
- **Reavaliar**: se precisarmos ignorar code blocks ou resolver embeds
  (`![[...]]`).

## D6 — `notes.stem` + comparação `COLLATE NOCASE`

- **Contexto**: backlinks devem achar `[[obsidian]]` quando existe
  `Obsidian.md`, sem diferenciar maiúsculas.
- **Alternativas**: comparar `path`; guardar o alvo já normalizado em minúsculas;
  guardar `stem` e comparar com `NOCASE`.
- **Escolha**: `notes.stem` guarda o nome do arquivo; a consulta de backlinks usa
  `links.target = ? COLLATE NOCASE`.
- **Trade-offs**: dois arquivos com o mesmo stem em pastas diferentes são
  indistinguíveis, como no Obsidian.
- **Reavaliar**: quando houver resolução de link para caminho real, guardar
  `target_path` resolvido e manter o alvo cru para diagnóstico.

## D7 — Migração por `PRAGMA user_version`

- **Contexto**: a coluna `stem` é nova e o SQLite é um índice descartável.
- **Alternativas**: `ALTER TABLE` condicional; recriar tabelas; versão de schema
  em tabela própria.
- **Escolha**: `SCHEMA_VERSION` + `PRAGMA user_version`. Se a versão for antiga,
  derruba e recria as tabelas do índice. Nunca toca na vault.
- **Trade-offs**: atualizar a versão apaga o índice local; a próxima subida ou
  rebuild repopula. É simples e evita índice parcialmente migrado.
- **Reavaliar**: se o índice passar a guardar dados caros de reconstruir (ex.:
  embeddings), trocar por migrações incrementais.

## D8 — Ignorar pastas ocultas e não-`.md`

- **Contexto**: `rglob("*.md")` indexava `.trash/` e `.obsidian/`.
- **Alternativas**: filtrar só `.trash`; filtrar tudo que começa com `.`.
- **Escolha**: ignorar qualquer parte do caminho que comece com `.`, tanto no
  indexador quanto no watcher e no resolver de caminhos.
- **Trade-offs**: notas dentro de pastas ocultas não são indexáveis.
- **Reavaliar**: se o produto quiser uma pasta oculta específica indexável.

## D9 — YAML inválido não derruba a indexação

- **Contexto**: uma nota quebrada interrompia `index_vault`.
- **Alternativas**: abortar tudo; pular a nota; indexar parcialmente.
- **Escolha**: `ParseError` no parser, `try/except` com `logger.warning` no
  indexador. A nota é pulada; o índice anterior dela, se existir, permanece.
- **Trade-offs**: o índice pode ficar desatualizado para uma nota quebrada até
  ela ser corrigida. Não há endpoint de erro por nota.
- **Reavaliar**: expor um relatório de notas com erro no rebuild.

## D10 — Ler `mtime` antes do parse

- **Contexto**: se o arquivo muda durante o parse, ler o `mtime` depois grava um
  índice com conteúdo antigo e data nova; a próxima passada não reindexa.
- **Alternativas**: ler depois; ler antes; usar hash do conteúdo.
- **Escolha**: ler antes do parse.
- **Trade-offs**: ainda existe uma janela pequena entre o `stat` e a leitura.
- **Reavaliar**: hash de conteúdo se a precisão de `mtime` não bastar.

## D11 — Transação por nota

- **Contexto**: reindexar é “apaga filhas e reinsere”.
- **Alternativas**: transação única para a vault inteira; transação por nota.
- **Escolha**: `with conn` dentro de `index_note`, uma transação por nota.
- **Trade-offs**: uma vault grande faz muitos commits; em compensação, uma nota
  quebrada não desfaz o trabalho das anteriores.
- **Reavaliar**: lote com transação única no rebuild completo, se performance
  virar problema.

## D12 — Caminhos só via `core/vault.py`

- **Contexto**: caminhos vêm da API e, no futuro, de agentes.
- **Alternativas**: validar no router; validar no service; centralizar no core.
- **Escolha**: `resolve_note_path` rejeita absoluto, `..`, ocultas, extensão
  diferente de `.md` e symlink que resolve para fora da vault.
- **Trade-offs**: caminhos válidos que usam `..` para “voltar e entrar” são
  rejeitados, mesmo que o resultado fique dentro da vault.
- **Reavaliar**: se a UI precisar normalizar caminhos com `..`.

## D13 — Conexão por requisição + WAL + foreign keys

- **Contexto**: `sqlite3` não é seguro para compartilhar conexão entre threads.
- **Alternativas**: conexão global com lock; pool; conexão por requisição.
- **Escolha**: `Depends` com `yield` e `close()` no `finally`; `PRAGMA
  foreign_keys = ON` e `journal_mode = WAL` em toda conexão.
- **Trade-offs**: abre/fecha conexão com frequência; WAL deixa arquivos
  `-wal`/`-shm` ao lado do banco.
- **Reavaliar**: pool ou conexão por thread se o volume de requisições crescer.

## D14 — `api -> services -> core`

- **Contexto**: o projeto será estudado e evoluído; misturar HTTP com regra de
  negócio dificulta teste.
- **Alternativas**: routers chamando `core` direto; services dentro de `api`.
- **Escolha**: routers só traduzem HTTP; services orquestram; `core` é puro.
- **Trade-offs**: mais arquivos e uma camada de indireção para casos simples.
- **Reavaliar**: se algum caso de uso ficar trivial demais para justificar
  service próprio.

## D15 — App factory + estado em `app.state`

- **Contexto**: testes precisam de vault/banco temporários sem tocar `./vault`
  nem `./data`.
- **Alternativas**: monkeypatch de variáveis globais; override de dependências;
  app factory com caminhos injetados.
- **Escolha**: `create_app(vault_path, db_path, start_watcher, watcher_polling)`;
  `deps` lê `request.app.state`.
- **Trade-offs**: o app global `app = create_app()` continua existindo para o
  Uvicorn; testes usam a factory.
- **Reavaliar**: settings com Pydantic Settings se a configuração crescer.

## D16 — Lifespan reindexa e watcher é opcional

- **Contexto**: a vault é a fonte da verdade; o índice pode estar velho ao subir.
- **Alternativas**: reindexar só sob demanda; reindexar no startup; watcher
  sempre ligado.
- **Escolha**: lifespan sempre roda `init_schema` + `index_vault`; watcher liga
  por `WATCHER_ENABLED` e usa `PollingObserver` quando `WATCHER_POLLING=1`.
- **Trade-offs**: startup fica proporcional ao tamanho da vault.
- **Reavaliar**: indexação em background ou incremental por diretório se a vault
  ficar muito grande.

## D17 — Dependências adicionadas

- **`python-frontmatter`**: parsing de YAML/frontmatter confiável; já previsto no
  stack do AGENTS.md. Sem ele, o parser manual continuaria com bugs.
- **`watchdog`**: exigido para o watcher da Fase 1; já previsto no AGENTS.md.
- **`httpx`** (dev): necessário para o `TestClient` do FastAPI nos testes de API.
  Não vai para a imagem de produção em teoria, mas o Dockerfile de dev instala
  `requirements-dev.txt`.
- **`ruff`** (dev): lint exigido pelo AGENTS.md e pelos comandos do compose.
- **Reavaliar**: fixar versões (`==`) quando o projeto começar a estabilizar.

## D18 — Contratos simples na API

- **Contexto**: Fase 1 é esqueleto e será estudada.
- **Alternativas**: `/tags` com contagem; props desserializadas; paginação.
- **Escolha**: `/tags` devolve `list[str]`; props devolvem `dict[str, str]` com o
  texto do banco; sem paginação.
- **Trade-offs**: o cliente não recebe tipos ricos nem contagem; listas grandes
  de notas vão inteiras.
- **Reavaliar**: na Fase 2, com views e propriedades tipadas.

## D19 — Sem autenticação nesta fase

- **Contexto**: a API escuta em `127.0.0.1` e a vault é local.
- **Alternativas**: token local; auth desde já; sem auth.
- **Escolha**: sem auth, conforme escopo.
- **Trade-offs**: qualquer processo local pode chamar a API.
- **Reavaliar**: antes de expor a API para a UI Tauri ou para agentes externos.

## D20 — Testes sempre em `tmp_path`

- **Contexto**: a vault real nunca pode ser tocada por teste.
- **Alternativas**: fixtures em `tests/fixtures`; `tmp_path`; banco em memória.
- **Escolha**: toda vault e todo banco de teste nascem em `tmp_path`; a app
  factory recebe esses caminhos e o watcher fica desligado.
- **Trade-offs**: cada teste cria e apaga arquivos; um pouco mais lento, mas
  isolado.
- **Reavaliar**: se precisar de testes de integração com uma vault fixa, usar
  fixture explicitamente separada.

## Dúvidas abertas

- **Stems duplicados**: `a/Nota.md` e `b/Nota.md` compartilham backlinks. Não há
  resolução por caminho ainda.
- **Props sem tipo**: a API devolve texto; o cliente não sabe se `"3"` é número,
  string ou data.
- **Migração destrutiva**: mudar `SCHEMA_VERSION` apaga o índice inteiro. Isso é
  aceitável enquanto o banco for só índice, mas impede dados derivados caros.
- **Watcher sem debounce**: salvar uma nota pode gerar mais de um evento e
  reindexar duas vezes. É barato hoje, mas pode piorar em vaults grandes.
- **Índice desatualizado**: `GET /notes/{path}` lê só o SQLite; se o watcher
  falhar, a API pode devolver 404 ou conteúdo velho até um rebuild.
- **Tags case-sensitive**: `Dev` e `dev` são tags diferentes. Não foi definido
  se devem ser normalizadas.
- **Paginação**: `/notes` devolve tudo. Ainda não há `limit`/`offset`.
- **`httpx2`**: o Starlette atual avisa que `httpx` no `TestClient` está
  obsoleto. A suíte passa, mas o aviso deve ser resolvido quando a versão
  estável do `httpx2` for adotada.
- **Rebuild concorrente**: dois `POST /index/rebuild` ao mesmo tempo usam
  conexões diferentes; o WAL ajuda, mas não há lock explícito de rebuild.

## Pontos que eu revisaria primeiro

1. **Resolução de backlinks por stem**: é a decisão com mais chance de gerar
   comportamento estranho em vaults com nomes repetidos. O próximo passo natural
   é resolver `target` para `target_path` e manter o alvo cru para exibir.
2. **Migração por `user_version` + reindexação no startup**: simples, mas apaga o
   índice a cada mudança de schema e escala linearmente com a vault.
3. **Watcher sem debounce e com indexação síncrona no handler**: pode gerar
   eventos duplicados e bloquear a thread do observer em notas grandes.
4. **Props como texto cru na API**: resolve a Fase 1, mas empurra interpretação
   para o cliente e fica difícil de evoluir para propriedades tipadas.
5. **Dependências sem versão fixa e o aviso do `httpx`/`httpx2`**: o build não é
   reprodutível e o `TestClient` pode quebrar numa atualização do Starlette.
