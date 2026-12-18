# Lacunas do contrato da API

Itens que o front precisa e que o backend atual não oferece, com impacto e
sugestão. O front nunca altera o backend; segue com a melhor alternativa e
registra a dívida em `DECISIONS.md`.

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
