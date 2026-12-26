import { databaseHashPath, noteHashPath } from '../api/paths';
import type { Route } from '../app/router';

export type TabTarget =
  | { kind: 'note'; path: string }
  | { kind: 'database'; path: string }
  | { kind: 'graph' }
  | { kind: 'settings'; section?: string };

export type NavigationTarget = TabTarget | { kind: 'home' };

export interface Tab {
  id: string;
  target: TabTarget;
}

export interface HistoryEntry {
  key: string;
  target: NavigationTarget;
}

export interface TabsState {
  tabs: Tab[];
  activeId: string | null;
  history: HistoryEntry[];
  historyIndex: number;
  nextId: number;
}

export function createTabsState(): TabsState {
  return {
    tabs: [],
    activeId: null,
    history: [{ key: 'home', target: { kind: 'home' } }],
    historyIndex: 0,
    nextId: 1,
  };
}

/** Chave de identidade do alvo: define aba única por nota/database/grafo/config. */
export function targetKey(target: NavigationTarget): string {
  switch (target.kind) {
    case 'home':
      return 'home';
    case 'graph':
      return 'graph';
    case 'settings':
      return 'settings';
    case 'note':
      return `note:${target.path}`;
    case 'database':
      return `database:${target.path}`;
  }
}

export function routeToTarget(route: Route): NavigationTarget {
  switch (route.name) {
    case 'home':
      return { kind: 'home' };
    case 'note':
      return { kind: 'note', path: route.path };
    case 'database':
      return { kind: 'database', path: route.path };
    case 'graph':
      return { kind: 'graph' };
    case 'settings':
      return route.section
        ? { kind: 'settings', section: route.section }
        : { kind: 'settings' };
  }
}

export function targetToHash(target: NavigationTarget): string {
  switch (target.kind) {
    case 'home':
      return '#/';
    case 'graph':
      return '#/graph';
    case 'settings':
      return target.section
        ? `#/settings/${encodeURIComponent(target.section)}`
        : '#/settings';
    case 'note':
      return noteHashPath(target.path);
    case 'database':
      return databaseHashPath(target.path);
  }
}

export function activeTab(state: TabsState): Tab | null {
  if (!state.activeId) return null;
  return state.tabs.find((tab) => tab.id === state.activeId) ?? null;
}

export function activeTarget(state: TabsState): NavigationTarget {
  return activeTab(state)?.target ?? { kind: 'home' };
}

export function canGoBack(state: TabsState): boolean {
  return state.historyIndex > 0;
}

export function canGoForward(state: TabsState): boolean {
  return state.historyIndex < state.history.length - 1;
}

function sameTargetKey(a: NavigationTarget, b: NavigationTarget): boolean {
  return targetKey(a) === targetKey(b);
}

function pushHistory(state: TabsState, target: NavigationTarget): TabsState {
  const key = targetKey(target);
  const current = state.history[state.historyIndex];
  if (current && current.key === key) {
    // Settings pode mudar de seção sem criar nova entrada de histórico.
    const updated: HistoryEntry = { key, target };
    const history = state.history.slice();
    history[state.historyIndex] = updated;
    return { ...state, history };
  }
  const truncated = state.history.slice(0, state.historyIndex + 1);
  truncated.push({ key, target });
  return { ...state, history: truncated, historyIndex: truncated.length - 1 };
}

/** Encontra ou cria a aba para o alvo, ativando-a. */
function ensureTabActive(
  state: TabsState,
  target: Exclude<NavigationTarget, { kind: 'home' }>,
  options: { newTab?: boolean } = {},
): TabsState {
  const key = targetKey(target);
  const existing = state.tabs.find((tab) => targetKey(tab.target) === key);

  if (existing && !options.newTab) {
    // Atualiza o alvo (ex.: seção de Configurações) e ativa a aba existente.
    const tabs = state.tabs.map((tab) =>
      tab.id === existing.id ? { ...tab, target } : tab,
    );
    return pushHistory({ ...state, tabs, activeId: existing.id }, target);
  }

  if (existing && options.newTab) {
    // Já existe: evita abas duplicadas da mesma nota e apenas foca a existente.
    const tabs = state.tabs.map((tab) =>
      tab.id === existing.id ? { ...tab, target } : tab,
    );
    return pushHistory({ ...state, tabs, activeId: existing.id }, target);
  }

  const tab: Tab = { id: `tab-${state.nextId}`, target };
  return pushHistory(
    {
      ...state,
      tabs: [...state.tabs, tab],
      activeId: tab.id,
      nextId: state.nextId + 1,
    },
    target,
  );
}

/**
 * Sincroniza o estado das abas com a rota vinda do hash (navegação externa,
 * clique em wikilink, voltar do navegador etc.). Se a aba ativa já é o alvo,
 * não faz nada para não duplicar histórico.
 */
export function tabsStateForRoute(state: TabsState, route: Route): TabsState {
  const target = routeToTarget(route);
  const current = activeTarget(state);
  if (sameTargetKey(current, target)) {
    // Mantém a aba de Configurações sincronizada com a seção atual.
    if (target.kind === 'settings') {
      const tab = activeTab(state);
      if (tab && tab.target.kind === 'settings' && tab.target.section !== target.section) {
        const tabs = state.tabs.map((item) =>
          item.id === tab.id ? { ...item, target } : item,
        );
        return pushHistory({ ...state, tabs }, target);
      }
    }
    return state;
  }

  if (target.kind === 'home') {
    return pushHistory({ ...state, activeId: null }, target);
  }
  return ensureTabActive(state, target);
}

export function openTarget(
  state: TabsState,
  target: TabTarget,
  options: { newTab?: boolean } = {},
): TabsState {
  return ensureTabActive(state, target, options);
}

export function activateTab(state: TabsState, id: string): TabsState {
  const tab = state.tabs.find((item) => item.id === id);
  if (!tab) return state;
  if (state.activeId === id) return state;
  return pushHistory({ ...state, activeId: id }, tab.target);
}

/**
 * Fecha a aba. Se ela era a ativa, escolhe a próxima à direita (ou a anterior)
 * e atualiza o histórico; o alvo fechado continua no histórico para poder ser
 * reaberto por Voltar/Avançar.
 */
export function closeTab(state: TabsState, id: string): TabsState {
  const index = state.tabs.findIndex((tab) => tab.id === id);
  if (index === -1) return state;
  const tabs = state.tabs.filter((tab) => tab.id !== id);
  if (state.activeId !== id) {
    return { ...state, tabs };
  }
  const nextActive = tabs[index] ?? tabs[index - 1] ?? null;
  if (!nextActive) {
    return pushHistory({ ...state, tabs, activeId: null }, { kind: 'home' });
  }
  return pushHistory({ ...state, tabs, activeId: nextActive.id }, nextActive.target);
}

export function closeOtherTabs(state: TabsState, keepId: string): TabsState {
  const kept = state.tabs.find((tab) => tab.id === keepId);
  if (!kept) return state;
  return { ...state, tabs: [kept], activeId: kept.id };
}

export function reorderTabs(state: TabsState, fromIndex: number, toIndex: number): TabsState {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= state.tabs.length ||
    toIndex >= state.tabs.length
  ) {
    return state;
  }
  const tabs = state.tabs.slice();
  const [moved] = tabs.splice(fromIndex, 1);
  if (!moved) return state;
  tabs.splice(toIndex, 0, moved);
  return { ...state, tabs };
}

function navigateHistory(state: TabsState, nextIndex: number): TabsState {
  const entry = state.history[nextIndex];
  if (!entry) return state;
  if (entry.target.kind === 'home') {
    return { ...state, activeId: null, historyIndex: nextIndex };
  }
  const key = entry.key;
  const existing = state.tabs.find((tab) => targetKey(tab.target) === key);
  if (existing) {
    const tabs = state.tabs.map((tab) =>
      tab.id === existing.id ? { ...tab, target: entry.target as TabTarget } : tab,
    );
    return { ...state, tabs, activeId: existing.id, historyIndex: nextIndex };
  }
  const tab: Tab = { id: `tab-${state.nextId}`, target: entry.target };
  return {
    ...state,
    tabs: [...state.tabs, tab],
    activeId: tab.id,
    nextId: state.nextId + 1,
    historyIndex: nextIndex,
  };
}

export function goBack(state: TabsState): TabsState {
  if (!canGoBack(state)) return state;
  return navigateHistory(state, state.historyIndex - 1);
}

export function goForward(state: TabsState): TabsState {
  if (!canGoForward(state)) return state;
  return navigateHistory(state, state.historyIndex + 1);
}

/** Atualiza abas e histórico quando uma nota/arquivo muda de caminho. */
export function renamePathInTabs(
  state: TabsState,
  fromPath: string,
  toPath: string,
): TabsState {
  const fromKey = `note:${fromPath}`;
  const toKey = `note:${toPath}`;
  const existingTarget = state.tabs.find((tab) => targetKey(tab.target) === toKey && targetKey(tab.target) !== fromKey);
  let tabs = state.tabs.map((tab) =>
    targetKey(tab.target) === fromKey
      ? { ...tab, target: { kind: 'note', path: toPath } as const }
      : tab,
  );
  if (existingTarget) {
    tabs = tabs.filter((tab) => targetKey(tab.target) !== fromKey);
  }
  const history = state.history.map((entry) =>
    entry.key === fromKey
      ? { key: toKey, target: { kind: 'note', path: toPath } as const }
      : entry,
  );
  const activeId =
    state.activeId &&
    tabs.some((tab) => tab.id === state.activeId)
      ? state.activeId
      : tabs[tabs.length - 1]?.id ?? null;
  return { ...state, tabs, history, activeId };
}

/** Fecha abas de uma nota removida (ex.: enviada para a lixeira). */
export function closeNoteTabs(state: TabsState, path: string): TabsState {
  const key = `note:${path}`;
  const ids = state.tabs
    .filter((tab) => targetKey(tab.target) === key)
    .map((tab) => tab.id);
  let next = state;
  for (const id of ids) {
    next = closeTab(next, id);
  }
  return next;
}
