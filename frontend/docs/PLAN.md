# Plano — frontend inicial do VaultBase

Status: **concluído** (passos 1–11; commits um por passo). A entrega cobre as
funcionalidades 1–9 do escopo, com validação ao vivo registrada ao final deste
arquivo. Lacunas do backend em `docs/BACKEND_GAPS.md`; decisões e dívidas
técnicas em `docs/DECISIONS.md`.

Escopo: front somente leitura em `frontend/`, integrado à API existente. Nada
fora de `frontend/` será alterado (exceto `.gitignore` se necessário). O backend
não muda; lacunas do contrato serão registradas em `docs/BACKEND_GAPS.md`.

Contrato confirmado em `GET http://127.0.0.1:8000/openapi.json` (backend rodando
via Docker Compose):

- `GET /health` -> `{ status: string }`
- `GET /notes?tag=` -> `NoteSummary[]` (`path`, `title`, `updated_at`)
- `GET /notes/{path}` -> `NoteDetail` (`path`, `title`, `body`, `updated_at`,
  `tags: string[]`, `props: Record<string,string>`, `links: string[]`)
- `GET /notes/{path}/backlinks` -> `Backlink[]` (`path`, `title`)
- `GET /tags` -> `string[]`
- `GET /search?q=&tag=&limit=&offset=` -> `SearchHit[]` (`path`, `title`,
  `snippet`, `score`)
- `GET /graph?tag=&folder=&include_unresolved=&include_orphans=&max_nodes=` ->
  `GraphResponse` (`nodes: GraphNode[]`, `edges: GraphEdge[]`,
  `truncated: boolean`)
- `GET /graph/local?path=&depth=` -> `GraphResponse`
- `POST /index/rebuild` -> `{ status: string }`

`GraphNode = { id, title, tags, degree, resolved }`;
`GraphEdge = { source, target }`.

## Decisões já visíveis no contrato

- **Wikilinks sem resolved path (gap):** `/notes/{path}` devolve apenas os alvos
  crus em `links: string[]`, sem o caminho resolvido para cada wikilink do
  corpo. O front vai duplicar a regra determinística do backend (stem sem
  diferenciar maiúsculas; alvo com `/` casa por sufixo do path; empate pelo menor
  path e depois ordem alfabética) usando a lista de notas de `GET /notes`.
  Registrar em `BACKEND_GAPS.md` e como dívida técnica em `DECISIONS.md`.
- **Props sem tipo:** `props` é `Record<string, string>`. Renderizar texto;
  se o texto for JSON válido de lista, mostrar como chips; deixar `TODO`
  apontando para a decisão pendente de propriedades tipadas.
- **Snippet é texto puro:** não usar Markdown/HTML no snippet da busca.
- **Sem endpoint de pastas:** o filtro de pasta do grafo será um campo de texto
  (prefixo), validado no cliente conforme a API.
- **Vault maior:** só existe a vault de exemplo (`vault/ideia.md`). Não há vault
  maior para validação ao vivo; registrar essa limitação na entrega (os testes
  unitários cobrem transformações e listas grandes com mocks).

## Ordem dos passos (um commit por passo)

1. **Planejamento (este commit)**
   - `frontend/AGENTS.md`: regras adaptadas do AGENTS.md raiz.
   - `frontend/docs/PLAN.md`: este plano.
   - Parar e aguardar aprovação antes de qualquer código.

2. **Scaffold do projeto**
   - `package.json`, `.npmrc` (`save-exact=true`), `package-lock.json`,
     `vite.config.ts` (proxy `/api` -> `http://127.0.0.1:8000` removendo o
     prefixo, `server.proxy`), `tsconfig*.json` strict, ESLint, Prettier,
     Tailwind CSS (tokens via CSS), `index.html`, `src/main.tsx`, shell mínimo,
     teste smoke e `.gitignore` do front se necessário.
   - Escolher versões exatas com mais de 14 dias de publicação e verificar as
     datas de publicação no npm antes de fixar.
   - Commit `chore(frontend): estrutura Vite, React, TS e Tailwind`.

3. **Camada de API + contrato gerado**
   - `npm run gen:api` -> `src/api/schema.d.ts` (via `openapi-typescript`).
   - `src/api/client.ts`: `VITE_API_BASE` (padrão `/api`), `apiFetch`, `ApiError`
     com status/detalhe e tratamento de erro de rede.
   - `src/api/paths.ts`: codificação de path por segmento com
     `encodeURIComponent` preservando `/`.
   - Wrappers tipados para todos os endpoints do contrato (incluindo
     `rebuildIndex`).
   - Testes da codificação de caminhos com `/` (incluindo `sub/Nota.md`,
     espaços e acentos).
   - Commit `feat(api): cliente tipado e geração de schema a partir do openapi`.

4. **Design system, tema, layout e roteamento**
   - Tokens de cor em CSS (tema escuro padrão, claro via
     `prefers-color-scheme` + alternador manual persistido), tipografia local,
     foco visível, detalhes sóbrios.
   - Layout em 3 áreas (sidebar, centro, painel direito) responsivo até ~900 px
     (painel direito vira aba).
   - Roteamento por hash: `#/note/<path>` e `#/graph`, com reload e
     voltar/avançar.
   - `ErrorBoundary` global e tela de erro de rota.
   - Commit `feat(ui): tokens de tema, layout responsivo e rotas por hash`.

5. **Sidebar: lista de notas, filtro por tag e reindexar**
   - `useQuery` de `/notes?tag=` e `/tags`.
   - Lista com título e caminho, seleção navega para `#/note/<path>`.
   - Filtro por tag, estados de carregando/vazio/erro e retry.
   - Botão "Reindexar" (`useMutation` de `POST /index/rebuild`) com feedback e
     invalidação das queries de notas/tags/grafo.
   - Commit `feat(notes): lista de notas com filtro por tag e reindexação`.

6. **Visualização da nota, Markdown e propriedades**
   - Busca de `NoteDetail`, título, chips de tags, corpo com
     `react-markdown` + `remark-gfm` e estilos de documento (títulos, listas,
     citações, tabelas, código).
   - Teste garantindo que HTML cru no Markdown não é interpretado.
   - Aba/área de propriedades: chave/valor em texto; se o valor parecer JSON de
     lista, renderizar chips; `TODO` para propriedades tipadas.
   - Tratamento de 404 (nota não encontrada) e 4xx (caminho inválido).
   - Commit `feat(note): renderiza Markdown com segurança e propriedades`.

7. **Wikilinks e backlinks**
   - Parser/plugin de wikilinks ignorando code fences e crases inline, com
     alias (`[[Alvo|alias]]`) e seção (`[[Alvo#seção]]`).
   - Resolução no cliente replicando a regra do backend; links não resolvidos
     ficam em estilo próprio e não navegam.
   - Testes de alias, seção, code fence, crases, não resolvido e cliques.
   - Aba de backlinks com título e caminho clicáveis via
     `/notes/{path}/backlinks`; estado vazio.
   - Registrar o gap e a dívida técnica em `docs/BACKEND_GAPS.md` e
     `docs/DECISIONS.md`.
   - Commit `feat(links): wikilinks resolvidos no cliente e backlinks`.

8. **Busca com paleta de comandos (Ctrl/Cmd+K)**
   - Hook de busca com debounce (~250 ms), query no TanStack Query e estados
     carregando/vazio/erro.
   - Paleta acessível (Radix/shadcn ou diálogo próprio) aberta com Ctrl/Cmd+K;
     lista título, caminho e snippet em texto puro; navegação por teclado e
     Enter abre `#/note/<path>`.
   - Testes do hook (debounce e estados) e da interação da paleta.
   - Commit `feat(search): paleta de comandos com busca debounced`.

9. **Grafo global**
   - Rota `#/graph` com `react-force-graph-2d`, zoom/pan, clique abre nota.
   - Transformações puras em `src/lib/`: tamanho por `degree`, cor por primeira
     tag ou por pasta (seletor), destaque de nó + vizinhos no hover e
     esmaecimento do resto.
   - Filtros: tag, pasta, "mostrar órfãos", "mostrar não resolvidos";
     `max_nodes` padrão da API.
   - Aviso visível de `truncated=true`; destaque do nó da nota aberta (via
     estado/rota); `cooldownTicks` para congelar a simulação após estabilizar.
   - Testes de transformação (cor, tamanho, destaque de vizinhos).
   - Commit `feat(graph): grafo global interativo com filtros e destaque`.

10. **Grafo local no painel direito**
    - Aba "Grafo local" com seletor de profundidade 1–3 usando
      `/graph/local?path=&depth=` para a nota aberta.
    - Loading/erro/nota isolada e clique em nó vizinho navega para a nota.
    - Commit `feat(graph): grafo local no painel da nota`.

11. **Acabamento, erros e documentação**
    - Revisão de estados de erro (backend fora do ar com retry, 404, 4xx),
      acessibilidade, foco, responsividade ~900 px, tema.
    - `frontend/README.md` com comandos e como rodar backend + front.
    - `frontend/docs/DECISIONS.md` completo (contexto, alternativas, escolha,
      trade-offs, o que reavaliar) e `frontend/docs/BACKEND_GAPS.md`.
    - Validação ao vivo contra o backend rodando com a vault de exemplo;
      anotar observações.
    - Commit `docs(frontend): documenta decisões, lacunas da api e uso`.

## Gaps já identificados do backend (a detalhar em `BACKEND_GAPS.md`)

1. `/notes/{path}` não devolve os caminhos resolvidos dos wikilinks do corpo,
   só `links: string[]` cru. O front precisa duplicar a resolução para
   transformar `[[Alvo]]` em navegação e marcar não resolvidos.
2. `/notes` não devolve tags por nota; a sidebar filtra por tag via API, mas não
   consegue exibir chips sem buscar cada nota ou `/graph`.
3. `props` são `Record<string, string>` sem tipo; o front infere listas por JSON
   e marca `TODO` até a decisão de propriedades tipadas.
4. Não há endpoint para listar pastas; o filtro de pasta é texto livre/prefixo.
5. `POST /index/rebuild` devolve só `{status}`; não informa quantas notas foram
   indexadas/removidas.
6. `/graph/local` não inclui alvos não resolvidos (por design atual) e não
   aceita filtros/teto de nós.
7. Bug de concorrência observado ao vivo: conexão SQLite criada/usada/fechada
   em threads diferentes do pool do anyio; requisições paralelas do navegador
   (`/notes`, `/tags`, `/notes/{path}`, `/backlinks`) retornam 500
   intermitente com `sqlite3.ProgrammingError`. Mitigado no front com fila de
   requisições por aba; correção definitiva é no backend (ver
   `BACKEND_GAPS.md`, item 7).

## Validação ao vivo realizada

Ambiente: backend do Docker Compose em `127.0.0.1:8000` (container
`vaultbase-api-1`, `/health` 200) e Vite (`npm run dev`) em
`http://127.0.0.1:5173`, vault de exemplo com apenas `vault/ideia.md`.

- **API pelo proxy do Vite (sequencial):** `/api/health` ok; `/api/notes`
  devolve `ideia.md`; `/api/tags` devolve `["ia","projeto"]`;
  `/api/notes/ideia.md` devolve título "Ideia do app", corpo, tags e props
  `{"status":"rascunho"}`, com `links` crus; `/api/notes/ideia.md/backlinks`
  vazio; `/api/search?q=obsidian` encontra a nota; `/api/graph?max_nodes=2000`
  e `/api/graph/local?path=ideia.md&depth=2` devolvem um nó isolado
  (`degree: 0`, sem arestas, `truncated: false`); `POST /api/index/rebuild`
  devolve `{"status":"ok"}`.
- **Erros:** nota inexistente -> 404 `nota não encontrada`; `depth=9` no grafo
  local -> 422; caminho `../fora.md` (com `--path-as-is`) -> 400; backend
  desligado -> 502 do proxy, tratado no cliente como backend indisponível com
  mensagem clara e botão de tentar novamente.
- **Screenshots headless (Firefox 1440×900 e 820×1100):** tela de nota em
  tema claro (preferência do sistema) com sidebar (filtro, lista, Reindexar),
  título, chip de tags, wikilinks não resolvidos estilizados (tracejado, sem
  navegação) e abas do painel direito; rota `#/graph` renderiza o canvas com o
  nó colorido e o rótulo "Ideia do app" (após corrigir o modo do canvas); no
  tamanho mobile aparece o botão do drawer no topo e o conteúdo ocupa a
  largura toda, com o painel direito como seção abaixo da nota. Console do
  navegador sem erros (exceto avisos internos de timeStamp do React devtools).
- **Interações:** busca com debounce/teclado, filtros do grafo, troca de
  abas/profundidade, clique em nó e estados de erro são cobertos pelos testes
  unitários/componentes (52 testes, `vitest run`), pois a vault de exemplo não
  tem notas suficientes para um grafo com arestas nem para links resolvidos
  ao vivo.
- **Bug de concorrência do backend:** durante o carregamento da nota em
  paralelo, o backend retornou 500 intermitente com
  `sqlite3.ProgrammingError` (conexão SQLite entre threads). Registrado como
  item 7 de `BACKEND_GAPS.md`; o cliente agora serializa requisições por aba
  (fila) e mapeia 5xx genérico para mensagem amigável. Após a mudança, o
  carregamento da nota/grafo validado não gerou novos 500 nos logs do backend.
- **Limitação da vault:** só existe `vault/ideia.md`, cujos wikilinks apontam
  para alvos inexistentes; portanto o grafo ao vivo tem um único nó, o grafo
  local mostra "nota sem links" e backlinks ficam vazios. Casos com múltiplas
  notas são validados por testes com mocks.
