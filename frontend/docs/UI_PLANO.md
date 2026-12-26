# Plano de redesign da UI do VaultBase

Status: **aguardando aprovação do mantenedor** — nenhum código de UI foi
alterado nesta etapa. Este documento cobre o pedido de redesenho (organização
do Obsidian + linguagem de página do Notion), o inventário do que existe hoje,
a árvore nova, tokens, persistência, etapas, lacunas do backend e dúvidas.

Documentos relacionados: `../AGENTs.md`, `AGENTS.md`, `../docs/DECISIONS.md`,
`DECISIONS.md`, `BACKEND_GAPS.md` e `../docs/ui/` (capturas).

> **Observação sobre a referência:** o arquivo `docs/ui/referencia-obsidian.png`
> não existe no repositório no momento deste plano. A análise abaixo usa o
> print anexado na conversa (grafo escuro do Obsidian: sidebar estreita com
> árvore de arquivos e ícones discretos no topo/rodapé, abas no topo da área
> principal, barra de navegação fina, painel flutuante recolhível no canto
> superior direito e fundo quase preto) somado à descrição textual do pedido.

---

## 1. Interpretação e princípios

- **Do Obsidian, a organização:** chrome mínimo, sidebar estreita (~260 px,
  recolhível e redimensionável), árvore de arquivos, abas de verdade, barra de
  navegação fina, painéis recolhíveis, ações secundárias escondidas em menus e
  botões pequenos, tela inicial vazia e silenciosa.
- **Do Notion, a linguagem de página:** título grande e editável com ícone,
  propriedades logo abaixo do título (recolhíveis), menu `/` de blocos no
  editor, databases como itens de primeira classe, clique na linha abrindo um
  painel lateral ("peek") com botão de tela cheia.
- **Identidade própria:** não copiar ícones/textos/marca/paleta exata do
  Obsidian. Usar `lucide-react` (16 px, traço fino), rótulos próprios em
  português do Brasil e os tokens da seção 5.
- **Não mudar o backend Python.** Lacunas do contrato entram em
  `BACKEND_GAPS.md` (já registradas nos itens 8–11) e recebem fallback no
  cliente quando possível.
- **Local-first:** configurações por dispositivo no store do Tauri (em
  navegador, `localStorage`) e estado por vault chaveado pelo hash do caminho
  da vault; nada é gravado dentro da vault. Sem telemetria/CDN.

### Conflitos identificados entre o pedido e o estado atual

1. `docs/ui/referencia-obsidian.png` ausente no repositório (ver topo).
2. O pedido menciona "fluxo de mover com dry_run já existente": não existe
   endpoint de mover/renomear arquivo nem `dry_run` no backend atual.
3. Lixeira, status/limpeza do índice, contagem por database e caminho da vault
   também não existem no contrato atual.
4. O tema atual tem 4 presets (`obsidian`, `midnight`, `light`, `sepia`); o
   novo pedido fala em tema Escuro/Claro/Sistema + cor de destaque. Precisa de
   decisão de migração (seção 12).
5. O editor atual é `textarea` + prévia Markdown; o pedido assume CodeMirror 6.
   Adicionar CodeMirror é dependência nova (justificar em `DECISIONS.md`).
6. `frontend/AGENTS.md` foi atualizado neste passo; `../AGENTs.md` (raiz) ainda
   lista editor de corpo/Fase 2 completa como fora de escopo — alinhar na
   aprovação ou considerar este pedido como autorização explícita.

---

## 2. Inventário da interface atual → destino

### 2.1 Tela inicial (`HomeView` em `src/App.tsx`)

| Item atual | Onde está | Destino |
| --- | --- | --- |
| Título "Bem-vindo ao VaultBase" | centro da tela inicial | vira `EmptyState` limpo (título da vault + 3 ações) |
| Texto "Escolha uma nota… Ctrl/Cmd+K" | centro | vira dica curta de atalhos dentro do estado vazio |
| Botão "Abrir grafo global" | centro | ação "Abrir grafo" do estado vazio (abre aba Grafo) |
| Lista de notas / filtros | não há na home (estão na sidebar) | continua fora da home; vão para a sidebar em abas |

### 2.2 Shell e sidebar (`App.tsx`, `AppShell.tsx`, `Sidebar.tsx`, `Topbar.tsx`)

| Item atual | Comportamento hoje | Destino |
| --- | --- | --- |
| Marca "VaultBase" + ícone | topo da sidebar | mantém marca discreta no topo da sidebar |
| Seletor de tema (`ThemeSelect`) | topbar/sidebar mobile | move para **Configurações > Aparência** |
| Botão fechar sidebar (mobile) | fecha drawer | mantém |
| Botão abrir sidebar (hambúrguer) | topbar mobile | mantém na barra de abas/navegação mobile |
| Filtro "Filtrar por tag" (`select`) | topo da sidebar | move para a aba **Busca** da sidebar (e/ou filtro na paleta de busca), sem ocupar a home |
| Botão "Reindexar" + mensagem | sidebar | move para **Configurações > Vault**; some da tela principal |
| Seção "Databases" + botão "+" criar database | sidebar | mantém seção com ícone, nome e contagem; criação em menu `+`/`⋯` |
| Lista de databases (com aviso de erro) | sidebar | mantém na aba **Databases** da sidebar |
| Contagem de notas + estados de carregando/erro/vazio da lista | sidebar | vira árvore de arquivos na aba **Arquivos** (pastas + notas + ícone/emoji) |
| Lista de notas (título + caminho) | sidebar | vira árvore com seções **Favoritos** e **Recentes**, hover com `+` e `⋯` |
| Diálogo "Criar database" | sidebar | mantém, restilizado como Dialog do design system |
| Título/subtítulo da rota (Topbar) | topbar | substituído pela barra de abas + barra de navegação (caminho pasta / título) |
| Botão "Buscar" + `Ctrl K` | topbar | mantém atalho; busca vira `Ctrl/Cmd+O` e `Ctrl/Cmd+K`; paleta de comandos em `Ctrl/Cmd+P` |
| Botão "Grafo global" (ícone) | topbar | abre aba Grafo via `+`/paleta/sidebar; some como botão fixo da topbar |
| `UpdateNotifier` (banner fixo no topo) | todas as telas | **remover banner permanente**; aviso de atualização vira indicador discreto na barra de status/menu Ajuda/Sobre (toast não permanente) |

### 2.3 Painel direito (`RightPanel.tsx`)

| Item atual | Destino |
| --- | --- |
| Painel sempre visível em desktop | painel recolhível, **fechado por padrão**, estado lembrado |
| Aba "Backlinks" | mantém |
| Aba "Grafo local" (profundidade 1–3) | mantém |
| Aba "Propriedades" (texto + lista JSON) | mantém, usando o bloco de propriedades da página |
| (novo) Aba "Sumário" | headings da nota aberta, clicável para rolar até a seção |
| Fechar painel | botão no cabeçalho do painel e na barra de abas; alternar em `⋯`/atalho |

### 2.4 Página da nota (`NoteView.tsx`, `NoteEditor.tsx`, `NoteMarkdown.tsx`, `NoteProperties.tsx`)

| Item atual | Destino |
| --- | --- |
| Caminho da nota (`note.path`) acima do editor | vira breadcrumb na barra de navegação |
| Input de título (sempre editável) | título grande editável; renomear exige confirmação |
| (novo) ícone da página | seletor de emoji, grava prop `icon` via `PATCH` |
| Tags inline (`NotePropertiesChip`) | integradas ao bloco de propriedades sob o título |
| Estado "Salvo/Alterações não salvas" + botão Salvar | barra de status no rodapé + autosave configurável; `Ctrl/Cmd+S` continua |
| Textarea + prévia Markdown ao lado | editor CodeMirror com menu `/`; prévia/live preview (P2) e modo Leitura pelo menu `⋯` |
| Aviso de conflito 412 + Recarregar | mantém (toast/aviso inline discreto) |
| Preview `NoteMarkdown` | mantido para modo Leitura/peek; HTML cru continua proibido |

### 2.5 Grafo (`GraphPage.tsx`, `GraphCanvas.tsx`, `LocalGraphPanel.tsx`)

| Item atual | Destino |
| --- | --- |
| Rota `#/graph` (fora de abas) | vira aba própria (`+`/paleta/estado vazio) |
| Barra superior com `Tag`, `Pasta`, `Cor por`, checkboxes "Mostrar órfãos"/"Mostrar não resolvidos", contagem, "Limpar filtros" | move para painel flutuante no canto superior direito, seção **Filtros** (fechada por padrão); "Cor por" vira **Grupos** |
| Aviso de truncamento (`role=alert`) | mantém discreto dentro do painel/estado do grafo |
| Fundo pontilhado/tema | fundo escuro dedicado ao grafo, nós pequenos, rótulos conforme zoom, não resolvidos mais apagados |
| Botões de erro/retry | mantém |
| (novo) Painel flutuante | seções recolhíveis **Filtros**, **Grupos**, **Tela**, **Forças**, restaurar padrão, fechar painel |
| (novo) Botão circular "animar" | base do canvas |
| Configurações do grafo | persistem entre sessões (por dispositivo/vault) |

### 2.6 Databases (`DatabasePage.tsx` e views)

| Item atual | Destino |
| --- | --- |
| Título da database + caminho + contagem de linhas | cabeçalho estilo Notion com ícone e contagem |
| Botões "Filtros", "Propriedades", "Salvar view", "Nova linha" | menus/chips e botão **"Nova"** no canto; "Propriedades" e "Salvar view" em menu `⋯` |
| Banner de feedback | vira Toast não permanente |
| Form inline de nova linha | botão **"Nova"** abre criação; linha final `+ Nova` |
| `FilterBuilder` | mantém, aberto por chip de filtro |
| Abas de view (Tabela/Kanban/Calendário) | mantém como abas de view do Notion |
| Tabela: cabeçalhos com botão de ordenar | cabeçalho com ícone por tipo de propriedade + ordenação no clique/menu; chips de filtro/ordenação acima |
| Coluna título com botão "Abrir" | clique na linha abre **peek** lateral; botão de tela cheia dentro do peek |
| Demais células (`CellEditor`) | mantêm edição direta |
| `DatabaseBoardView` / `DatabaseCalendarView` | mantêm funcionalidades, restilizados |
| `PropertiesEditorDialog` | mantém, aberto pelo menu da database |

### 2.7 Paleta de comandos / busca (`CommandPalette.tsx`, `useSearchNotes.ts`)

| Item atual | Destino |
| --- | --- |
| Só busca de notas em `Ctrl/Cmd+K` | `Ctrl/Cmd+K` e `Ctrl/Cmd+O` = buscar/trocar de nota; `Ctrl/Cmd+P` = paleta de comandos (todas as ações) |

### 2.8 Status / notificações

| Item atual | Destino |
| --- | --- |
| Sem barra de status | nova barra discreta: palavras/caracteres, estado de salvamento, estado do backend |
| `UpdateNotifier` fixo | indicador discreto (ver 2.2) |

---

## 3. Nova árvore de telas e navegação

### Rotas por hash (refletem a aba ativa)

- `#/` — tela inicial/estado vazio
- `#/note/<path>` — página da nota
- `#/database/<path>` — database
- `#/graph` — grafo global
- `#/settings` e `#/settings/<secao>` — configurações (`geral`, `aparencia`,
  `editor`, `arquivos`, `grafo`, `vault`, `atalhos`, `sobre`)

### Modelo de abas e histórico

- Estado de abas em `src/tabs/`: `{ id, kind, target, title, icon, dirty }[]`
  com aba ativa independente do hash; navegar atualiza a aba ativa e o hash.
- Ações: abrir nota/database/grafo/configurações, fechar aba, fechar outras,
  reordenar arrastando (reusar `@dnd-kit/core` já instalado), `+` com menu,
  clique do meio e `Ctrl/Cmd+clique` abrem em nova aba.
- Histórico próprio (voltar/avançar) por janela, com a barra de navegação sob
  as abas; o histórico do navegador continua funcionando via hash.
- Controles à direita das abas: lista de abas abertas e alternar painel direito.
- Persistência de abas/aba ativa/dimensões por vault (local, fora da vault).

### Estrutura visual

```
┌──────────────────────────────────────────────────────────────────────┐
│ Sidebar (260px, recolhível/redimensionável) │ Abas ── lista abas ▸ │
│ Topo: abas de ícones [Arquivos|Busca|Databases] │ Nav: ← → pasta / título ⋯ │
│ Ações: nova nota, nova pasta, ordenar, expandir/recolher │            │
│ Corpo: Favoritos, Recentes, árvore de arquivos │ Conteúdo da aba     │
│ Rodapé: vault ▾ | ajuda | engrenagem │                               │
├──────────────────────────────────────────────────────────────┬───────┤
│ Barra de status: palavras/caracteres · salvo · backend       │ Painel │
│                                                              │ direito│
└──────────────────────────────────────────────────────────────┴───────┘
```

### Tela inicial (vault vazia / sem nota aberta)

Estado vazio central com três ações grandes e uma dica curta de atalhos:
1. **Nova nota** (cria nota com título padrão/pasta padrão e abre na aba);
2. **Abrir nota recente** (última nota do histórico local; desabilitada se
   não houver);
3. **Abrir grafo** (abre aba Grafo).
Sem listas, filtros, contadores de manutenção ou botões soltos.

### Configurações

Página/janela própria (também pode abrir como aba) com navegação lateral:
Geral, Aparência, Editor, Arquivos e links, Grafo, Vault, Atalhos, Sobre.
Atalho `Ctrl/Cmd+,`; fecha com `Esc`. Seções e campos conforme o pedido:
- **Geral:** abrir última vault ao iniciar, comportamento ao fechar.
- **Aparência:** tema (Escuro/Claro/Sistema), cor de destaque (presets +
  personalizada), fonte da interface, fonte do editor, tamanho da fonte,
  largura da página, densidade.
- **Editor:** atraso do autosave, quebra de linha, números de linha, corretor
  ortográfico, live preview ligado/desligado.
- **Arquivos e links:** pasta padrão de novas notas, pasta de templates,
  atualizar links ao renomear, comportamento da lixeira (itens dependentes de
  backend/Tauri explicados na tela quando indisponíveis).
- **Grafo:** padrões de filtros, grupos, tela e forças.
- **Vault:** caminho atual, trocar vault, status do índice (nº de notas, último
  rebuild), "Reindexar", "Limpar índice", "Abrir pasta de logs".
- **Atalhos:** lista legível somente leitura.
- **Sobre:** versão (`GET /version`), licença, links GitHub/Releases/Issues,
  licenças de terceiros.

---

## 4. Componentes reutilizáveis e módulos planejados

- `src/components/ui/`: `Tabs` (abas de página e de view), `Tree` (sidebar),
  `Panel`/`Collapsible` (painel direito e seções do grafo), `Menu` (dropdown
  acessível), `Dialog` (base no Radix já instalado), `Toast` (não permanente),
  `EmptyState`, `IconButton`, `Resizable`.
- `src/settings/`: `schema.ts` (versão + migrações), `storage.ts` (adaptador
  Tauri `LazyStore`/`localStorage`), `SettingsProvider.tsx` (aplica tokens em
  `document.documentElement`), `vaultState.ts` (chave por hash da vault).
- `src/tabs/`: `TabsProvider.tsx` (abas, histórico, persistência).
- `src/features/notes/`: `NotePage` (título/ícone/propriedades), `NoteEditor`
  (CodeMirror 6 + menu `/`), `PropertyBlock`, `EmojiPicker`, `SlashMenu`.
- `src/features/settings/`: seção de configurações com navegação lateral.
- `src/features/databases/`: `DatabasePeek`, tabela restilizada, cabeçalho por
  tipo, chips de filtro/ordenação.
- `src/features/graph/`: painel flutuante e persistência de configurações.
- `src/features/commands/`: registro de comandos, paleta `Ctrl/Cmd+P`, busca
  de notas `Ctrl/Cmd+O`/`K`.
- `src/lib/`: `headings.ts` (sumário), `emojis.ts`, `markdown-inserts.ts`
  (blocos do menu `/`), `graph-settings.ts`, `vault-hash.ts` (puro/testável).

---

## 5. Tokens de design

Substituir os tokens atuais pelos tokens abaixo (variáveis CSS em
`src/styles/index.css`; Tailwind mapeando via `@theme inline`). Tema escuro e
claro completos. O acento padrão é derivado do logo (turquesa/índigo),
configurável por preset ou cor personalizada (validada como hex).

### Referência escura

| Token | Valor |
| --- | --- |
| `--vb-bg` | `#0d0d0d` |
| `--vb-panel` / `--vb-sidebar` | `#161616` |
| `--vb-surface` | `#1c1c1c` |
| `--vb-surface-2` | `#222222` |
| `--vb-border` | `#2a2a2a` |
| `--vb-border-strong` | `#3a3a3a` |
| `--vb-fg` | `#dcdcdc` |
| `--vb-muted` | `#8a8a8a` |
| `--vb-subtle` | `#626262` |
| `--vb-accent` (padrão) | turquesa/índigo derivado do logo (ex.: `#4fb3c8`; confirmar com o logo) |
| `--vb-accent-fg` | `#0d0d0d` |
| `--vb-danger` / `--vb-warning` / `--vb-success` | `#e06c75` / `#d7b26d` / `#8fbf8f` |
| `--vb-hover` / `--vb-active` / `--vb-selection` | branco a 4,5% / 8% / 18% |

### Referência clara

Fundo `#fafafa`, painéis `#f0f0f0`/`#ffffff`, bordas `#e4e4e4`, texto
`#1f1f1f`, secundário `#6b6b6b`, mesmos tokens semânticos; contraste AA.

### Espaçamento, forma, tipografia e movimento

- Raios: `6px` (`--vb-radius`), inputs/botões/menus; 4 px para chips.
- Ícones: 16 px (`lucide-react`, `strokeWidth` 1.5–1.75).
- Texto de interface: 13–14 px; texto de leitura: ~16 px; linhas de conteúdo
  com largura padrão ~720 px e opção de largura total.
- Espaçamentos em escala de 4 px (4/8/12/16/24), densidade compacta/confortável.
- Sombras discretas; sem glow.
- Animações curtas (≤150 ms), respeitando `prefers-reduced-motion`.
- Foco visível em todos os controles e contraste AA.
- Fundo do grafo sempre escuro dedicado (token próprio), independente do tema.

---

## 6. Persistência local (fora da vault)

### Por dispositivo

- Store do Tauri (`LazyStore('settings.json')`, já usado) no desktop;
  `localStorage` no navegador. Mesmo formato/serialização nos dois.
- `schemaVersion` (começa em 1) + função pura `migrateSettings(raw)` com
  migrações encadeadas e testes.
- Chaves previstas:
  - `theme.mode`: `dark | light | system`
  - `theme.accent`: preset/cor personalizada
  - `ui.fontFamily`, `editor.fontFamily`, `editor.fontSize`,
    `editor.lineHeight`, `ui.density`, `page.width`
  - `general.openLastVault`, `general.closeBehavior`
  - `editor.autosaveDelayMs`, `editor.wordWrap`, `editor.lineNumbers`,
    `editor.spellcheck`, `editor.livePreview`
  - `files.defaultFolder`, `files.templatesFolder`,
    `files.updateLinksOnRename`, `files.trashBehavior`
  - `graph.defaults` (filtros/exibição/forças)
  - `layout.sidebarWidth`, `layout.sidebarCollapsed`,
    `layout.rightPanelOpen`, `layout.rightPanelTab`
  - `lastVault` (desktop)
  - legado: `vaultbase:theme` (migrar `obsidian/midnight/light/sepia` — ver
    seção 12)

### Por vault (chave = hash do caminho da vault; `'navegador'` no browser)

- `favorites` (lista de paths)
- `recentNotes` (LRU limitado, ex.: 20)
- `defaultFolder` (override por vault)
- `graphPanelOpen`, configurações efetivas do grafo
- `tabs`/aba ativa (opcional, por vault)
- `lastRebuildAt` (horário local da última chamada de rebuild)

Nada é escrito dentro da vault. `vaultPath` vem do `DesktopGate` no desktop;
no navegador a API não expõe o caminho (gap 11), então usa-se chave fixa.

---

## 7. Comandos e atalhos

| Atalho | Ação |
| --- | --- |
| `Ctrl/Cmd+P` | Paleta de comandos (nova nota, nova database, abrir grafo, abrir configurações, alternar tema, reindexar, fechar aba, alternar painel direito…) |
| `Ctrl/Cmd+O` e `Ctrl/Cmd+K` | Trocar de nota (busca por título e conteúdo, navegação por teclado) |
| `Ctrl/Cmd+N` | Nova nota |
| `Ctrl/Cmd+E` | Alternar Editar/Ler |
| `Ctrl/Cmd+,` | Abrir configurações |
| `Ctrl/Cmd+W` | Fechar aba ativa |
| `Ctrl/Cmd+S` | Salvar nota (mantido) |
| `Esc` | Fechar menu/diálogo/paleta/painel flutuante |

Todos os comandos em um registro único (`commands.ts`) com id, rótulo,
categoria, atalho e handler; a paleta lista todos e a página Atalhos lê o mesmo
registro (somente leitura). Navegação por teclado (`↑ ↓ Enter Esc`, foco
preso em diálogos).

---

## 8. Página (identidade Notion) e editor

- **Título:** input grande no topo; ao confirmar, abre diálogo de confirmação.
  *Proposta enquanto o backend não tiver mover/dry_run:* salvar apenas
  `title` via `PUT /notes/{path}` com `If-Match` (corpo/tags preservados).
  Mover o arquivo/links fica desabilitado e explicado (gap 8).
- **Ícone:** seletor de emoji (busca simples, sem dependência) grava a prop
  `icon` via `PATCH /notes/{path}/properties` (`set: { icon }`), com `If-Match`;
  limpar usa `unset: ["icon"]`. A árvore da sidebar mostra o emoji quando
  `icon` existir (prop já vem em `NoteDetail.props`).
- **Propriedades:** bloco recolhível abaixo do título com linhas chave/valor,
  ícone do tipo, adicionar/editar/remover (PATCH com `set`/`unset`); começa
  recolhido quando a nota não tem propriedades. Também alimenta a aba
  Propriedades/Soma no painel direito e o peek.
- **Editor CodeMirror 6:** Markdown puro; menu `/` inserindo títulos, lista,
  checklist, citação, código, divisor, tabela, callout (`> [!note]`) e link
  para nota (`[[...]]`); navegação por teclado no menu.
- **Live preview (P2):** extensões de decoração para esconder marcadores nas
  linhas fora do cursor, estilizar títulos/negrito/itálico/links/checkboxes.
  Se o tempo/risco for alto, essa parte fica para a etapa 7 e o modo Leitura
  continua usando `NoteMarkdown`.
- **Largura:** padrão ~720 px; opção largura total na barra de status/menu.
- **Autosave:** debounce configurável (Configurações > Editor); indicador na
  barra de status; conflito 412 continua revertendo/avisando.

---

## 9. Grafo, Databases e peek

### Grafo

- Aba própria; fundo escuro dedicado; nós pequenos; rótulos aparecem conforme
  o zoom (limiar configurável); não resolvidos mais apagados/tracejados;
  hover destaca nó + vizinhos.
- Painel flutuante no canto superior direito, seções recolhíveis **todas
  fechadas por padrão**:
  - **Filtros:** busca local por título (client-side — a API `/graph` não tem
    `q`), tag, pasta, órfãos, não resolvidos.
  - **Grupos:** cor por tag/pasta/consulta (regras cliente + paleta; não
    altera a API), com lista de regras.
  - **Tela:** tamanho dos nós, espessura das linhas, setas, limiar de rótulos.
  - **Forças:** centro, repulsão, atração, distância.
  - Botão "Restaurar padrão" e botão de fechar painel; configurações
    persistidas entre sessões (por vault/dispositivo).
- Botão circular na base para animar/reiniciar a simulação.
- `GET /graph` continua com `tag`, `folder`, `include_unresolved`,
  `include_orphans`, `max_nodes`; filtros extras/forças são aplicados no
  cliente.

### Databases

- Seção "Databases" na sidebar (aba Databases) com ícone, nome e contagem
  (fallback: consultar `/databases/{path}/rows?limit=1` em cache; gap 10).
- Cabeçalho estilo Notion (ícone + nome + contagem, ações em `⋯`).
- Chips de filtro/ordenação acima da tabela; abas de view; botão "Nova" no
  canto; linha `+ Nova` ao final; cabeçalho com ícone por tipo de propriedade
  (`text`, `number`, `checkbox`, `date`, `select`, `multi_select`, `url`,
  `relation`, `list`).
- Clicar na linha abre **peek** lateral (propriedades + conteúdo editável da
  nota, usando os mesmos componentes da página), com botão "Abrir em tela
  cheia". Kanban/Calendário/Filtros/Propriedades existentes são preservados.

---

## 10. Dependências e justificativas

- `lucide-react` (produção): ícones consistentes, árvore pequena; versão exata
  com mais de 14 dias de publicação.
- CodeMirror 6 (`@codemirror/state`, `@codemirror/view`,
  `@codemirror/lang-markdown`, `@codemirror/language`, `@codemirror/commands`;
  produção): editor com menu `/` e live preview; sem HTML cru. Registrar em
  `docs/DECISIONS.md`.
- `@playwright/test` (somente devDependency): capturas das telas em navegador;
  nenhum runtime vai para o app.
- Reusar o que já existe: Radix (Dialog/Tabs), TanStack Query/Table/Virtual,
  `@dnd-kit/core` (reordenar abas), `react-markdown`/`remark-gfm`.
- Nenhuma outra dependência sem justificativa.

---

## 11. Etapas de implementação (um commit por passo)

Cada etapa termina com `npm run lint`, `npm run test`, `npm run build` verdes
(e `pytest` sem regressão no backend, que não será alterado).

1. **Tokens + shell** — tokens escuro/claro, componentes base (Tabs, Tree,
   Panel, Menu, Dialog, Toast, EmptyState), sidebar em abas com árvore +
   Favoritos/Recentes, abas com histórico/reordenar/novo em nova aba, barra de
   navegação com menu `⋯`, painel direito recolhível fechado por padrão e
   lembrado, barra de status, tela inicial vazia, remoção do banner permanente.
   Testes: abas, histórico, painel direito, árvore vazia.
2. **Configurações + persistência** — store Tauri/localStorage com
   `schemaVersion` e migração, provider de settings, página de configurações
   com todas as seções (itens sem backend desabilitados/explicados), aparência
   aplicada via tokens, atalho `Ctrl/Cmd+,`. Testes: persistência e migração.
3. **Paleta de comandos e atalhos** — registro de comandos, `Ctrl/Cmd+P`,
   `O`/`K`, `N`, `E`, `,`, `W`, busca por título/conteúdo, navegação por
   teclado, página Atalhos lendo o registro. Testes de interação.
4. **Página** — título com confirmação, ícone/emoji via PATCH, bloco de
   propriedades recolhível, editor CodeMirror com menu `/`, modo Leitura/Editar,
   largura padrão/total, autosave configurável. Testes de inserção de blocos e
   PATCH com `If-Match`.
5. **Grafo** — painel flutuante recolhível com Filtros/Grupos/Tela/Forças,
   restaurar padrão, fechar, botão animar, persistência; ajustes visuais.
   Testes de estado/persistência e filtros.
6. **Databases** — visual Notion, cabeçalho por tipo, chips, abas, "Nova"/
   "+ Nova", peek lateral com edição e tela cheia, contagem na sidebar.
   Testes do peek e ações.
7. **Live preview (P2)** — decorações CodeMirror; se ficar grande, entregar
   depois com o toggle já persistido. Testes de decoração/marcadores.

**Validação/capturas:** script Playwright em modo navegador (backend rodando
com vault de exemplo) gera 7 telas — vazia, nota aberta, painel direito,
database, grafo com painel aberto, configurações (Aparência e Vault) — em
escuro e claro, salvas em `docs/ui/capturas/` e referenciadas no PR. Nenhuma
captura altera a vault real de exemplo além de dados de teste controlados (se
necessário, usar uma cópia temporária da vault para o script).

---

## 12. Dúvidas para aprovação (parar aqui)

1. **Referência ausente:** `docs/ui/referencia-obsidian.png` não está no
   repositório. Sigo pela descrição do pedido + print anexado, ou você adiciona
   o arquivo antes da implementação?
2. **Temas vs presets atuais:** migrar os 4 presets (`obsidian`, `midnight`,
   `light`, `sepia`) para o modelo Escuro/Claro/Sistema + acento configurável
   (proposta: `obsidian` vira o escuro padrão; `midnight`/`sepia` são
   descartados ou viram presets de acento; `light` vira o claro)?
3. **CodeMirror 6 e Playwright:** aprova adicionar as dependências exatas
   listadas na seção 10 (CodeMirror em produção; Playwright só dev)?
4. **Renomear/mover/lixeira sem backend:** confirma o fallback (renomear só o
   `title` via `PUT` com confirmação; mover arquivo e lixeira desabilitados
   com explicação até existirem endpoints)? O `dry_run` citado não existe hoje.
5. **Ações Tauri fora do backend Python:** "mostrar no gerenciador de
   arquivos", "abrir pasta de logs" e troca de vault no desktop exigem
   plugin/comandos em `src-tauri` (hoje só há shell para o sidecar). Posso
   alterar `src-tauri` ou deixo desabilitado com tooltip nesta rodada?
6. **Vault no navegador:** sem caminho exposto pela API, ok usar a chave local
   `'navegador'` para favoritos/recentes/padrões e exibir "Vault local
   (navegador)" com troca desabilitada?
7. **`UpdateNotifier`:** ok remover o banner fixo do topo e transformar o aviso
   de nova versão em indicador discreto na barra de status/Sobre?
