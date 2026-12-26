# Decisões do frontend

Registro das decisões de arquitetura e trade-offs do front inicial do VaultBase.
Cada seção traz contexto, alternativas, escolha, trade-offs e o que reavaliar.
Lacunas do backend estão em `docs/BACKEND_GAPS.md`.

## 1. Versões exatas e regra dos 14 dias

- **Contexto:** o projeto pede versões fixas, npm com `.npmrc`
  (`save-exact=true`) e `package-lock.json` commitado, evitando pacotes
  publicados nos últimos 14 dias (data de corte usada: 2026-12-03).
- **Alternativas:** usar ranges (`^`) e deixar o lockfile resolver; ou fixar
  versões exatas e conferir a data de publicação de cada pacote.
- **Escolha:** versões exatas no `package.json` e no lockfile. Principais:
  Vite 8.4.1, React 19.3.1, TypeScript 5.9.3, Tailwind CSS 4.3.5, TanStack
  Query 5.108.4, `react-markdown` 10.1.0, `remark-gfm` 4.0.1,
  `react-force-graph-2d` 1.29.3, `openapi-typescript` 7.13.0, Vitest 5.1.2,
  jsdom 31.0.1, RTL 16.3.3, ESLint 10.16.0 e Prettier 3.10.1.
- **Trade-off:** atualizações exigem mudança explícita e nova checagem de data;
  em troca o build é reproduzível e não entra pacote recém-publicado.
- **Reavaliar:** a cada atualização de dependência, conferindo publicação e
  notas de versão; manter a regra dos 14 dias também nas próximas fases.

## 2. Dependências de UI e utilitários

- **Contexto:** shadcn/Radix é permitido para paleta de comandos, abas e
  scroll; qualquer outra dependência precisa de justificativa.
- **Alternativas:** adicionar biblioteca de ícones, de rotas, de datas ou de
  componentes; ou usar o mínimo possível e escrever os ícones/rotas à mão.
- **Escolha:** `@radix-ui/react-dialog` 1.3.1 (paleta de comandos com foco
  modal e Escape) e `@radix-ui/react-tabs` 1.2.1 (abas do painel direito).
  `@radix-ui/react-scroll-area` 1.4.0 chegou a ser avaliado e foi removido por
  não ser usado (scroll nativo com CSS fino atende). `@fontsource-variable/inter`
  5.3.0 é a única dependência de fonte, para cumprir a regra de fonte local sem
  CDN. Ícones são SVGs próprios em `src/components/icons.tsx`; roteamento é
  implementação própria em `src/app/router.ts`.
- **Trade-off:** menos peso e nenhuma superfície extra de API; ícones e router
  precisam ser mantidos manualmente (pequenos, com testes).
- **Reavaliar:** se a paleta/abas ganharem muitos componentes ou se o router
  precisar de navegação aninhada/transições; aí sim considerar uma biblioteca
  dedicada, justificando no PR.

## 3. Proxy `/api`, sem CORS e `VITE_API_BASE`

- **Contexto:** o backend roda em `http://127.0.0.1:8000`; o front só deve
  falar com `/api/...`, sem CORS e sem acesso a arquivos da vault.
- **Alternativas:** chamar `http://127.0.0.1:8000` direto (exigiria CORS no
  backend, proibido); configurar proxy no Vite; usar um servidor reverso em
  produção.
- **Escolha:** o Vite encaminha `/api` para `http://127.0.0.1:8000` removendo o
  prefixo. `getApiBase()` lê `VITE_API_BASE` (padrão `/api`, removendo barra
  final). Todas as chamadas passam por `src/api/client.ts`.
- **Trade-off:** em `npm run dev` o proxy funciona sem backend mudado; em
  produção (`dist/`) é necessário servir o estático e prover um proxy reverso
  para `/api` (documentado no README). Não há ganho de desempenho relevante em
  dev por ser local.
- **Reavaliar:** quando a casca Tauri ou um servidor de produção definirem a
  origem da API; a variável `VITE_API_BASE` já cobre outro prefixo/URL mesma
  origem.

## 4. Cliente HTTP, erros e indisponibilidade

- **Contexto:** os estados de erro precisam ser claros e testáveis: backend
  fora do ar, nota inexistente (404), caminho/parâmetro inválido (400/422) e
  erro interno (5xx). O cliente não pode depender de CORS nem de biblioteca
  HTTP pesada.
- **Alternativas:** usar `axios`/cliente gerado; ou um `fetch` fino com
  `ApiError`.
- **Escolha:** `fetch` em `src/api/client.ts` com `ApiError(status | null,
detail)`. Falha de rede e respostas 502/503/504 do proxy viram
  `ApiError(null, BACKEND_OFFLINE_MESSAGE)`; 404 vira "Nota não encontrada.";
  400/422 viram "Caminho ou parâmetro inválido: ..."; 500+ viram mensagem
  clara em português (escondendo o genérico "Internal Server Error"). Os
  componentes usam `getApiErrorMessage` para exibir e oferecer "Tentar
  novamente".
- **Trade-off:** sem cancelamento automático/interceptors prontos; a fila de
  requisições (item 5) é uma solução simples, mas global por aba.
- **Reavaliar:** se surgirem autenticação, upload ou muitos endpoints; ainda
  assim manter o cliente centralizando `fetch`/`VITE_API_BASE`.

## 5. Serialização de requisições e mitigação do bug de SQLite

- **Contexto:** o backend atual compartilha conexões SQLite entre threads do
  pool e responde 500 intermitente quando o navegador faz consultas paralelas
  (detalhes no item 7 de `docs/BACKEND_GAPS.md`). O backend está fora do
  escopo de alteração.
- **Alternativas:** deixar o navegador paralelizar e só mostrar erro + retry;
  serializar requisições no cliente; limitar consultas da tela (prejudicaria
  UX e cache).
- **Escolha:** fila simples em `src/api/client.ts` (`enqueueRequest`): no máximo
  uma requisição em voo por aba; a fila continua mesmo se uma falhar. Os testes
  cobrem que a segunda requisição só sai depois que a primeira termina e que a
  fila não trava após erro.
- **Trade‑offs:** a navegação fica um pouco mais lenta quando há várias
  consultas independentes, e a fila é por aba — múltiplas abas/outros clientes
  ainda podem reproduzir o 500. É uma mitigação, não a correção.
- **Reavaliar:** remover a fila assim que o backend corrigir a fronteira de
  threads e validar com o teste de concorrência; até lá manter a documentação
  do gap.

## 6. Tipagem pela OpenAPI

- **Contexto:** o contrato real é o `openapi.json` do backend; não se deve
  inventar campos/endpoints.
- **Alternativas:** escrever tipos à mão; gerar com `openapi-typescript`.
- **Escolha:** `npm run gen:api` gera `src/api/schema.d.ts` (ignorado por
  ESLint/Prettier; não editar à mão). `src/api/types.ts` reexporta os tipos
  necessários e o cliente converte os parâmetros camelCase da UI para os nomes
  snake_case da API (`max_nodes`, `include_unresolved`, `include_orphans`).
- **Trade-off:** `schema.d.ts` precisa ser regenerado quando o backend mudar;
  os testes rodam sem backend (mocks de fetch) e o build usa o arquivo
  commitado.
- **Reavaliar:** se o contrato ficar instável, gerar no CI a partir do
  `openapi.json` versionado/servido; hoje o arquivo gerado é commitado.

## 7. Codificação e roteamento de caminhos

- **Contexto:** caminhos de nota são relativos à vault, usam `/` e podem ter
  acentos/espaços. O backend espera segmentos percent-encoded preservando as
  barras (`/notes/sub/nota.md`, nunca `%2F`).
- **Alternativas:** usar `encodeURIComponent` no path inteiro (errado para
  `/`); usar router de terceiros com path params próprios; usar query string.
- **Escolha:** `src/api/paths.ts` codifica cada segmento com
  `encodeURIComponent` e decodifica na volta. O app usa hash router próprio:
  `#/note/<path codificado>` e `#/graph` (com `?from=` opcional). O hash
  preserva reload/voltar/avançar sem depender de reescrita no servidor.
  `decodeNotePathParam` faz o inverso ao interpretar a rota.
- **Trade-off:** não há rotas aninhadas/transições prontas; a URL tem `#`, mas
  funciona em qualquer hospedagem estática.
- **Reavaliar:** se houver links profundos sem hash/SSR ou mais telas; o
  contrato de codificação por segmento deve ser mantido de qualquer forma.

## 8. Tema escuro padrão, claro do sistema e persistência

- **Contexto:** o padrão é escuro; o claro segue `prefers-color-scheme` até o
  usuário escolher manualmente, e a escolha deve persistir sem flash visual.
  `localStorage` pode lançar em modo privado/alguns ambientes.
- **Alternativas:** só classe CSS no React (gera flash no primeiro paint); só
  media query (não permite alternador); cookies/IndexedDB (mais complexos).
- **Escolha:** tokens em variáveis CSS (`:root`/`[data-theme='light']`) e
  Tailwind `@theme inline`. Um script inline em `index.html` aplica o tema
  salvo ou do sistema antes do React pintar. `ThemeProvider` lê/escreve
  `vaultbase:theme` com `try/catch`; sem escolha manual, acompanha mudanças de
  `prefers-color-scheme`. `useTheme` fica separado do provider para atender ao
  `react-refresh`. O canvas do grafo escolhe cores conforme o tema.
- **Trade-off:** o script inline duplica um pouco a lógica de leitura; é
  pequeno e proposital para evitar flash. A preferência é por origem/navegador.
- **Reavaliar:** se o tema precisar acompanhar o SO mesmo após escolha manual
  (hoje a escolha manual fixa), ou se houver múltiplas origens/iframes.

## 9. Markdown seguro e snippets

- **Contexto:** o conteúdo das notas não é confiável. HTML cru não pode ser
  interpretado; snippets da busca são texto puro.
- **Alternativas:** `rehype-raw` + sanitização (mais superfície de risco);
  renderizar Markdown à mão; usar `react-markdown` sem HTML cru.
- **Escolha:** `react-markdown` + `remark-gfm`, sem `rehype-raw` e sem
  `dangerouslySetInnerHTML`/`innerHTML`. HTML/script no Markdown é escapado ou
  descartado. Links externos `http(s)` recebem `target="_blank"` e
  `rel="noopener noreferrer"`; o `react-markdown` remove `href` com esquema
  `javascript:`. Snippets são renderizados como texto em `<span>`. Testes
  cobrem HTML cru, `<script>` e `javascript:`.
- **Trade-off:** HTML embutido em notas (comum em Obsidian) não renderiza; é
  uma escolha deliberada de segurança. Âncoras internas/checkboxes GFM são
  suportados pelo Markdown, não por HTML.
- **Reavaliar:** se notas reais precisarem de HTML, avaliar sanitizador
  dedicado com allowlist antes de habilitar `rehype-raw`; nunca habilitar sem
  revisão de segurança.

## 10. Wikilinks resolvidos no cliente (dívida técnica)

- **Contexto:** `GET /notes/{path}` devolve apenas `links: string[]` crus, sem
  o path resolvido de cada wikilink do corpo (gap 1). O backend já possui a
  regra determinística para backlinks/grafo.
- **Alternativas:** não transformar wikilinks em links; pedir resolução por
  endpoint inexistente; duplicar a regra no cliente usando `GET /notes`.
- **Escolha:** parser/plugin `remarkWikilinks` em `src/features/notes/`,
  apoiado em `src/lib/wikilinks.ts`. Ignora code fences e crases inline,
  suporta alias (`[[Alvo|alias]]`) e seção (`[[Alvo#seção]]`). A resolução
  replica a regra do backend: match case-insensitive pelo stem; se o alvo tem
  `/`, casa por sufixo do path; empates pelo path mais curto e depois ordem
  alfabética. `NoteView` busca `GET /notes` (cache do TanStack Query) para
  montar o índice. Não resolvidos viram `<span>` estilizado, sem navegação.
- **Trade-off / dívida:** se a regra do backend mudar, o cliente diverge; há
  uma requisição extra de notas por visualização de nota (mitigada pelo cache
  de queries). Também é possível que o alvo da seção/heading não exista na
  nota — hoje não há validação de seção.
- **Reavaliar:** quando o gap 1 for resolvido no backend (caminho resolvido no
  `NoteDetail` ou endpoint em lote), trocar a resolução local pela resposta da
  API e remover a duplicação; até então manter testes espelhando a regra.

## 11. Propriedades sem tipo (inferência de listas)

- **Contexto:** `NoteDetail.props` é `Record<string, string>`; o backend não
  diferencia listas de strings (gap 3).
- **Alternativas:** exibir tudo como texto; tentar adivinhar tipos (números,
  booleanos, datas); inferir apenas JSON de lista.
- **Escolha:** `src/features/notes/props.ts` tenta `JSON.parse` somente quando
  o valor parece JSON de lista (`[...]`); se o resultado for um array, mostra
  chips; caso contrário mostra texto puro. Demais tipos ficam como texto e há
  um `TODO` explícito no código ligado ao gap 3/contrato futuro.
- **Trade-off:** listas com JSON inválido ou arrays de objetos não ficam
  bonitos; não há interpretação de datas/números/booleanos.
- **Reavaliar:** assim que o backend definir props tipadas (gap 3).

## 12. Grafo global: transformações, paleta, hover e filtros

- **Contexto:** o grafo precisa ser legível, estável e barato; transformações
  devem ser testáveis sem canvas/React.
- **Alternativas:** calcular cores/tamanhos dentro do componente; usar
  biblioteca de layout/grafo diferente; deixar a cor por índice do backend.
- **Escolha:** funções puras em `src/lib/graph-data.ts`: cor estável por chave
  (primeira tag ou pasta de primeiro nível) com hash para uma paleta fixa de 8
  cores legível nos dois temas (resolvidos); não resolvidos usam cinza e anel
  tracejado; raio `min(20, 4 + degree * 1.1)`; `buildForceGraphData` copia nós
  e arestas para o force-graph mutar sem tocar no cache do Query. Hover
  destaca nó + vizinhos (`getNeighborIds`) e esmaece o resto; `highlightId`
  marca a nota aberta (rota `?from=` ou última nota em
  `sessionStorage`). Filtros: tag, pasta (campo de texto com debounce 250 ms,
  pois não há endpoint de pastas — gap 4), mostrar órfãos (padrão sim), mostrar
  não resolvidos; `max_nodes=2000` e aviso visível quando `truncated=true`.
  `cooldownTicks={120}` e `cooldownTime={5000}` congelam a simulação.
- **Detalhe de implementação:** `nodeCanvasObjectMode` do force-graph passa por
  `accessor-fn`, que trata string como nome de propriedade do nó. Por isso o
  componente usa `nodeCanvasObjectMode={() => 'after'}` (função), desenhando
  nossa camada por cima do círculo padrão. O modo `replace` da versão atual faz
  um `restore()` extra e quebra o empilhamento de save/restore; por isso não é
  usado. O canvas reutiliza `GraphCanvas` para grafo global e local e é
  carregado sob demanda (`lazy`) para não pesar na rota de nota.
- **Trade-off:** o filtro de pasta é prefixo livre (sem autocomplete); o grafo
  usa canvas (sem DOM por nó, acessibilidade limitada a filtros/controles e
  rótulos visuais); em vaults realmente densas o limite de 2000 nós exige
  filtrar.
- **Reavaliar:** quando houver endpoint de pastas/grafo sem teto; se o grafo
  precisar de seleção por teclado/leitor de tela ou de layout mais estável.

## 13. Grafo local no painel direito

- **Contexto:** mostrar vizinhança da nota aberta (profundidade 1–3) sem
  duplicar canvas nem lógica de transformação.
- **Alternativas:** desenhar um grafo separado; reutilizar o mesmo componente
  com outra fonte de dados; abrir em modal.
- **Escolha:** aba "Grafo local" no painel direito (Radix Tabs) com
  `GET /graph/local?path=&depth=`, seletor 1–3, mesmo `buildForceGraphData`
  (cor por tag) e `GraphCanvas` sob demanda; clique em nó resolvido navega
  para a nota. Estados de loading/erro/retry e aviso de truncamento; quando
  `nodes.length <= 1` mostra mensagem de nota sem links.
- **Trade-off:** o backend não devolve não resolvidos no grafo local (gap 6),
  então uma nota com só wikilinks não resolvidos aparece isolada/mensagem de
  "sem links"; não há filtros próprios no grafo local.
- **Reavaliar:** junto com o gap 6 (incluir não resolvidos/teto) e se o painel
  precisar de mais profundidade/controles.

## 14. Busca com paleta de comandos e debounce

- **Contexto:** busca global rápida com Ctrl/Cmd+K, sem disparar requisição a
  cada tecla e com estados claros.
- **Alternativas:** busca inline na sidebar; biblioteca de command palette
  pronta; diálogo próprio; Radix Dialog.
- **Escolha:** Radix Dialog (acessível, foco preso e ESC) com atalho global
  Ctrl/Cmd+K em `AppShell`; o componente é desmontado ao fechar para resetar
  estado sem efeitos extras. `useDebouncedValue` atrasa ~250 ms;
  `useSearchNotes` expõe `idle`, `loading`, `success`, `empty`, `error`
  (incluindo o período de digitação antes do debounce). Navegação por
  teclado (↑/↓/Enter), clique abre a nota; snippet como texto puro.
- **Trade-off:** não há histórico/recentes nem busca fuzzy no cliente; a
  paleta depende do backend estar online (erro com retry).
- **Reavaliar:** se o backend ganhar filtros/ordenção adicionais ou se a
  paleta precisar de comandos além de busca.

## 15. Layout responsivo, acessibilidade e mídia

- **Contexto:** 3 áreas em desktop (sidebar, nota, painel direito), uso em
  telas <= ~900 px, foco visível e navegação por teclado; tema claro/escuro.
- **Alternativas:** grid fixo; sidebar sempre visível; biblioteca de
  componentes pesada.
- **Escolha:** `AppShell` em grid CSS (`264px minmax(0,1fr) 336px`); abaixo de
  900 px a sidebar vira drawer fixo com backdrop, `visibility: hidden` quando
  fechado (fora da ordem de foco/leitores) e fecha com botão/backdrop/Escape; o
  painel direito vira seção abaixo do conteúdo. Foco visível global via
  `:focus-visible`; alvos com `aria-label`/`aria-pressed`/roles; tipografia
  Inter local (`@fontsource-variable/inter`), largura de leitura ~70ch; sem
  imagens/CDN/telemetria.
- **Trade-off:** em telas estreitas o painel de abas fica abaixo da nota
  (requer scroll); o drawer usa estado local no shell em vez de rota, então
  não é linkável.
- **Reavaliar:** se `<=900px` precisar de painel direito fixo/abas no rodapé,
  ou se acessibilidade do canvas exigir uma visão em lista alternativa.

## 16. Cache e estado do servidor

- **Contexto:** dados vêm da API e o botão "Reindexar" muda o índice inteiro.
- **Alternativas:** `useEffect` + `useState` por tela; Redux/Zustand; TanStack
  Query.
- **Escolha:** TanStack Query com `QueryClient` único (`retry: false`,
  `refetchOnWindowFocus: false` para mostrar erro/retry imediatamente e não
  refazer consultas ao voltar o foco). Chaves centralizadas em
  `src/api/queryKeys.ts`; `POST /index/rebuild` via `useMutation` invalida as
  queries de notas/tags/grafo e exibe status. O detalhe do rebuild não é
  mostrado (gap 5).
- **Trade-off:** sem retry automático; o usuário decide quando tentar de novo.
  Chaves incluem os parâmetros para não misturar filtros.
- **Reavaliar:** se o backend passar a responder contadores no rebuild ou se
  for necessário polling/tempo real.

## 17. Validação ao vivo e limitações conhecidas

- **Contexto:** o repositório só tem a vault de exemplo (`vault/ideia.md` com
  wikilinks apenas para alvos inexistentes).
- **Escolha:** validar com Docker Compose + Vite + requisições curl e
  screenshots headless (desktop 1440×900 e mobile 820×1100), registrando as
  observações em `docs/PLAN.md`. Casos que exigem múltiplas notas (link
  resolvido navegável, backlinks não vazios, arestas/hover, filtros com
  efeito) ficam cobertos por testes unitários com mocks; não há vault maior
  para validar visualmente.
- **Trade-off:** a validação visual não cobre um grafo denso nem as
  interações de teclado no navegador (cobertas por RTL); o backend de exemplo
  tem o bug de concorrência do item 7, mitigado pela fila do cliente.
- **Reavaliar:** assim que houver vault maior e quando o backend corrigir os
  gaps 1–7; repetir a validação ao vivo com múltiplas notas e requisições
  concorrentes.

## 18. Runtime duplo: navegador, sidecar e Docker de desenvolvimento

- **Contexto:** o mesmo React precisa funcionar no Vite e na webview sem CORS.
  O desktop de produção usa token/porta dinâmicos; o dev pode reutilizar o
  backend Docker.
- **Alternativas:** manter dois clientes; chamar sempre `/api`; detectar Tauri
  e injetar transporte/base/token no runtime.
- **Escolha:** `src/api/runtime.ts` resolve `browser`, `tauri-sidecar` ou
  `tauri-dev-api` pelo `__TAURI_INTERNALS__` e por `VAULTBASE_DEV_API`. O Vite
  injeta essa variável só no comando de dev; em produção ela é vazia. O cliente
  mantém uma única implementação e recebe `fetch`, URL e token pelo runtime.
- **Trade-off:** há estado de conexão em módulo (token apenas em memória), que
  precisa ser trocado antes de montar as queries. A API de dev precisa ser HTTP
  em `127.0.0.1` por causa do scope do plugin.
- **Reavaliar:** se houver múltiplas janelas/vaults simultâneas, o runtime
  global deverá virar contexto por janela em vez de conexão única.

## 19. Plugin HTTP do Tauri em vez de CORS

- **Contexto:** a webview precisa chamar uma porta dinâmica e enviar Bearer sem
  abrir CORS no FastAPI.
- **Alternativas:** `fetch` da webview + CORS; IPC próprio para cada endpoint;
  plugin HTTP nativo com scope de loopback.
- **Escolha:** `@tauri-apps/plugin-http`, cujo fetch roda no Rust e não depende
  de CORS. O scope só permite `http://127.0.0.1:*/*`; o token acompanha todas
  as chamadas no modo sidecar e não é persistido.
- **Trade-off:** o plugin adiciona Rust/JS ao bundle e seus erros são tratados
  pelo mesmo `ApiError`; um backend em outro host/protocolo é bloqueado. A fila
  de requisições da fase web continua ativa até o bug SQLite ser corrigido.
- **Reavaliar:** remover a fila após a correção do backend e revisar o scope se
  houver IPC/binário local diferente; não ampliar para hosts remotos.

## 20. Bootstrap de vault e cache por sessão

- **Contexto:** primeira execução, última vault, troca de pasta e morte do
  sidecar não podem mostrar dados antigos nem telas mortas.
- **Alternativas:** esconder esses estados em cada feature; guardar cache entre
  vaults; um gate antes do app com sessões identificadas.
- **Escolha:** `DesktopGate` centraliza boas-vindas, "Iniciando…", erros e
  reinício. `desktopBridge` isola invoke/dialog/store/eventos para testes. A
  última vault vai em `settings.json`; ao trocar/reiniciar, a key da sessão
  remonta o app e recria o QueryClient. A troca para o backend antes de iniciar
  o novo e limpa a rota.
- **Trade-off:** a conexão fica fora do TanStack Query (é lifecycle do app, não
  dado de nota); em dev o StrictMode precisa de guarda para não iniciar duas
  vezes. Só uma vault fica aberta por janela.
- **Reavaliar:** extrair uma máquina de estados se surgirem mais transições;
  se houver múltiplas janelas, revisar store e ciclo de vida compartilhados.

## 21. CSP de release e inicialização do tema

- **Contexto:** Tauri exige CSP restrita e sem recursos remotos, mas o script
  inline que evitava flash de tema seria bloqueado por `script-src 'self'`.
- **Alternativas:** `unsafe-inline` em produção; hash frágil do script; arquivo
  local síncrono.
- **Escolha:** `public/theme-init.js`, carregado no head antes do React, e CSP
  de release sem scripts inline/remotos. Apenas o `devCsp` libera Vite/HMR e
  inline de desenvolvimento. Estilos inline seguem permitidos para Radix/React;
  imagens/fontes/conexões remotas não.
- **Trade-off:** um arquivo público adicional e uma CSP de dev diferente;
  DevTools fica desabilitado na configuração da janela, inclusive em release.
- **Reavaliar:** se algum recurso Markdown local exigir `asset:`/img extra,
  adicionar apenas o mínimo necessário e testar no WebKitGTK/WKWebView.

## 22. Janela e persistência sem plugin extra

- **Contexto:** lembrar tamanho/posição e última vault sem ampliar os plugins
  mínimos (shell, dialog, http, store).
- **Alternativas:** plugin window-state; localStorage; store já permitido.
- **Escolha:** o Rust guarda geometria em `window-state.json` com escrita no
  fechamento (eventos de resize/move só atualizam memória); o front guarda só a
  última vault em `settings.json`. Menu nativo Arquivo tem "Abrir outra vault…"
  e `CmdOrCtrl+Shift+O`.
- **Trade-off:** posição salva pode ficar fora da tela se o monitor mudar;
  escrita no fechamento não cobre crash da janela. Não há várias janelas.
- **Reavaliar:** limitar posição aos monitores disponíveis e/ou salvar com
  debounce se isso aparecer em uso real; não adicionar window-state sem motivo.

## 23. Validação desktop realizada

- **Escolha:** além dos testes, abrir `npm run tauri dev` no Linux/Wayland real:
  tela de boas-vindas renderizada; última vault lida da store; sidecar sobe,
  lista `ideia.md` e mostra a home no WebKitGTK. Ao matar o sidecar, a tela de
  erro oferece "Reiniciar" e "Abrir outra vault…". Ao fechar/matar o app, pai e
  filho do PyInstaller somem do `pgrep`.
- **Pacote:** `npm run tauri build` gerou AppImage/deb/rpm/pacman; o AppImage
  foi executado com `--appimage-extract-and-run`, abriu a última vault e listou
  a nota, sem sidecar restante após o fechamento.
- **Limitações:** escolha de pasta pelo diálogo, busca/grafo/cliques, troca de
  vault por menu, edição externa/watch e persistência de geometria ficam no
  roteiro manual `../../docs/DESKTOP_SMOKE_TEST.md`; macOS não foi executado.
  O desempenho do grafo denso no WebKitGTK não foi medido com vault real.

## 24. Bibliotecas da Fase 3 (Databases)

- **Contexto:** Tabela virtualizada para milhares de linhas, Kanban com
  drag-and-drop acessível e Calendário mensal leve.
- **Escolha (versões exatas, maduras):**
  - `@tanstack/react-table@8.21.3` — headless para colunas/ordenação.
  - `@tanstack/react-virtual@3.13.12` — virtualização de linhas na tabela.
  - `@dnd-kit/core@6.3.1` — drag-and-drop do Kanban sem libs legadas.
  - Calendário mensal implementado em CSS Grid puro, sem biblioteca externa.
- **Trade-off:** a virtualização mede altura do container; em `jsdom` (onde a
  altura é 0) a tabela faz fallback para renderizar as linhas diretamente para
  que os testes continuem validando conteúdo e edição.

## 25. Edição otimista e estado de filtros por view

- **Contexto:** editar células ou arrastar cartões deve responder imediatamente,
  revertendo quando o backend rejeita (inclusive `412 Precondition Failed`).
- **Escolha:** `editCellMutation` em `DatabasePage.tsx` atualiza o cache do
  TanStack Query em `onMutate` (linhas e grupos do board), restaura o snapshot
  em `onError` exibindo o `detail`, e invalida `database-rows` em `onSettled`.
  Rascunhos de filtro e ordenação ficam indexados por `${path}:${viewId}` em
  estado React (sem `useEffect` síncrono com `setState`).
- **Reavaliar:** ao salvar novas opções de `select` inline, evitar race entre
  `PUT /databases` e `PATCH /notes/{path}/properties` caso o usuário clique
  muito rápido.

## 26. Presets de tema e edição direta de nota (fora do escopo original)

- **Contexto:** o mantenedor pediu que a nota abrisse já editável (sem botão
  "Editar") e que o app tivesse preset de tema selecionável com visual mais
  limpo, inspirado no grafo escuro do Obsidian.
- **Edição direta:** `NoteView` renderiza `NoteEditor` assim que a nota carrega.
  O editor usa `textarea` + prévia `NoteMarkdown` (sem HTML cru), salva com
  `PUT /notes/{path}` e `If-Match` (concorrência otimista), mostra estado
  "Alterações não salvas"/"Salvo" e trata `412` com aviso e botão para recarregar
  a nota descartando o rascunho local. Salvar invalida lista/tags/backlinks/grafo.
- **Temas:** tipo `Theme` com quatro presets em CSS (`data-theme`): `obsidian`
  (padrão, grafite monocromático), `midnight` (azul noturno anterior), `light`
  e `sepia`. O seletor fica na barra superior e na lateral (mobile), persiste em
  `localStorage` (`vaultbase:theme`) e mantém compatibilidade com valores antigos
  `dark`/`light`. O grafo tem paleta própria por preset.
- **Trade-off:** amplia o escopo declarado em `AGENTS.md` (Fase 2 completa e
  editor de corpo) por pedido explícito do mantenedor; a decisão fica registrada
  aqui e em `docs/DECISIONS.md` (D31).
- **Reavaliar:** autosave com debounce e resolução de conflitos mais rica
  (diff/merge) se o editor evoluir; hoje o salvamento é explícito.

## 27. Redesign de UI — etapa 1 (shell, abas, painéis e persistência local)

- **Contexto:** o redesenho aprovado em `docs/UI_PLANO.md` combina a
  organização do Obsidian (sidebar em árvore, abas, navegação e painéis
  recolhíveis) com a linguagem de página do Notion, sem copiar marca, ícones ou
  paleta exata e sem tocar no backend Python.
- **Ícones:** `lucide-react@1.89.0` (fixo, >14 dias desde a publicação) com
  wrapper em `src/components/icons.tsx` (16 px, traço 1.75, decorativos por
  padrão). Os nomes antigos (`MenuIcon`, `CloseIcon` etc.) seguem exportados.
- **Abas e histórico:** `TabsProvider` mantém abas únicas por `targetKey`
  (`note:<path>`, `database:<path>`, `graph`, `settings`), histórico interno
  com `voltar/avançar` e truncamento do futuro. A rota vem do hash (continua
  compatível com `navigateToNote/Database/Graph` usados pelos testes e pelos
  wikilinks) e é absorvida de forma derivada por `tabsStateForRoute`, sem
  efeitos de sincronização com `setState`. Nova aba usa `openTarget(..., {
  newTab: true })`; fechar a ativa escolhe a vizinha e fechar a última volta
  ao início. Reordenar usa HTML5 drag-and-drop nativo das abas (sem nova
  dependência; `@dnd-kit/core` fica para o Kanban).
- **Layout persistido:** `LayoutProvider` guarda sidebar (largura 220–380 px,
  recolhida, aba Arquivos/Busca/Databases), painel direito fechado por padrão
  (`rightPanelOpen`) com aba lembrada e largura de página, em
  `vaultbase:layout` com envelope `{ schemaVersion: 1, data }`; valores
  legados/inválidos são saneados na carga.
- **Estado por vault:** `VaultStateProvider` guarda favoritos e recentes
  (limite 20, LRU) fora da vault. O escopo é `vault-<hash FNV-1a do caminho>`
  no desktop (caminho fornecido pelo `DesktopGate` via `VaultPathContext`) ou
  `navegador` quando o caminho não existe; o provider é remontado ao trocar de
  vault pelo `key` de sessão do `App`.
- **Tema:** `ThemeProvider` passa a ter `dark | light | system` com
  `resolvedTheme` aplicado em `data-theme`; presets antigos são mapeados
  (`obsidian`/`midnight` → `dark`, `light`/`sepia` → `light`). A etapa de
  Configurações substitui a chave legada pelo store versionado.
- **Shell:** `AppShell` organiza sidebar, área principal (TabBar + NavBar +
  conteúdo + StatusBar) e painel direito condicional; atualização deixou de ser
  banner fixo e virou indicador discreto na barra de status (`checkForUpdate`).
  Ações sem endpoint (mover/renomear/lixeira, nova pasta, gerenciador de
  arquivos, troca de vault no navegador) aparecem desabilitadas com explicação.
  `HomeView` mostra estado vazio com três ações e `SettingsPage` é um stub
  navegável com a seção Aparência (tema) para a etapa 2.
- **Trade-off:** o editor atual continua sendo `textarea` + prévia com status
  próprio; a barra de status lê a nota salva (palavras/caracteres e estado
  carregado/erro) e a integração com o rascunho/CodeMirror fica para a etapa 4.
  O aviso de atualização não faz mais requisição em destaque na tela.
- **Reavaliar:** persistir abas abertas por vault na etapa 2/3 (hoje a sessão
  começa sem abas), unificar status de salvamento com o editor CodeMirror e
  usar o store Tauri no desktop mantendo o mesmo envelope versionado.
