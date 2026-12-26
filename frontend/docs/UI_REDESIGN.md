# Redesign de UI — acompanhamento

Resumo vivo do redesenho descrito em `docs/UI_PLANO.md`. A entrega final
consolida capturas, checklist completo, pontos de menor certeza e pendências;
este arquivo é atualizado a cada etapa.

## Etapas

- [x] **Etapa 1 — Tokens + shell**: tokens escuro/claro, sidebar em árvore
      (Arquivos/Busca/Databases, favoritos/recentes por vault, hover `+`/`⋯`,
      rodapé vault/ajuda/configurações), abas com fechar/reordenar/nova aba,
      barra de navegação, painel direito recolhível fechado por padrão e
      lembrado, barra de status discreta, tela inicial vazia com três ações,
      stub de Configurações com Aparência e remoção de banners permanentes.
- [ ] **Etapa 2 — Configurações + persistência versionada**
- [ ] **Etapa 3 — Paleta de comandos/atalhos**
- [ ] **Etapa 4 — Página Notion + CodeMirror/menu `/`**
- [ ] **Etapa 5 — Grafo global com painel flutuante**
- [ ] **Etapa 6 — Databases Notion + peek**
- [ ] **Etapa 7 — Live preview (P2)**

## Registro da etapa 1

- Tokens em `src/styles/index.css`: tema escuro padrão (`#0d0d0d`/`#161616`,
  acento `#4fb3c8`) e claro (`[data-theme='light']`), raio 6 px, foco visível,
  scrollbars discretas e `prefers-reduced-motion`.
- Persistência local versionada em `src/settings/` (`versionedStore.ts`,
  `layout.ts`, `vaultState.ts`) e identidade de vault em `src/lib/vault-key.ts`
  (nada é gravado dentro da vault).
- Shell e componentes em `src/components/layout/` e primitivas em
  `src/components/ui/` (Menu, Modal, Toast, EmptyState). Refresh de ícones via
  `lucide-react@1.89.0`.
- Testes novos: `src/tabs/tabsState.test.ts`, `src/lib/file-tree.test.ts`,
  `src/lib/headings.test.ts`, `src/lib/text-stats.test.ts`,
  `src/settings/persistence.test.ts`, `src/app/theme-context.test.ts`,
  `src/app/router.test.ts` e `src/App.test.tsx` reescrito para o novo shell.

## Pendências conhecidas (serão tratadas nas próximas etapas)

- Barra de status ainda usa o corpo salvo para contagem/estado; integrar ao
  rascunho do editor na etapa 4.
- Ações de mover/renomear/lixeira, nova pasta, gerenciador de arquivos e troca
  de vault no navegador estão desabilitadas com explicação (lacunas do
  backend em `docs/BACKEND_GAPS.md`).
- Configurações completas, paleta de comandos própria, página Notion,
  grafo flutuante, databases e capturas Playwright entram nas etapas 2–7.
