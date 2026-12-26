# VaultBase — frontend

Front web do VaultBase: lista de notas, busca global (Ctrl/Cmd+K), leitura e
**edição completa** de Markdown (título, corpo, tags e propriedades),
criação de notas, Databases (Tabela/Kanban/Calendário), wikilinks, backlinks e
grafos global e local. Conversa com o backend FastAPI existente por HTTP em
`/api`, sem CORS e sem tocar diretamente nos arquivos da vault.

## Requisitos

- Node.js 20.19+ (ou 22.12+/mais recente, compatível com Vite 8) e npm.
- Backend do VaultBase rodando em `http://127.0.0.1:8000` para uso ao vivo e
  para regenerar o schema. Suba-o na **raiz do repositório**:

```bash
docker compose up -d --build
curl http://127.0.0.1:8000/health
```

## Instalação e comandos

Em `frontend/`:

```bash
npm install        # instala as versões exatas do package-lock.json
npm run dev        # Vite em http://localhost:5173 com proxy /api -> 127.0.0.1:8000
npm run build      # typecheck (tsc --noEmit) + build de produção em dist/
npm run preview    # serve o dist/ localmente (sem proxy; ver "Produção")
npm run lint       # ESLint com --max-warnings=0
npm run test       # Vitest (testes unitários/componentes com mocks)
npm run test:watch # Vitest em modo watch
npm run format     # Prettier --write
npm run format:check
npm run gen:api    # regenera src/api/schema.d.ts a partir do backend rodando
```

`npm run gen:api` usa `http://127.0.0.1:8000/openapi.json`; o arquivo gerado
`src/api/schema.d.ts` é commitado e não deve ser editado à mão. Os testes não
dependem do backend estar rodando (usam `fetch` mockado e nunca leem `vault/`
nem `data/`).

## Como rodar com o backend

1. Na raiz do repositório: `docker compose up -d --build` (API em `:8000`).
2. Em `frontend/`: `npm install` e `npm run dev`.
3. Abra `http://localhost:5173/`.

O proxy do Vite remove o prefixo `/api`: uma chamada do front a
`/api/notes/ideia.md` chega ao backend como `/notes/ideia.md`. O prefixo pode
ser trocado por `VITE_API_BASE` (padrão `/api`; a barra final é removida). O
cliente nunca chama a API sem passar por `src/api/client.ts`.

### Produção

`npm run build` gera `dist/` estático. Sirva o conteúdo e configure um proxy
reverso para encaminhar `/api/*` ao backend (equivalente ao proxy do Vite, sem
o prefixo). `npm run preview` serve apenas os arquivos estáticos e não tem esse
proxy.

## Rotas e funcionalidades

O app usa rotas por hash (recarregam e suportam voltar/avançar sem reescrita
no servidor):

- `#/` — início, com notas recentes, criação de nota e atalho para o grafo.
- `#/note/<caminho codificado>` — nota aberta; ex.: `#/note/ideia.md`.
  Caminhos com `/` são codificados por segmento (preservando as barras).
- `#/database/<caminho codificado>` — database `.vbase`.
- `#/graph` (e `#/graph?from=<caminho>`) — grafo global.

Na interface:

- **Sidebar:** marca VaultBase, navegação (Início/Grafo), botão **Nova nota**,
  filtro por tag (`GET /tags` + `GET /notes?tag=`), lista de notas e botão
  **Reindexar** (`POST /index/rebuild`, com feedback e invalidação das
  queries). Em telas <= 900 px vira drawer (fecha com Escape, botão ou
  backdrop).
- **Busca:** `Ctrl+K`/`Cmd+K` abre a paleta (Radix Dialog); debounce de ~250 ms,
  navegação por ↑/↓/Enter, snippet exibido como texto puro, estados de
  carregando/vazio/erro com retry.
- **Nota (leitura por blocos):** cabeçalho com ações visíveis **Editar nota**
  e **Nova nota**, corpo Markdown com `react-markdown` + `remark-gfm` (sem
  HTML cru), chips de tags e propriedades separadas em blocos. Wikilinks
  `[[Alvo]]`, `[[Alvo|alias]]`, `[[Alvo#seção]]` ignorando code fences e
  crases inline; resolvidos navegam, não resolvidos não navegam.
- **Criação de nota:** `CreateNoteDialog` (aberto pela sidebar, topbar ou
  home) com título, pasta, tags, corpo e preview do caminho final; envia
  `POST /notes`, mostra erros e abre a nota criada.
- **Edição de nota:** `NoteEditor` edita título, corpo, tags e propriedades
  (`set`/`unset`), com toolbar de Markdown, `Ctrl/Cmd+S`, indicador de
  alterações não salvas, `Salvar alterações`/`Cancelar`, confirmação de
  descarte e conflito `412` com opção de recarregar do disco. O `PUT
  /notes/{path}` envia `If-Match` com a versão capturada ao entrar em edição.
- **Painel direito (só na rota de nota):** abas **Backlinks** (links
  clicáveis) e **Grafo local** (profundidade 1–3, `/graph/local`, reutiliza o
  canvas do grafo). Abaixo de 900 px vira uma seção após a nota.
- **Grafo global:** `react-force-graph-2d` com zoom/pan, clique em nó resolvido
  abre a nota, destaque de nó + vizinhos no hover e esmaecimento do restante,
  cor por primeira tag ou pasta, tamanho por `degree`, filtros de tag/pasta
  (prefixo com debounce)/órfãos/não resolvidos, `max_nodes=2000` com aviso
  visível quando `truncated=true`, destaque da nota aberta (via `?from=` ou
  última nota da sessão) e `cooldownTicks` para congelar a simulação.
- **Tema:** escuro por padrão; claro seguindo `prefers-color-scheme` até uma
  escolha manual (persistida em `localStorage`). Um script inline aplica o
  tema antes do primeiro paint para evitar flash.
- **Erros:** backend fora do ar (inclui 502/503/504 do proxy) com mensagem
  clara e botão **Tentar novamente**; 404 de nota; 400/422 de caminho/parâmetro
  inválido; 5xx com mensagem amigável; Error Boundary global.

## Arquitetura (visão geral)

```text
src/
├── api/          # cliente fetch, paths, errors, queryKeys, tipos e schema gerado
├── app/          # providers, roteador hash, tema, ErrorBoundary, AppShell
├── components/   # layout (Sidebar, Topbar, RightPanel), BrandLogo e ícones SVG locais
├── features/
│   ├── notes/    # NoteView, NoteEditor, CreateNoteDialog, Markdown, wikilinks, props
│   ├── search/   # CommandPalette e useSearchNotes
│   ├── backlinks/# painel de backlinks
│   ├── graph/    # GraphPage, GraphCanvas, LocalGraphPanel
│   └── index/    # integração do rebuild
├── hooks/        # useDebouncedValue
├── lib/          # wikilinks e transformações puras do grafo
└── styles/       # tokens CSS, Markdown, layout responsivo
```

- **Dependência:** `features/components -> hooks/lib -> api`; somente
  `src/api/` conhece `fetch`, `VITE_API_BASE` e os endpoints.
- **Servidor:** TanStack Query; erros sem retry automático para exibir rápido.
- **Grafo:** transformações puras em `src/lib/graph-data.ts`; o canvas é
  carregado sob demanda (`lazy`) e compartilhado entre grafo global e local.
- **Segurança:** sem `rehype-raw`, `dangerouslySetInnerHTML` ou `innerHTML`;
  HTML cru no Markdown não é interpretado. Links externos recebem
  `rel="noopener noreferrer"`; snippet é texto. Sem CDN, telemetria ou analytics
  (fonte Inter empacotada localmente via `@fontsource-variable/inter`).
- **Mitigação temporária:** o cliente serializa requisições por aba para
  contornar um bug de concorrência SQLite do backend atual; veja
  `docs/BACKEND_GAPS.md` (item 7) e `docs/DECISIONS.md` (item 5).

## Documentação

- `docs/PLAN.md` — plano por passos, commits e validação ao vivo realizada.
- `docs/DECISIONS.md` — decisões, alternativas, trade-offs e o que reavaliar.
- `docs/BACKEND_GAPS.md` — lacunas/bugs do backend encontrados e sugestões
  (incluindo a duplicação da regra de wikilinks e o erro de threads do
  SQLite).

## Limitações conhecidas

- O repositório só traz a vault de exemplo (`vault/ideia.md`, com wikilinks
  apenas para alvos inexistentes): casos com múltiplas notas/arestas são
  cobertos por testes com mocks, não por uma vault grande ao vivo.
- O backend atual não devolve caminhos resolvidos de wikilinks no corpo
  (regra duplicada no cliente), não tem endpoint de pastas, não devolve tags em
  `GET /notes`, não dá contadores no rebuild e não inclui não resolvidos no
  grafo local. Criação e edição completa de notas já estão disponíveis em
  `POST /notes` e `PUT /notes/{path}`; ainda não há endpoint de exclusão.
  Detalhes em `docs/BACKEND_GAPS.md`.
- O grafo local mostra mensagem de nota isolada quando há somente ela (comum
  na vault de exemplo, já que os alvos não existem).
