import { describe, expect, it } from 'vitest';

import {
  activateTab,
  activeTab,
  activeTarget,
  canGoBack,
  canGoForward,
  closeTab,
  createTabsState,
  goBack,
  goForward,
  openTarget,
  reorderTabs,
  routeToTarget,
  tabsStateForRoute,
  targetKey,
  targetToHash,
} from './tabsState';

describe('tabsState', () => {
  it('cria abas únicas por alvo e ativa a existente', () => {
    let state = createTabsState();
    state = openTarget(state, { kind: 'note', path: 'A.md' });
    state = openTarget(state, { kind: 'note', path: 'B.md' });
    expect(state.tabs).toHaveLength(2);
    expect(activeTarget(state)).toEqual({ kind: 'note', path: 'B.md' });

    // Mesma nota sem nova aba só reativa; com newTab também não duplica.
    state = openTarget(state, { kind: 'note', path: 'A.md' });
    expect(state.tabs).toHaveLength(2);
    expect(activeTarget(state)).toEqual({ kind: 'note', path: 'A.md' });
    state = openTarget(state, { kind: 'note', path: 'A.md' }, { newTab: true });
    expect(state.tabs).toHaveLength(2);
  });

  it('fecha a aba ativa escolhendo a vizinha e a última volta ao início', () => {
    let state = createTabsState();
    state = openTarget(state, { kind: 'note', path: 'A.md' });
    state = openTarget(state, { kind: 'note', path: 'B.md' });
    state = openTarget(state, { kind: 'note', path: 'C.md' });

    const bTab = state.tabs.find((tab) => targetKey(tab.target) === 'note:B.md');
    expect(bTab).toBeTruthy();
    state = activateTab(state, bTab?.id ?? '');
    state = closeTab(state, bTab?.id ?? '');
    expect(state.tabs.map((tab) => targetKey(tab.target))).toEqual([
      'note:A.md',
      'note:C.md',
    ]);
    expect(activeTarget(state)).toEqual({ kind: 'note', path: 'C.md' });

    // Fechar todas as abas ativas leva ao início.
    for (const tab of [...state.tabs]) state = closeTab(state, tab.id);
    expect(state.tabs).toHaveLength(0);
    expect(activeTab(state)).toBeNull();
    expect(activeTarget(state)).toEqual({ kind: 'home' });
    expect(state.history[state.historyIndex]?.key).toBe('home');
  });

  it('reordena abas por índice', () => {
    let state = createTabsState();
    state = openTarget(state, { kind: 'note', path: 'A.md' });
    state = openTarget(state, { kind: 'note', path: 'B.md' });
    state = openTarget(state, { kind: 'note', path: 'C.md' });
    state = reorderTabs(state, 2, 0);
    expect(state.tabs.map((tab) => targetKey(tab.target))).toEqual([
      'note:C.md',
      'note:A.md',
      'note:B.md',
    ]);
    expect(reorderTabs(state, 9, 0)).toBe(state);
  });

  it('mantém histórico de voltar/avançar e trunca o futuro ao navegar', () => {
    let state = createTabsState();
    state = openTarget(state, { kind: 'note', path: 'A.md' });
    state = openTarget(state, { kind: 'note', path: 'B.md' });
    expect(canGoBack(state)).toBe(true);
    expect(canGoForward(state)).toBe(false);

    state = goBack(state);
    expect(activeTarget(state)).toEqual({ kind: 'note', path: 'A.md' });
    expect(canGoForward(state)).toBe(true);

    // Navegar de um ponto anterior descarta o futuro (B).
    state = openTarget(state, { kind: 'note', path: 'C.md' });
    expect(canGoForward(state)).toBe(false);
    state = goForward(state);
    expect(activeTarget(state)).toEqual({ kind: 'note', path: 'C.md' });

    state = goBack(state);
    state = goBack(state);
    expect(activeTarget(state)).toEqual({ kind: 'home' });
    expect(canGoBack(state)).toBe(false);
    state = goBack(state);
    expect(activeTarget(state)).toEqual({ kind: 'home' });
  });

  it('reabre no histórico uma aba que foi fechada', () => {
    let state = createTabsState();
    state = openTarget(state, { kind: 'note', path: 'A.md' });
    state = openTarget(state, { kind: 'note', path: 'B.md' });
    const bTab = state.tabs.find((tab) => targetKey(tab.target) === 'note:B.md');
    state = closeTab(state, bTab?.id ?? '');
    expect(state.tabs.map((tab) => targetKey(tab.target))).toEqual(['note:A.md']);

    // Voltar ao alvo fechado recria a aba correspondente.
    state = goBack(state);
    expect(activeTarget(state)).toEqual({ kind: 'note', path: 'B.md' });
    expect(state.tabs.map((tab) => targetKey(tab.target))).toContain('note:B.md');
  });

  it('sincroniza rota externa e seção de Configurações sem duplicar histórico', () => {
    let state = createTabsState();
    state = tabsStateForRoute(state, {
      name: 'note',
      path: 'A.md',
    });
    expect(state.tabs).toHaveLength(1);
    expect(activeTarget(state)).toEqual({ kind: 'note', path: 'A.md' });

    // Mesma rota novamente não cria aba nem entrada extra.
    const before = state;
    state = tabsStateForRoute(state, { name: 'note', path: 'A.md' });
    expect(state).toBe(before);

    state = tabsStateForRoute(state, { name: 'settings', section: 'appearance' });
    expect(targetKey(activeTarget(state))).toBe('settings');
    expect(activeTarget(state)).toEqual({ kind: 'settings', section: 'appearance' });

    state = tabsStateForRoute(state, { name: 'settings', section: 'graph' });
    expect(state.tabs).toHaveLength(2);
    expect(activeTarget(state)).toEqual({ kind: 'settings', section: 'graph' });
    expect(state.history).toHaveLength(3);
  });

  it('mapeia rotas, chaves e hashes de alvo', () => {
    expect(routeToTarget({ name: 'home' })).toEqual({ kind: 'home' });
    expect(routeToTarget({ name: 'graph', from: 'A.md' })).toEqual({ kind: 'graph' });
    expect(targetKey({ kind: 'note', path: 'sub/A B.md' })).toBe('note:sub/A B.md');
    expect(targetKey({ kind: 'database', path: 'db.vbase' })).toBe('database:db.vbase');
    expect(targetToHash({ kind: 'note', path: 'sub/A B.md' })).toBe(
      '#/note/sub/A%20B.md',
    );
    expect(targetToHash({ kind: 'settings', section: 'appearance' })).toBe(
      '#/settings/appearance',
    );
    expect(targetToHash({ kind: 'home' })).toBe('#/');
  });
});
