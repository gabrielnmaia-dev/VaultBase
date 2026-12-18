# Lacunas do contrato da API

Itens que o front precisa e que o backend atual não oferece, com impacto e
sugestão. O front nunca altera o backend; segue com a melhor alternativa e
registra a dívida em `DECISIONS.md`.

> O item 7 é um bug de concorrência observado ao vivo (não só uma lacuna de
> contrato). Ele está registrado aqui porque a correção é no backend, fora do
> escopo de alteração do front.

## 1. Caminhos resolvidos dos wikilinks do corpo

- **O que falta:** `GET /notes/{path}` devolve `links: string[]` com os alvos
  crus (ex.: `"Alvo"`, `"pasta/Nota"`, `"Nota.md"`), sem o caminho da nota
  resolvida nem a posição do wikilink no corpo. O backend já resolve esses
  alvos internamente para backlinks/grafo (`core/graph.py`).
- **Por que importa:** o front precisa transformar `[[Alvo]]`, `[[Alvo|alias]]`
  e `[[Alvo#seção]]` do corpo em links navegáveis e distinguir os não
  resolvidos. Sem o caminho resolvido, o front duplica a regra de resolução
  (stem/path, desempate determinístico) e precisa baixar a lista de todas as
  notas em cada visualização para montar o índice.
- **Sugestão:** incluir em `NoteDetail` uma lista `resolved_links` com
  `{ target, path, section? }` (ou `links: { target, target_path }[]`), mantendo
  `target` cru para diagnóstico. Alternativamente um endpoint de resolução em
  lote (`POST /links/resolve`) para o corpo renderizado.
- **Alternativa usada no front:** `src/lib/wikilinks.ts` replica a resolução
  determinística e recebe `GET /notes`; links sem correspondência viram
  `<span>` com estilo "não resolvido" e não navegam.

## 2. Tags por nota em `GET /notes`

- **O que falta:** `NoteSummary` só tem `path`, `title`, `updated_at`. As tags
  só aparecem em `NoteDetail` e no grafo.
- **Por que importa:** a sidebar filtra por tag via `GET /notes?tag=`, mas não
  consegue mostrar as tags de cada item da lista sem buscar cada nota ou o
  grafo inteiro.
- **Sugestão:** adicionar `tags: string[]` em `NoteSummary`.

## 3. Propriedades sem tipo

- **O que falta:** `NoteDetail.props` é `Record<string, string>`. O backend
  serializa listas/dicts/datas como JSON texto.
- **Por que importa:** o front só consegue inferir lista quando o texto começa
  com `[` e termina com `]`, e exibe todo o resto como texto; datas, números e
  booleanos não têm tipo para formatação/edição futura.
- **Sugestão:** definir o contrato de `props` tipadas (ver decisão pendente no
  backend) expondo `{ key, type, value }` ou um objeto JSON tipado.

## 4. Listagem de pastas

- **O que falta:** não há endpoint para listar pastas; `GET /graph` aceita
  `folder` como prefixo com fronteira de pasta.
- **Por que importa:** o filtro "pasta" do grafo global fica como campo de texto
  livre (aceita prefixo), sem autocomplete das pastas existentes.
- **Sugestão:** `GET /folders` (lista de prefixos de pasta existentes) ou incluir
  as pastas conhecidas em uma resposta de metadados da vault.

## 5. Feedback do rebuild

- **O que falta:** `POST /index/rebuild` devolve apenas `{ status: "ok" }`.
- **Por que importa:** o botão "Reindexar" não consegue informar quantas notas
  foram indexadas/removidas, nem distinguir rebuild sem mudanças de rebuild que
  alterou algo.
- **Sugestão:** devolver contadores (ex.: `indexed`, `removed`, `unchanged`,
  `errors`) sem expor conteúdo das notas.

## 6. Grafo local sem não resolvidos e sem teto

- **O que falta:** `GET /graph/local` devolve só notas resolvidas (por design) e
  não aceita filtros nem `max_nodes`.
- **Por que importa:** uma nota que só aponta para alvos inexistentes aparece
  isolada no grafo local; `depth=3` em vault densa pode gerar um grafo grande
  sem aviso de truncamento.
- **Sugestão:** avaliar incluir arestas para nós `unresolved:*` (como em
  `/graph` com `include_unresolved=true`) e um teto opcional de nós.

## 7. Conexão SQLite compartilhada entre threads (500 em requisições paralelas)

- **O que falta:** o backend não é seguro para requisições concorrentes. Cada
  dependência `get_db` abre uma conexão SQLite comum (`sqlite3.connect`, com
  `check_same_thread=True` por padrão), que é usada/fechada em threads
  diferentes do pool do anyio. Ao carregar a nota, o navegador dispara
  `/notes`, `/tags`, `/notes/{path}` e `/notes/{path}/backlinks` em paralelo e
  alguma dessas requisições falha de forma intermitente.
- **Erro observado nos logs do container:**
  `sqlite3.ProgrammingError: SQLite objects created in a thread can only be
used in that same thread.` em `app/deps.py:17` (`conn.close()`) e em
  `app/services/notes.py:38` (`conn.execute`), respondendo
  `500 Internal Server Error`.
- **Por que importa:** a tela inicial e a visualização da nota fazem consultas
  paralelas por natureza; o erro aparece de forma não determinística e quebra a
  experiência mesmo com o backend saudável em `/health`.
- **Sugestão:** corrigir no backend a fronteira de threads da conexão — por
  exemplo, criar e fechar a conexão dentro da mesma função síncrona/thread (ou
  usar `check_same_thread=False` com lock/serialização explícita, ou migrar
  para `aiosqlite`/uma conexão por thread) e adicionar um teste que dispare
  requisições concorrentes contra a API.
- **Mitigação temporária no front:** `src/api/client.ts` serializa as
  requisições em uma fila por aba (no máximo uma requisição em voo) e
  transforma 5xx genérico em mensagem clara com retry. A fila evita o caso
  comum de uma aba, mas não protege múltiplas abas nem outros clientes; por
  isso a correção no backend continua necessária. Ver `docs/DECISIONS.md`.
