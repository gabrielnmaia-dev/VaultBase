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

## D21 — Embeds `![[...]]` ignorados na Fase 1.5

- **Contexto**: o parser antigo capturava `![[arquivo]]` como link. O modelo só
  indexa notas `.md`; embeds costumam apontar para imagens/PDFs.
- **Alternativas**: ignorar; marcar com uma coluna `links.kind` (`link`/`embed`).
- **Escolha**: ignorar no parser com lookbehind no `LINK_RE`; embeds não viram
  link, backlink nem aresta.
- **Trade-offs**: transclusão de nota (`![[Nota]]`) fica fora do grafo e dos
  backlinks; o cliente não distingue embeds. Marcar exigiria schema, contrato de
  `/notes/{path}` e um consumidor que ainda não existe.
- **Reavaliar**: quando anexos entrarem no escopo; aí `links.kind` passa a fazer
  sentido e embeds resolvíveis podem virar aresta.

## D22 — Resolver links na consulta, não gravar `target_path`

- **Contexto**: criar, remover ou renomear uma nota pode mudar a resolução de
  links de **outras** notas (stem duplicado, caminho que passa a existir).
- **Alternativas**: (a) gravar `links.target_path` na indexação; (b) manter só o
  alvo cru e resolver na consulta, em lote.
- **Escolha**: (b). `core.graph.resolve_links` carrega notas (path, stem) e
  links em duas consultas e resolve os alvos em Python.
- **Trade-offs**: (a) deixaria consultas mais simples, mas exigiria re-resolver
  a vault inteira a cada nota criada/removida/renomeada (ou aceitar links
  desatualizados) e um passe global no watcher; (b) custa O(notas + links) por
  requisição de grafo/backlinks e memória proporcional, medido em ~32 ms para
  2000 notas. Também não há coluna para diagnóstico além do alvo cru.
- **Reavaliar**: se a vault crescer muito ou o grafo virar hot path; materializar
  `target_path` com um passe global de re-resolução e documentar a janela de
  inconsistência.

## D23 — Regra determinística de resolução de alvo

- **Contexto**: links podem ser `[[Alvo]]`, `[[Alvo|alias]]`, `[[pasta/Nota]]`,
  `[[Nota.md]]`, com ou sem seção, e o mesmo stem pode existir em pastas
  diferentes.
- **Alternativas**: resolver só por stem; normalizar tudo (inclusive path) para
  minúsculas no banco; usar a primeira nota encontrada.
- **Escolha**: normalizar o alvo (`strip` e remover sufixo `.md`
  case-insensitive); se contém `/`, casar por **sufixo do path**; senão, por
  **stem**; sempre sem diferenciar maiúsculas. Empate: menor `len(path)` e depois
  ordem alfabética. `links.target` mantém o alvo cru.
- **Trade-offs**: stems repetidos continuam ambíguos (escolha determinística,
  como no Obsidian); `[[sub/Outra]]` **não** cai para `Outra.md` na raiz porque
  não há fallback de path para stem; links quebrados ficam não resolvidos até a
  nota aparecer.
- **Reavaliar**: se o produto quiser fallback path→stem ou preferência pela nota
  aberta/recente.

## D24 — Backlinks reutilizam a resolução do grafo

- **Contexto**: a query antiga de backlinks comparava `links.target` com o
  `stem` da nota; `[[pasta/Nota]]` e `[[Nota.md]]` não geravam backlink e um
  auto-link aparecia como backlink de si mesmo.
- **Alternativas**: duplicar a regra em SQL (LIKE/sufixo); reutilizar
  `resolve_links`.
- **Escolha**: reutilizar `core.graph.resolve_links` em
  `services.notes.get_backlinks`, filtrando `target_path == rel` e
  `source != rel`.
- **Trade-offs**: cada backlink carrega todos os links da vault; aceitável na
  escala local e garante uma única fonte de verdade para resolução. A query usa
  o índice em memória, não o `idx_links_target_nocase`.
- **Reavaliar**: se backlinks forem muito frequentes, criar consulta SQL dedicada
  sobre `target_path` materializado.

## D25 — FTS5 independente vinculada por `rowid` e triggers

- **Contexto**: busca full-text sem dependência nova; o SQLite da imagem já tem
  FTS5 (3.55) e o índice é descartável.
- **Alternativas**: FTS5 *external content* com triggers; FTS5 contentless;
  tabela virtual independente.
- **Escolha**: tabela virtual independente
  `notes_fts(path UNINDEXED, title, body)` com
  `tokenize = 'unicode61 remove_diacritics 2'`, ligada a `notes.rowid`. Triggers
  `AFTER INSERT/UPDATE/DELETE` em `notes` mantêm a FTS; `UPDATE` apaga por
  `old.rowid` e reinsere por `new.rowid`; `DELETE` usa `old.rowid`, **nunca**
  `path`. `path` é `UNINDEXED` (não é buscável).
- **Trade-offs**: duplica título/corpo no arquivo do banco; triggers adicionam
  custo a cada escrita; apagar por rowid depende de `notes` continuar com rowid
  (não usar `WITHOUT ROWID`). Em troca, a FTS não depende de `path` e sobrevive
  a qualquer renomeação lógica.
- **Reavaliar**: se o tamanho do índice virar problema, migrar para external
  content (com garantia de rebuild) ou contentless.

## D26 — Schema v2, migração destrutiva e nunca rodar `VACUUM`

- **Contexto**: a FTS5 e os triggers exigem mudança de schema; o banco é só um
  índice reconstruível.
- **Alternativas**: migração incremental; derrubar e recriar; rodar `VACUUM`
  depois da migração.
- **Escolha**: `SCHEMA_VERSION = 2`; quando a versão é menor, derruba triggers,
  `notes_fts`, `links`, `props`, `tags` e `notes` e recria tudo. A próxima
  indexação (startup ou rebuild) repopula. **Nunca se roda `VACUUM` no índice.**
- **Trade-offs**: atualizar o código apaga o índice local e reindexa a vault;
  `VACUUM` bloquearia o banco e reescreveria o arquivo inteiro, então espaço de
  tombstones/segmentos antigos da FTS só é recuperado recriando o arquivo. Como o
  banco é descartável, apagar `data/index.db` resolve.
- **Reavaliar**: se o índice passar a guardar dados caros de reconstruir
  (embeddings), trocar por migrações incrementais.

## D27 — Consulta de busca parametrizada, snippet e score negativo

- **Contexto**: entrada livre pode conter `c++`, aspas, `-`, `:`, parênteses; o
  FTS5 interpreta esses símbolos como operadores.
- **Alternativas**: sanitizar removendo símbolos; montar sintaxe FTS com AND/OR;
  citar cada palavra e usar `*` na última.
- **Escolha**: `build_match_query` extrai palavras com `\w+`, coloca cada uma
  entre aspas duplas, adiciona `*` só na última (prefixo) e une com espaço (AND).
  Sem palavras -> `None` -> `200` com `[]`. O SQL é sempre parametrizado.
  `snippet(notes_fts, 2, '', '', '…', 30)` devolve texto puro sem realce;
  `bm25(notes_fts, 0.0, 5.0, 1.0)` com pesos path 0, título 5, corpo 1, ordenado
  crescente. O `score` exposto é o `bm25` cru (negativo; menor = melhor).
- **Trade-offs**: só a última palavra é prefixo; não há OR/NEAR; `remove_diacritics
  2` faz `reuniao` casar `reunião`, mas também pode aproximar palavras que só
  diferem por acento; quando o termo só aparece no título o snippet do corpo vem
  vazio; o cliente precisa inverter o score se quiser "maior é melhor".
- **Reavaliar**: se a UI precisar realce, operadores booleanos ou prefixo em
  todas as palavras.

## D28 — Grafo global: filtros depois da resolução e truncamento por `degree`

- **Contexto**: `/graph` tem filtros de tag/pasta, órfãos, não resolvidos e
  limite de nós.
- **Alternativas**: filtrar durante a resolução; resolver tudo e filtrar nós.
- **Escolha**: resolver todos os links (D22), filtrar nós por tag e por pasta
  (prefixo com fronteira de pasta: `sub` não casa `submarino.md`); arestas só
  entre nós visíveis; auto-links ignorados; pares (source, target) deduplicados
  (arestas recíprocas continuam duas); `degree` = entradas + saídas no conjunto
  visível, calculado antes do truncamento; `include_orphans=true` por padrão;
  `include_unresolved` cria `unresolved:<alvo em minúsculas>` (título = primeiro
  alvo cru, sem tags) apenas sem filtros ativos; acima de `max_nodes` mantém os
  maiores `degree` (desempate por `id`) e marca `truncated=true`; saída ordenada
  por `id` e por `(source, target)`.
- **Trade-offs**: alvos que só diferem por caixa colidem no mesmo nó não
  resolvido (id minúsculo); não resolvidos somem sob filtro de tag/pasta porque
  não têm esses atributos; um nó mantido no truncamento pode ter `degree` maior
  que o número de arestas devolvidas; recíprocas inflam `degree` como no
  Obsidian.
- **Reavaliar**: se a UI quiser não resolvidos sob filtro, agrupar recíprocas ou
  `degree` pós-truncamento.

## D29 — Grafo local: BFS não direcionado e subgrafo induzido

- **Contexto**: `/graph/local?path=&depth=` deve mostrar vizinhança da nota.
- **Alternativas**: BFS direcionado; só links de saída; incluir não resolvidos
  como folhas.
- **Escolha**: validar o caminho por `core.vault.resolve_note_path` (400 se
  inseguro, 404 se ausente no índice), fazer BFS não direcionado até `depth`
  (1–3, padrão 1), devolver o subgrafo induzido pelas notas visitadas com a
  direção original das arestas e `degree` medido dentro desse subgrafo; não
  inclui não resolvidos e não aplica `max_nodes` (`truncated=false`).
- **Trade-offs**: `depth=3` em vault densa pode trazer muitos nós (sem teto além
  do depth); vizinhos não resolvidos não aparecem, então uma nota que só aponta
  para alvos inexistentes aparece isolada; `degree` local difere do global.
- **Reavaliar**: se a UI quiser não resolvidos no local ou um teto de nós.

## D30 — Symlink para fora ignorado e `synchronous = NORMAL`

- **Contexto**: um symlink dentro da vault apontando para fora entrava em
  `files`; `index_note` lançava `ValueError`, o erro era logado e a entrada
  antiga ficava no índice. O SQLite rodava com `synchronous` padrão (FULL).
- **Alternativas**: só capturar a exceção; validar a resolução antes de listar;
  manter FULL.
- **Escolha**: `_is_inside` resolve cada arquivo e exige que o alvo real esteja
  dentro da raiz da vault; symlink para fora é pulado (e, se estava no índice,
  removido pela diferença `known - files`). Toda conexão usa
  `PRAGMA synchronous = NORMAL`.
- **Trade-offs**: um `resolve()` por arquivo na varredura; em queda de energia
  com WAL, as últimas transações podem se perder — aceitável para um índice
  reconstruível a partir da vault.
- **Reavaliar**: se o índice passar a guardar dados não reconstruíveis.

## D31 — Performance do grafo e índices

- **Contexto**: requisito de montar o grafo de uma vault gerada de 2000 notas
  com links aleatórios, sem N+1.
- **Alternativas**: criar índices extras para stems/sufixos; resolver com window
  functions em SQL; lote em Python.
- **Escolha**: 4 consultas em lote (títulos, tags, stems, links) e resolução em
  Python; nenhum índice novo foi necessário porque as PKs de `notes(path)`,
  `links(source_path, target)` e `tags(note_path, tag)` mais `idx_tags_tag`
  cobrem os acessos. O antigo `idx_links_target_nocase` ficou sem uso na Fase
  1.5, mas foi mantido por ser barato e útil para diagnóstico.
- **Medição** (`tests/test_graph_perf.py`, `random.seed(42)`, 2000 notas em 40
  pastas, 10 tags, 0–5 links aleatórios por nota, 5090 arestas):
  `build_graph` **~32 ms**; `build_local_graph` com `depth=2` **~22 ms** (32 nós).
  A suíte completa roda em ~5 s.
- **Trade-offs**: memória O(notas + links) por requisição; sem cache entre
  requisições; acima de 2000 nós o grafo é truncado por padrão.
- **Reavaliar**: se a vault passar de dezenas de milhares de notas; aí
  materializar resolução/adjacência ou usar window functions.

## D11 — Sidecar PyInstaller em modo onefile

- **Contexto**: o Tauri precisa iniciar um único backend sem Python nem Docker
  instalados para o usuário. O `externalBin` espera um executável por target.
- **Alternativas**: `onefile` (um executável que extrai o runtime em diretório
  temporário) ou `onedir` (inicialização tende a ser menor, mas exige empacotar
  e localizar um diretório inteiro de recursos).
- **Escolha**: PyInstaller 6.22.3 (publicado em 2026-09-12) em `onefile`, com
  hidden imports explícitos do Uvicorn e do backend nativo do watchdog. O
  script usa o triple de `rustc -vV`; não há cross-compile.
- **Validação Linux**: binário isolado respondeu 401 sem/com token errado e 200
  com token; abertura até `/health` em **~545 ms** na máquina de desenvolvimento
  (vault de uma nota). O bootloader criou um filho e `SIGTERM` concluiu o
  lifespan, encerrou pai e filho e não deixou processo no `pgrep`.
- **Trade-offs**: a extração temporária adiciona tempo de abertura e o bootloader
  cria dois processos; o desligamento precisa ser validado também no macOS. O
  tempo medido não é promessa para vaults grandes ou máquinas mais lentas.
- **Reavaliar**: migrar para `onedir` se a abertura real ficar lenta ou se o
  encerramento deixar órfãos; medir em hardware modesto e no macOS antes de
  distribuir.

## D12 — Encerramento do sidecar sem processos órfãos

- **Contexto**: PyInstaller onefile cria um bootloader pai e o Python filho. Um
  kill simples no pai pode deixar o filho órfão; além disso, o RunEvent de saída
  não é garantido se o processo Tauri for morto.
- **Alternativas**: confiar no RunEvent::Exit; kill só no PID direto; matar o
  process group do sidecar; monitorar o PID do app Tauri.
- **Escolha**: plugin shell cria um process group dedicado e `stop_backend`
  envia SIGTERM antes do fallback kill do grupo. O sidecar recebe `PARENT_PID`
  e monitora o Tauri a cada 250 ms, pedindo shutdown gracioso ao Uvicorn quando
  o app desaparece. Isso cobre também o filho extraído pelo onefile.
- **Trade-offs**: o monitor usa PID, não um canal de IPC, então reutilização
  imediata de PID é uma possibilidade remota; Linux e macOS compartilham essa
  abordagem Unix. A validação no Linux confirmou dois processos vivos durante o
  uso e nenhum após fechar/matar o app.
- **Reavaliar**: trocar por death signal nativo/canal explícito se houver
  evidência de reutilização de PID; validar o mesmo roteiro no macOS.

## D13 — Token local e TrustedHost no backend compartilhado

- **Contexto**: o sidecar é HTTP local e a webview precisa provar que pertence à
  abertura atual do app. Docker/dev deve continuar simples.
- **Alternativas**: autenticar só o Tauri, confiar apenas em loopback, ou exigir
  Bearer em todas as rotas quando `API_TOKEN` existir.
- **Escolha**: middleware global com `secrets.compare_digest` e 401 vazio para
  token ausente/errado; sem `API_TOKEN`, auth desligada com aviso em log.
  `TrustedHostMiddleware` aceita somente `127.0.0.1` e `localhost`. Não há CORS.
- **Trade-offs**: clientes HTTP existentes precisam usar Host válido; até
  `/health`, `/docs` e `/openapi.json` pedem token no desktop. O token está no
  ambiente do processo e na memória da webview, não em store/logs.
- **Reavaliar**: se surgir outro cliente local, definir como ele recebe o token;
  se for necessário IPv6, ampliar host/bind com testes específicos.

## Dúvidas abertas

- **Embeds fora do grafo**: `![[Nota]]` é ignorado; transclusão não gera backlink
  nem aresta até anexos/embeds entrarem no escopo.
- **Path sem fallback para stem**: `[[sub/Outra]]` não resolve `Outra.md` na
  raiz. É intencional (path é path), mas pode surpreender quem renomeia pastas.
- **Resolução em consulta O(notas + links)**: ~32 ms para 2000 notas, sem cache;
  cresce linearmente e carrega a vault inteira em memória por requisição de
  grafo/backlink.
- **Grafo local sem não resolvidos e sem teto**: links quebrados não aparecem e
  `depth=3` em vault densa pode devolver muitos nós.
- **Busca**: snippet sem realce (texto puro); `score` é `bm25` negativo;
  `remove_diacritics 2` aproxima palavras que só diferem por acento; só a última
  palavra é prefixo e não há OR.
- **Props sem tipo**: a API devolve texto; o cliente não sabe se `"3"` é número,
  string ou data.
- **Migração destrutiva e sem VACUUM**: schema v2 apaga o índice local e
  reindexa; tombstones da FTS só são recuperados recriando o arquivo (nunca
  rodar VACUUM).
- **Índice desatualizado**: `GET /notes/{path}` lê só o SQLite; se o watcher
  falhar, a API pode devolver 404 ou conteúdo velho até um rebuild.
- **Tags case-sensitive**: `Dev` e `dev` são tags diferentes. Não foi definido
  se devem ser normalizadas.
- **Paginação**: `/notes` devolve tudo. Ainda não há `limit`/`offset`.
- **`httpx2`**: o Starlette atual avisa que `httpx` no `TestClient` está
  obsoleto. A suíte passa, mas o aviso deve ser resolvido quando a versão
  estável do `httpx2` for adotada.

## Pontos que eu revisaria primeiro

1. **Embeds ignorados**: é a decisão mais provável de mudar quando anexos
   entrarem; hoje `![[Nota]]` some de backlinks e grafo.
2. **Grafo local só com resolvidos e sem teto**: nota com links quebrados
   aparece isolada; `depth=3` em vault densa pode explodir em número de nós.
3. **Resolução em consulta sem cache**: simples e sempre consistente, mas cada
   `/graph` ou backlink relê notas e links e resolve tudo em memória; escala
   linear.
4. **Regra de resolução**: o desempate por menor path (e a ausência de fallback
   path→stem) pode escolher uma nota inesperada em vaults com nomes repetidos.
5. **Busca**: `score` negativo cru, snippet sem realce e `remove_diacritics 2`
   sem distinção de acento; são decisões de contrato que a UI vai sentir.

---

# Decisões da Fase 3 — Databases (+ base mínima de escrita)

## D25. Base mínima de escrita da Fase 2 incluída na Fase 3

- **Contexto:** o pré-requisito declarado (Fase 2: escrita + editor) não estava
  presente no repositório.
- **Alternativas:** bloquear a Fase 3 até entregar o editor completo; entregar
  junto apenas a infraestrutura mínima de escrita necessária para Databases.
- **Escolha:** implementar `atomic_write_*`, `compute_version`/`matches_etag`,
  `yaml_rt.py` (`ruamel.yaml`) e `PATCH /notes/{path}/properties` (`If-Match`
  `412`/`428`), deixando o editor completo de corpo de notas para depois.
- **Trade-off:** a edição de notas pela UI acontece via propriedades das
  databases; o corpo completo continua somente leitura.

## D26. `ruamel.yaml` para round-trip YAML

- **Contexto:** editar frontmatter e arquivos `.vbase` sem destruir comentários
  nem reformatar arquivos do usuário.
- **Alternativas:** `PyYAML` (descarta comentários e altera aspas); parser
  manual (frágil para listas/mapas aninhados); `ruamel.yaml==0.18.10`.
- **Escolha:** adicionar `ruamel.yaml==0.18.10` ao `requirements.txt` (versão
  exata e madura).
- **Trade-off:** nova dependência leve, usada apenas em caminhos de escrita.

## D27. Schema SQLite v3 com `props` tipada e `databases` separada

- **Contexto:** filtrar e ordenar por número/data/texto em vaults grandes sem
  ler e desserializar todas as notas a cada consulta.
- **Alternativas:** manter `props(value TEXT)` e filtrar em Python; colunas
  tipadas + índices compostos em `SCHEMA_VERSION = 3`.
- **Escolha:** `props(note_path, key, value_json, value_type, value_text, value_num, value_date)`
  com índices `(key, value_text)`, `(key, value_num)` e `(key, value_date)`,
  além da tabela `databases` isolada de `notes`/`notes_fts`/grafo.
- **Trade-off:** migração destrutiva do índice (aceitável porque o SQLite é
  descartável e reconstruído da vault).

## D28. Benchmark medido com 5000 notas

Teste `tests/test_database_perf.py` (5000 notas geradas com seed fixa, Linux,
Python 3.14, SQLite WAL + `synchronous=NORMAL`):

- `index_vault` (5000 notas do zero): **2077,5 ms**
- `query_database_rows` página de 100 (sort por `prazo`): **15,5 ms**
- `query_database_rows` filtro composto (`status = fazendo AND prioridade >= 4`) + sort desc: **15,5 ms**
- `query_database_rows` board de 500 cartões: **31,1 ms**

## D29. Segurança SQL do motor de consulta

- **Escolha:** operadores e direções de ordenação validados por whitelist
  fechada (`ALLOWED_OPS`, `ALLOWED_SORT_DIRS`); nomes de propriedade sempre
  passados como parâmetro `?`; limites `MAX_FILTER_DEPTH=6`,
  `MAX_FILTER_NODES=50`, `MAX_SORT_RULES=5`, `MAX_PROP_NAME_LEN=128` e
  `MAX_LIMIT=500`.
- **Cobertura:** `tests/test_query.py` testa tentativas de SQL injection em nome
  de propriedade, valor, operador e direção de ordenação, além de árvores
  profundas/largas.

## D30. Comparativo com Obsidian Bases (`.base`) e recomendação

Baseado na documentação oficial do Obsidian Bases (`obsidian.md`):

| Aspecto | VaultBase (`.vbase`) | Obsidian Bases (`.base`) |
| --- | --- | --- |
| Formato | YAML standalone (`.vbase`) | YAML standalone (`.base`) ou bloco ` ```base ` em notas |
| Origem / filtro | `source.folder` + `source.where` + filtro de árvore JSON (`and`/`or`/`{prop,op,value}`) | `filters` globais e por view com expressões em string (`file.hasTag("x")`, `status != "done"`) |
| Tipos | Declarados explicitamente em `properties` (`select`, `relation`, `date`, etc.) | `properties` guarda sobretudo exibição (`displayName`); tipagem vem do frontmatter/Vault |
| Fórmulas e agregações | Fora de escopo nesta fase | `formulas` e `summaries` nativos |
| Views | `table`, `board`, `calendar` | `table`, `list`, `cards`, `kanban`, `map` |

- **Recomendação:** manter `.vbase` simples e explícito agora (sem parser de
  expressões arbitrárias), porque a validação Pydantic + SQL parametrizado
  oferecem segurança e previsibilidade. Caso no futuro se deseje interoperar
  com Obsidian Bases, criar um **conversor/importador opcional** (`.base` →
  `.vbase`) para o subconjunto comum (`folder`/`tag`/views `table`/`kanban`),
  evitando acoplar o motor principal ao DSL de expressões do Obsidian.

## Pontos de menor certeza da Fase 3 (revisar primeiro)

1. **`_read_version_safe` no retorno de `query_database_rows`:** lê os bytes de
   cada arquivo da página atual para calcular o SHA-256 (`version`). É rápido
   para páginas de 100 linhas, mas pode pesar em `limit=500` em discos lentos;
   vale considerar armazenar `content_hash` na tabela `notes` no futuro.
2. **Coerção no SQL vs. na exibição:** quando uma nota guarda um número como
   string `"42"`, `extract_indexed_prop` preenche `value_num` para o SQL filtrar
   certo; já uma lista aninhada de relação `[[Alvo]]` é normalizada apenas em
   Python (`parse_relation_value`), então filtros `eq`/`contains` em `relation`
   dependem da forma serializada em `value_text`.
3. **Round-trip de listas no `ruamel.yaml`:** `_merge_roundtrip` preserva
   comentários em mapas (`CommentedMap`), mas substitui listas (`views`,
   `options`) por completo — comentários inline dentro de itens de lista podem
   se perder em `PUT /databases/{path}`.
4. **Conflito de concorrência SQLite (#7 em `BACKEND_GAPS.md`):** deixado fora
   desta entrega conforme recomendado; o front segue usando a fila serial em
   `src/api/client.ts` para evitar 500 em chamadas paralelas.
5. **Drag-and-drop real em WebKitGTK/Linux:** o Kanban com `@dnd-kit/core` foi
   testado em Vitest com mock do `DndContext`, mas ainda não foi validado com
   arrasto de mouse real no navegador/WebKitGTK (coberto em `DB_SMOKE_TEST.md`).

---

# Decisões de escrita completa de notas e UI/UX

## D31. Criação e edição completa de notas pela API

- **Contexto:** a UI só permitia editar propriedades via Databases; título e
  corpo das notas eram somente leitura. A base de escrita (`atomic_write_*`,
  `compute_version`/`matches_etag`, `yaml_rt.py`) já existia.
- **Alternativas:** editar arquivos direto no cliente (quebraria o contrato
  HTTP e a validação de caminhos); expor um endpoint genérico de patch de
  arquivo; ou manter dois endpoints explícitos (criar e atualizar).
- **Escolha:** `POST /notes` cria com `title`/`body`/`tags` e `path` ou
  `folder` opcionais, nunca sobrescreve (`409`) e renderiza o arquivo novo do
  zero para que um corpo que comece com `---` não seja interpretado como
  frontmatter. `PUT /notes/{path}` atualiza título, corpo, tags e
  `set`/`unset` de propriedades, exige `If-Match` (`428`/`412`), usa
  round-trip YAML, grava atomicamente e reindexa na mesma requisição.
- **Trade-off:** título/corpo/tags são substituídos em bloco (não há edição
  parcial de corpo); propriedades usam `set`/`unset` para não apagar chaves não
  enviadas. Não há endpoint de exclusão de notas nesta entrega.

## D32. Versão capturada ao entrar em edição no frontend

- **Contexto:** o TanStack Query pode atualizar a nota em segundo plano
  (watcher/external edit) enquanto o usuário edita. Se o salvamento usasse a
  versão mais recente do cache, uma alteração externa seria sobrescrita em
  silêncio.
- **Alternativas:** usar sempre `noteQuery.data.version`; desabilitar refetch
  durante a edição; ou congelar a versão de edição.
- **Escolha:** `NoteView` guarda `editingVersion` ao iniciar a edição e envia
  essa versão no `If-Match`. Em `412`, o editor permanece com o rascunho e
  oferece recarregar do disco (ou continuar editando após revisar).
- **Trade-off:** conflito fica explícito ao usuário; recarregar descarta o
  rascunho local, por isso é uma ação explícita com confirmação de descarte ao
  cancelar quando há alterações.

## D33. Reformulação de UI/UX guiada por heurísticas de Nielsen

- **Contexto:** a interface anterior escondia ações de edição, misturava
  navegação e conteúdo e deixava o usuário sem feedback claro ao criar ou
  salvar notas.
- **Escolha (mapeamento das heurísticas):**
  1. **Visibilidade do status:** feedback de `Salvando…`, sucesso, erro e
     conflito; indicador de alterações não salvas; estados de carregamento
     explícitos.
  2. **Correspondência com o mundo real:** ações rotuladas em português
     (`Nova nota`, `Editar nota`, `Salvar alterações`, `Cancelar`) e blocos
     com títulos claros (conteúdo, propriedades, contexto).
  3. **Controle e liberdade:** modo leitura/edição, cancelar com confirmação
     de descarte, recarregar do disco em conflito.
  4. **Consistência e padrões:** mesmo botão/diálogo de criação a partir da
     home, sidebar e topbar; atalho `Ctrl/Cmd+S` para salvar.
  5. **Prevenção de erros:** `If-Match` com versão capturada, validação de
     título/caminho no diálogo de criação, preview do caminho final, toolbar
     de Markdown no editor.
  6. **Reconhecimento em vez de memorização:** barra de ações fixa com
     comandos visíveis, busca com atalho exibido, notas recentes na home e
     painel de contexto apenas na rota da nota.
  7. **Flexibilidade e eficiência:** atalhos de teclado, edição direta de
     tags/propriedades e criação em qualquer tela.
  8. **Estética e minimalismo:** hierarquia por blocos, painel direito fora da
     home/grafo, tipografia e espaçamento consistentes.
  9. **Ajuda a reconhecer e corrigir erros:** mensagens de erro da API em
     português com ação de tentar novamente/recarregar.
  10. **Ajuda e documentação:** dicas contextuais (atalho de busca) e rótulos
      acessíveis nos controles.
- **Trade-off:** mais estados e componentes no frontend (editor, diálogo,
  toolbar) e mais testes; em troca o fluxo principal de criar/abrir/editar/salvar
  fica explícito e previsível.
