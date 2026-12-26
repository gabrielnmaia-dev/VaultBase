import { describe, expect, it, afterEach } from 'vitest';

import {
  hashString,
  normalizeVaultPath,
  vaultDisplayName,
  vaultScope,
  vaultStorageKey,
  BROWSER_VAULT_SCOPE,
} from '../lib/vault-key';
import {
  DEFAULT_LAYOUT,
  LAYOUT_SCHEMA_VERSION,
  LAYOUT_STORAGE_KEY,
  loadLayout,
  sanitizeLayout,
  saveLayout,
} from './layout';
import {
  RECENTS_LIMIT,
  loadVaultState,
  pushRecentIn,
  saveVaultState,
  sanitizeVaultState,
  toggleFavoriteIn,
} from './vaultState';
import { loadVersioned, saveVersioned } from './versionedStore';

afterEach(() => {
  window.localStorage.clear();
});

describe('vault-key', () => {
  it('gera escopo estável por caminho normalizado ou chave de navegador', () => {
    expect(vaultScope(null)).toBe(BROWSER_VAULT_SCOPE);
    expect(vaultScope('   ')).toBe(BROWSER_VAULT_SCOPE);
    const windows = vaultScope('C:\\Users\\dev\\Vault\\');
    const posix = vaultScope('/Users/dev/Vault');
    expect(windows).toMatch(/^vault-[0-9a-f]{8}$/);
    expect(posix).toMatch(/^vault-[0-9a-f]{8}$/);
    expect(windows).toBe(vaultScope('C:/Users/dev/Vault'));
    expect(vaultScope('/Users/dev/Outra')).not.toBe(posix);
  });

  it('normaliza caminho, nome de exibição e chave por vault', () => {
    expect(normalizeVaultPath('/home/dev/Vault///')).toBe('/home/dev/Vault');
    expect(normalizeVaultPath('/')).toBe('/');
    expect(vaultDisplayName('/home/dev/Minha Vault')).toBe('Minha Vault');
    expect(vaultDisplayName(null)).toBe('Vault local');
    expect(vaultStorageKey('vault-1234', 'state')).toBe(
      'vaultbase:vault:vault-1234:state',
    );
    expect(hashString('abc')).toHaveLength(8);
  });
});

describe('versionedStore', () => {
  it('salva envelope com schemaVersion e lê de volta', () => {
    saveVersioned('teste:chave', 2, { valor: 42 });
    expect(JSON.parse(window.localStorage.getItem('teste:chave') ?? '')).toEqual({
      schemaVersion: 2,
      data: { valor: 42 },
    });
    expect(
      loadVersioned('teste:chave', { version: 2, fallback: { valor: 0 } }),
    ).toEqual({ valor: 42 });
  });

  it('migra formato legado e dados de versão anterior', () => {
    window.localStorage.setItem('teste:legado', JSON.stringify({ antigo: 'sim' }));
    expect(
      loadVersioned('teste:legado', {
        version: 1,
        fallback: 'fallback',
        migrate: (data, fromVersion) =>
          fromVersion === 0 ? `migrado:${(data as { antigo: string }).antigo}` : null,
      }),
    ).toBe('migrado:sim');

    window.localStorage.setItem(
      'teste:v1',
      JSON.stringify({ schemaVersion: 1, data: { valor: 1 } }),
    );
    expect(
      loadVersioned('teste:v1', {
        version: 2,
        fallback: 0,
        migrate: (data, fromVersion) =>
          fromVersion === 1 ? (data as { valor: number }).valor + 10 : null,
      }),
    ).toBe(11);
  });

  it('cai no padrão para JSON inválido, versão futura ou migração nula', () => {
    window.localStorage.setItem('teste:quebrado', '{não é json');
    expect(loadVersioned('teste:quebrado', { version: 1, fallback: 'ok' })).toBe('ok');

    window.localStorage.setItem(
      'teste:futuro',
      JSON.stringify({ schemaVersion: 9, data: 'x' }),
    );
    expect(loadVersioned('teste:futuro', { version: 1, fallback: 'ok' })).toBe('ok');

    expect(loadVersioned('teste:ausente', { version: 1, fallback: 'ok' })).toBe('ok');
  });
});

describe('layout', () => {
  it('usa padrão com painel direito fechado e sidebar 260px', () => {
    expect(loadLayout()).toEqual(DEFAULT_LAYOUT);
    expect(DEFAULT_LAYOUT.rightPanelOpen).toBe(false);
    expect(DEFAULT_LAYOUT.sidebarWidth).toBe(260);
  });

  it('salva e recarrega layout preservando o estado escolhido', () => {
    saveLayout({
      ...DEFAULT_LAYOUT,
      sidebarWidth: 320,
      sidebarCollapsed: true,
      sidebarTab: 'search',
      rightPanelOpen: true,
      rightPanelTab: 'outline',
      pageWidth: 'full',
    });
    const raw = JSON.parse(window.localStorage.getItem(LAYOUT_STORAGE_KEY) ?? '{}') as {
      schemaVersion: number;
    };
    expect(raw.schemaVersion).toBe(LAYOUT_SCHEMA_VERSION);
    expect(loadLayout()).toMatchObject({
      sidebarWidth: 320,
      sidebarCollapsed: true,
      sidebarTab: 'search',
      rightPanelOpen: true,
      rightPanelTab: 'outline',
      pageWidth: 'full',
    });
  });

  it('sanitiza campos inválidos e limita largura da sidebar', () => {
    expect(sanitizeLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(
      sanitizeLayout({
        sidebarWidth: 9999,
        sidebarTab: 'invalida',
        rightPanelTab: 'x',
        pageWidth: 'enorme',
        rightPanelOpen: 'sim',
      }),
    ).toEqual({
      ...DEFAULT_LAYOUT,
      sidebarWidth: 380,
    });
    expect(sanitizeLayout({ sidebarWidth: 10 }).sidebarWidth).toBe(220);
    expect(sanitizeLayout({ sidebarWidth: Number.NaN }).sidebarWidth).toBe(260);
  });

  it('migra layout legado sem envelope', () => {
    window.localStorage.setItem(
      LAYOUT_STORAGE_KEY,
      JSON.stringify({ sidebarWidth: 300, sidebarTab: 'databases' }),
    );
    expect(loadLayout()).toMatchObject({
      sidebarWidth: 300,
      sidebarTab: 'databases',
      rightPanelOpen: false,
    });
  });
});

describe('vaultState', () => {
  it('alterna favoritos e mantém recentes como LRU limitado', () => {
    let state = sanitizeVaultState(null);
    state = toggleFavoriteIn(state, 'A.md');
    state = toggleFavoriteIn(state, 'B.md');
    expect(state.favorites).toEqual(['A.md', 'B.md']);
    state = toggleFavoriteIn(state, 'A.md');
    expect(state.favorites).toEqual(['B.md']);

    for (let index = 0; index <= RECENTS_LIMIT; index += 1) {
      state = pushRecentIn(state, `Nota-${index}.md`);
    }
    expect(state.recents).toHaveLength(RECENTS_LIMIT);
    expect(state.recents[0]).toBe(`Nota-${RECENTS_LIMIT}.md`);
    expect(state.recents).not.toContain('Nota-0.md');

    // Reabrir um recente move para o topo sem duplicar.
    state = pushRecentIn(state, `Nota-${RECENTS_LIMIT - 1}.md`);
    expect(state.recents[0]).toBe(`Nota-${RECENTS_LIMIT - 1}.md`);
    expect(state.recents.filter((path) => path === state.recents[0])).toHaveLength(1);
  });

  it('isola o estado por escopo de vault e saneia valores inválidos', () => {
    const scopeA = vaultScope('/vault/A');
    const scopeB = vaultScope('/vault/B');
    saveVaultState(scopeA, {
      favorites: ['A.md', 'A.md', ''],
      recents: ['A.md'],
    });
    saveVaultState(scopeB, { favorites: ['B.md'], recents: [] });

    expect(loadVaultState(scopeA)).toEqual({ favorites: ['A.md'], recents: ['A.md'] });
    expect(loadVaultState(scopeB)).toEqual({ favorites: ['B.md'], recents: [] });
    expect(sanitizeVaultState({ favorites: 'x', recents: [1, 'ok', 'ok'] })).toEqual({
      favorites: [],
      recents: ['ok'],
    });
  });
});
