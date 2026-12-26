import { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { navigateTo, type Route } from '../app/router';
import { TabsContext, type TabsContextValue } from './tabs-context';
import {
  activateTab as activateTabIn,
  activeTab,
  activeTarget,
  canGoBack as canGoBackIn,
  canGoForward as canGoForwardIn,
  closeNoteTabs as closeNoteTabsIn,
  closeOtherTabs as closeOtherTabsIn,
  closeTab as closeTabIn,
  createTabsState,
  goBack as goBackIn,
  goForward as goForwardIn,
  openTarget as openTargetIn,
  renamePathInTabs,
  reorderTabs as reorderTabsIn,
  tabsStateForRoute,
  targetToHash,
  type TabTarget,
  type TabsState,
} from './tabsState';

interface TabsEntry {
  route: Route;
  state: TabsState;
}

/**
 * Abas + histórico de navegação. O hash da URL reflete a aba ativa; mudanças
 * externas de rota (wikilink, recarregar, voltar do navegador) são absorvidas
 * aqui de forma derivada, sem efeitos: a cada render, se a rota recebida mudou
 * desde a última sincronização, o estado efetivo é calculado pela função pura
 * `tabsStateForRoute`. Ações do usuário gravam o estado já sincronizado e
 * atualizam o hash da URL.
 */
export function TabsProvider({
  route,
  children,
}: {
  route: Route;
  children: ReactNode;
}) {
  const [entry, setEntry] = useState<TabsEntry>(() => {
    const initial = createTabsState();
    return { route, state: tabsStateForRoute(initial, route) };
  });

  const state = useMemo(
    () =>
      entry.route === route
        ? entry.state
        : tabsStateForRoute(entry.state, route),
    [entry, route],
  );

  const commit = useCallback(
    (next: TabsState, syncHash = true) => {
      setEntry({ route, state: next });
      if (syncHash) {
        const hash = targetToHash(activeTarget(next));
        if (window.location.hash !== hash) navigateTo(hash);
      }
    },
    [route],
  );

  const openTarget = useCallback(
    (target: TabTarget, options?: { newTab?: boolean }) => {
      commit(openTargetIn(state, target, options));
    },
    [state, commit],
  );

  const activateTab = useCallback(
    (id: string) => {
      commit(activateTabIn(state, id));
    },
    [state, commit],
  );

  const closeTab = useCallback(
    (id: string) => {
      commit(closeTabIn(state, id));
    },
    [state, commit],
  );

  const closeOtherTabs = useCallback(
    (id: string) => {
      commit(closeOtherTabsIn(state, id));
    },
    [state, commit],
  );

  const reorderTabs = useCallback(
    (fromIndex: number, toIndex: number) => {
      commit(reorderTabsIn(state, fromIndex, toIndex), false);
    },
    [state, commit],
  );

  const renamePath = useCallback(
    (fromPath: string, toPath: string) => {
      commit(renamePathInTabs(state, fromPath, toPath), false);
      if (activeTarget(renamePathInTabs(state, fromPath, toPath)).kind === 'note') {
        const hash = targetToHash(activeTarget(renamePathInTabs(state, fromPath, toPath)));
        if (window.location.hash !== hash) navigateTo(hash);
      }
    },
    [state, commit],
  );

  const closeNoteTabs = useCallback(
    (path: string) => {
      commit(closeNoteTabsIn(state, path));
    },
    [state, commit],
  );

  const goBack = useCallback(() => {
    commit(goBackIn(state));
  }, [state, commit]);

  const goForward = useCallback(() => {
    commit(goForwardIn(state));
  }, [state, commit]);

  const value = useMemo<TabsContextValue>(
    () => ({
      state,
      active: activeTab(state),
      openTarget,
      activateTab,
      closeTab,
      closeOtherTabs,
      reorderTabs,
      renamePath,
      closeNoteTabs,
      goBack,
      goForward,
      canGoBack: canGoBackIn(state),
      canGoForward: canGoForwardIn(state),
    }),
    [
      state,
      openTarget,
      activateTab,
      closeTab,
      closeOtherTabs,
      reorderTabs,
      renamePath,
      closeNoteTabs,
      goBack,
      goForward,
    ],
  );

  return <TabsContext.Provider value={value}>{children}</TabsContext.Provider>;
}
