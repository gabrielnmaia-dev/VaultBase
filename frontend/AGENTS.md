# AGENTS.md — VaultBase (frontend)

Instruções para agentes de código (Claude Code, opencode, etc.) neste diretório.
Leia este arquivo inteiro antes de qualquer alteração. Quando precisar do
contrato ou das regras do projeto como um todo, consulte também o `AGENTs.md` da
raiz, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md` e o `openapi.json` servido pelo
backend em `http://127.0.0.1:8000/openapi.json`.

## 1. O que é o projeto

VaultBase é um app de anotações **local-first** cuja fonte da verdade são
arquivos `.md` em uma vault local. O backend (FastAPI + SQLite) indexa a vault e
expõe uma API HTTP em `127.0.0.1:8000`.

Este diretório contém o front de notas (lista, busca, Markdown, backlinks,
grafos e **Databases** com propriedades tipadas em views Tabela, Kanban e
Calendário) e a casca desktop Tauri 2 em `src-tauri/`. No navegador, o front
conversa com o backend pelo proxy `/api` do Vite. No desktop, o Rust inicia o
backend como sidecar local e a webview usa o plugin HTTP com um token por
abertura; não há CORS nem acesso direto a arquivos da vault.

O dono do projeto é dev backend e vai **estudar e revisar tudo** o que for
gerado. Então:

- prefira código simples, explícito e legível a abstrações "espertas";
- comente o **porquê** das decisões não óbvias (em português);
- registre decisões de arquitetura em `docs/DECISIONS.md`.

## 2. Princípios inegociáveis

1. **Escrita explícita e segura (escopo do redesign de UI aprovado).** A
   edição permitida inclui corpo/título/tags da nota (`PUT /notes/{path}`),
   propriedades de notas incluindo ícone (`PATCH /notes/{path}/properties`),
   criação de notas (`POST /notes`), criação de linhas de database
   (`POST /databases/{path}/rows`) e criação/edição de definições `.vbase`
   (`POST /databases`, `PUT /databases/{path}`). Todas as atualizações usam
   `If-Match` com `version` (tratando `412` com reversão otimista e aviso claro
   ao usuário). O front nunca acessa arquivos da vault diretamente e nunca
   apaga/move notas sem endpoints próprios aprovados no backend.
2. **Mudanças no backend no escopo aprovado.** O redesign de UI não altera o
   backend Python; lacunas do contrato (mover/renomear/lixeira, status/limpeza
   do índice, contagens, caminho da vault) vão para `docs/BACKEND_GAPS.md` e
   recebem fallback no cliente quando possível. Sempre regenerar
   `src/api/schema.d.ts` com `npm run gen:api` quando o contrato OpenAPI mudar.
3. **Conteúdo de nota não é confiável.** Nunca renderize HTML cru vindo do
   Markdown: proibido `rehype-raw`, `dangerouslySetInnerHTML` ou equivalente. O
   snippet da busca é texto puro e deve ser exibido como texto. Valores de
   propriedades (inclusive URLs) são sanitizados (rejeitar `javascript:` etc.).
4. **Local-first e privado.** Sem telemetria, analytics, CDN de fontes/scripts
   ou envio de dados para fora. Fontes locais ou fallback do sistema. O backend
   continua em `127.0.0.1`.
5. **Contrato real da API.** Os tipos vêm de `src/api/schema.d.ts`, gerado de
   `openapi.json` (`npm run gen:api`). Não invente campos/endpoints; confirme no
   schema gerado.
6. **Simplicidade acima de esperteza.** Estado de servidor fica no TanStack
   Query; lógica pura (wikilinks, transformação do grafo, coerção/formatação de
   células, filtros, paths, migração de configurações) fica em módulos testáveis
   sem React.
7. **Identidade própria na UI.** Copiar do Obsidian apenas a organização de
   chrome mínimo; a linguagem de página vem do Notion (título/ícone,
   propriedades, menu `/`, databases e peek). Não copiar ícones, textos, marcas
   nem paleta exata do app de referência; usar `lucide-react`, rótulos em
   português e os tokens definidos em `docs/UI_PLANO.md`. Sem banners/avisos
   permanentes na tela; configurações ficam em seção própria e nunca dentro da
   vault.

## 3. Stack

- Vite + React + TypeScript em modo **strict** + Tailwind CSS.
- Gerenciador: npm, com `.npmrc` contendo `save-exact=true`; commitar o
  `package-lock.json`.
- Dados: TanStack Query. Tipos: `openapi-typescript` (`npm run gen:api`).
  Cliente HTTP: módulo pequeno em `src/api/` usando `fetch` no navegador e o
  plugin HTTP do Tauri na webview. Token somente em memória no desktop.
- Desktop: Tauri 2 + plugins mínimos `shell`, `dialog`, `http` e `store` (Rust e
  JS em versões compatíveis). Sem CORS, sem recursos remotos e com CSP restrita.
- Markdown: `react-markdown` + `remark-gfm`. Sem HTML cru.
- Grafo: `react-force-graph-2d`.
- Databases (Fase 3): `@tanstack/react-table`, `@tanstack/react-virtual` e
  `@dnd-kit/core` (calendário mensal em grade simples, sem lib pesada).
- Componentes de UI: Radix (já instalado para diálogos/abas) e primitivas
  próprias em `src/components/ui/`; `lucide-react` para ícones (16 px, traço
  fino). Editor: CodeMirror 6 (`@codemirror/state`, `@codemirror/view`,
  `@codemirror/lang-markdown`, `@codemirror/language`, `@codemirror/commands`)
  apenas para o menu `/` e live preview — justificar em `docs/DECISIONS.md`.
- Testes: Vitest + React Testing Library. Lint/format: ESLint + Prettier.
- Capturas de UI: Playwright apenas como devDependency (scripts em
  `scripts/`), sem runtime no app; telas salvas em `../docs/ui/capturas/`.
- Versões exatas; **evitar pacotes publicados nos últimos 14 dias**.

## 4. Comandos

Na raiz do repositório (backend):

```bash
docker compose up --build   # API em http://127.0.0.1:8000 (openapi em /openapi.json)
```

Em `frontend/`:

```bash
npm install        # instala com versões exatas do lockfile
npm run dev        # Vite em http://localhost:5173 com proxy /api -> 127.0.0.1:8000
npm run build      # typecheck + build de produção
npm run lint       # ESLint
npm run test       # Vitest
npm run gen:api    # regenera src/api/schema.d.ts a partir do backend rodando
npm run tauri dev  # janela desktop; com VAULTBASE_DEV_API usa o Docker, sem sidecar
npm run tauri build # gera o app/pacotes nativos após construir o sidecar
```

Para desenvolver o desktop contra o Docker, use
`VAULTBASE_DEV_API=http://127.0.0.1:8000 npm run tauri dev`. Sem essa variável,
o app usa o sidecar; construa-o antes com `../scripts/build_sidecar.sh`.

- O front chama sempre `${VITE_API_BASE}/...` (padrão `/api`). O proxy do Vite
  remove o prefixo `/api` antes de encaminhar para `http://127.0.0.1:8000`.
- O backend precisa estar rodando para `npm run gen:api` e para a validação ao
  vivo. Testes unitários não dependem do backend.

## 5. Estrutura alvo

```text
frontend/
├── AGENTS.md
├── README.md
├── .npmrc                  # save-exact=true
├── package.json / package-lock.json
├── vite.config.ts          # proxy /api e plugins
├── tsconfig*.json          # strict
├── eslint.config.js / .prettierrc
├── index.html
├── src-tauri/            # Rust, tauri.conf.json, capabilities, icons e binaries/
├── docs/
│   ├── PLAN.md             # ordem dos passos
│   ├── UI_PLANO.md         # plano do redesign de UI
│   ├── UI_REDESIGN.md      # entrega final do redesign
│   ├── DECISIONS.md        # decisões e trade-offs
│   └── BACKEND_GAPS.md     # lacunas do contrato da API
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── api/                # cliente fetch, paths, schema.d.ts gerado
    ├── app/                # providers, rotas, layout, tema, error boundary
    ├── components/         # UI base reutilizável e layout
    │   └── ui/             # Tabs, Tree, Panel, Menu, Dialog, Toast, EmptyState
    ├── settings/           # schema versionado, migração e persistência local
    ├── tabs/               # abas, histórico e layout persistido
    ├── features/
    │   ├── notes/          # página, editor CodeMirror, ícone, propriedades
    │   ├── search/         # paleta de comandos e busca de notas
    │   ├── backlinks/
    │   ├── graph/          # grafo global com painel flutuante e local
    │   ├── databases/      # views, tabela Notion e peek lateral
    │   ├── settings/       # seções de configurações
    │   └── index/          # reindexar (agora em Configurações > Vault)
    ├── hooks/
    ├── lib/                # wikilinks, grafo, utils, emojis, markdown
    └── styles/             # tokens CSS e estilos globais
```

Regra de dependência: `features/components -> hooks/lib -> api`. Somente
`src/api/` conhece `fetch`, `VITE_API_BASE` e os endpoints. Componentes
apresentacionais não fazem requisição nem montam URLs. `schema.d.ts` é gerado —
não editar à mão.

## 6. Convenções de código

- Identificadores em **inglês**; comentários, docstrings e documentação em
  **português**.
- TypeScript estrito; evitar `any`; tipos públicos explícitos.
- React: componentes funcionais e hooks. Estado de servidor sempre via TanStack
  Query; não copiar dados do servidor para `useState`/`useEffect` sem motivo.
- Caminhos de nota são relativos à vault e usam `/`. Na URL da API, codifique
  **cada segmento** com `encodeURIComponent` e preserve as barras:
  `/notes/sub/nota.md` -> `/notes/sub/nota.md`, nunca `/notes/sub%2Fnota.md`.
- Navegação: abas de nota/grafo/database/configurações com histórico próprio,
  fechar/reabrir, reordenar e abrir em nova aba (clique do meio/Ctrl+clique).
  Rotas por hash (`#/note/<path>`, `#/database/<path>`, `#/graph`,
  `#/settings`) refletem a aba ativa.
- Persistência local: configurações por dispositivo (store do Tauri em desktop,
  `localStorage` no navegador) com `schemaVersion` e migrações explícitas;
  estado por vault (favoritos, recentes, padrões, grafo) chaveado por hash do
  caminho da vault. Nada é gravado dentro da vault.
- Markdown: apenas `react-markdown` + `remark-gfm` para prévia/peek; editor usa
  CodeMirror 6 com Markdown padrão puro (callout `> [!note]`, checklist,
  tabelas GFM). Wikilinks respeitam code fences e crases inline.
- Acessibilidade: contraste AA, foco visível, navegação por teclado em abas,
  árvore, menus, diálogos, painel de grafo e paleta de comandos; animações
  curtas (<=150 ms) e respeito a `prefers-reduced-motion`.
- Erros da API: usar um `ApiError` com status e detalhe. Tratar explicitamente
  backend fora do ar (mensagem clara + tentar de novo), 404 de nota e 4xx de
  caminho inválido.
- Estilo: tokens de cor em variáveis CSS; Tailwind para layout/utilitários.
  Tema escuro padrão, claro via `prefers-color-scheme` e alternador manual
  persistido. Foco visível e navegação por teclado em todos os controles.
- Markdown: apenas `react-markdown` + `remark-gfm`; wikilinks devem respeitar
  code fences e crases inline.
- Transformações do grafo (cor, tamanho, destaque de vizinhos) ficam em
  `src/lib/` como funções puras e testadas.

## 7. Segurança

- **Nunca** habilitar HTML cru no Markdown (`rehype-raw`,
  `dangerouslySetInnerHTML`, `innerHTML`). O renderer padrão do `react-markdown`
  deve escapar HTML; links externos recebem `rel="noopener noreferrer"` e não
  podem usar esquema `javascript:`.
- Snippets de busca são texto puro — renderizar como texto.
- Codificar caminhos por segmento antes de chamar a API; não interpolar
  entrada do usuário em URLs sem codificação.
- Sem segredos no repositório, sem analytics, sem CDN. O proxy aponta apenas
  para `http://127.0.0.1:8000`.
- O token do sidecar nasce no Rust, fica em memória no front e nunca vai para
  logs/store. O HTTP do Tauri só acessa `http://127.0.0.1:*/*`; shell executa
  apenas o sidecar declarado; CSP de release não permite recursos remotos.
- Testes nunca tocam a vault real (`vault/`) nem `data/`; usar mocks de `fetch`
  e `tmp_path`/fixtures locais quando necessário.

## 8. Testes

- Vitest + React Testing Library + `@testing-library/user-event`.
- Cobertura mínima obrigatória:
  1. parser/renderizador de wikilinks (alias, seção, code fence, crases inline,
     link não resolvido);
  2. codificação de caminhos com `/` no cliente da API;
  3. transformação de dados do grafo (cor por tag, tamanho por `degree`,
     destaque do nó e vizinhos);
  4. hook de busca com debounce (~250 ms) e estados de carregando, vazio, erro;
  5. renderização de nota confirmando que HTML cru dentro do Markdown **não** é
     interpretado.
- Todo bug corrigido ganha teste de regressão. Preferir consultas por papel
  (`getByRole`) e texto, evitando testes frágeis de implementação.
- Cobrir no redesign: abas (abrir/fechar/reordenar, clique do meio/Ctrl+clique),
  histórico voltar/avançar, persistência e migração de configurações, paleta de
  comandos e atalhos, estado do painel direito (fechado por padrão e lembrado),
  árvore/favoritos/recentes, página (título/ícone/propriedades/menu `/`),
  painel do grafo, peek de database e estado vazio da tela inicial.
- `npm run lint`, `npm run test` e `npm run build` verdes a cada passo.
- Documentar entrega e capturas em `docs/UI_REDESIGN.md`.

## 9. Como trabalhar

1. Antes de codar, leia `AGENTS.md` da raiz, este arquivo, `docs/ARCHITECTURE.md`,
   `docs/DECISIONS.md` do backend e o `openapi.json` real.
2. Siga `docs/PLAN.md`: passos pequenos, um tema por passo, **um commit por
   passo** com Conventional Commits em português.
3. A cada passo rode lint, testes e build.
4. Lacunas do backend vão para `docs/BACKEND_GAPS.md`. Só altere o backend nos
   pontos de desktop aprovados no `AGENTs.md` raiz e em
   `../docs/DESKTOP_PLAN.md`; demais casos seguem com fallback no front. Se
   precisar duplicar uma regra (ex.: resolução de links), documente a dívida
   técnica em `docs/DECISIONS.md`.
5. Decisões novas (dependências, fallback de wikilinks, tema, roteamento,
   truncamento do grafo etc.) entram em `docs/DECISIONS.md` com contexto,
   alternativas, escolha, trade-offs e o que reavaliar.
6. Valide ao vivo com o backend rodando e a vault de exemplo; anote o que foi
   observado. Se algo estiver ambíguo, escolha a opção mais simples, registre a
   dúvida e siga (salvo quando o usuário pedir aprovação antes).

## 10. Definição de pronto

- [ ] Funcionalidades 1 a 9 do escopo entregues (layout 3 áreas, busca com
      Ctrl/Cmd+K, nota, wikilinks, backlinks, grafo global, grafo local,
      roteamento por hash e tratamento de erros).
- [ ] `npm run lint`, `npm run test` e `npm run build` passam.
- [ ] README do frontend documenta instalação, comandos e como rodar com o
      backend.
- [ ] `docs/DECISIONS.md`, `docs/BACKEND_GAPS.md` e `docs/PLAN.md` atualizados.
- [ ] Nenhum HTML cru interpretado; teste cobrindo o caso.
- [ ] Layout responsivo até ~900 px, tema claro/escuro e navegação por teclado.
- [ ] Mudanças fora de `frontend/` limitadas ao escopo desktop aprovado no
      `AGENTs.md` raiz e em `../docs/DESKTOP_PLAN.md`.
- [ ] Validação ao vivo registrada; qualquer limitação de ambiente (sem janela,
      sem ferramentas de pacote) é declarada, sem afirmar teste de UI não feito.

## 11. Escopo atual: redesign de UI (ver `docs/UI_PLANO.md`)

O redesign autoriza: tokens/paleta escura e clara com acento configurável;
sidebar em árvore com favoritos/recentes; abas com histórico; barra de navegação
e menu `⋯`; painel direito recolhível (fechado por padrão); barra de status;
tela inicial vazia; página Notion (título/ícone/propriedades/menu `/` e live
preview em P2); editor CodeMirror; grafo com painel flutuante persistido;
databases com aparência Notion e peek lateral; seção de Configurações com
persistência local versionada; paleta de comandos/atalhos; capturas Playwright.
Continua fora de escopo: alterar o backend Python, mover/renomear/apagar notas
sem endpoints próprios, fórmulas/rollups, views galeria/timeline, sincronização,
embeddings/RAG, agentes/MCP, auto-update, assinatura/notarização, macOS,
Flatpak, Snap, bandeja, mobile nativo e i18n.

**Empacotamento e releases (AppImage/deb no Linux, NSIS .exe no Windows, pacote
AUR vaultbase-bin construído a partir do .deb, versionamento único e GitHub
Release com checksums) continuam no escopo.** Publicação automática no AUR
continua fora (feita manualmente pelo mantenedor) e Windows não tem assinatura,
auto-update nem suporte a macOS.
