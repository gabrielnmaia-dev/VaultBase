import { createContext } from 'react';

import { vaultStorageKey } from '../lib/vault-key';
import { loadVersioned, saveVersioned } from './versionedStore';

/** Estado de uma vault que fica no dispositivo, nunca dentro da vault. */
export interface VaultState {
  favorites: string[];
  recents: string[];
}

export const VAULT_STATE_SCHEMA_VERSION = 1;
export const RECENTS_LIMIT = 20;

export const EMPTY_VAULT_STATE: VaultState = { favorites: [], recents: [] };

function uniquePaths(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const path = item.trim();
    if (!path || seen.has(path)) continue;
    seen.add(path);
    result.push(path);
  }
  return result;
}

export function sanitizeVaultState(raw: unknown): VaultState {
  if (!raw || typeof raw !== 'object') return EMPTY_VAULT_STATE;
  const source = raw as Record<string, unknown>;
  return {
    favorites: uniquePaths(source.favorites),
    recents: uniquePaths(source.recents).slice(0, RECENTS_LIMIT),
  };
}

export function toggleFavoriteIn(state: VaultState, path: string): VaultState {
  const isFavorite = state.favorites.includes(path);
  return {
    ...state,
    favorites: isFavorite
      ? state.favorites.filter((item) => item !== path)
      : [...state.favorites, path],
  };
}

/** Move o caminho para o topo dos recentes (LRU) e limita o tamanho. */
export function pushRecentIn(state: VaultState, path: string): VaultState {
  if (!path) return state;
  if (state.recents[0] === path) return state;
  return {
    ...state,
    recents: [path, ...state.recents.filter((item) => item !== path)].slice(
      0,
      RECENTS_LIMIT,
    ),
  };
}

export function loadVaultState(scope: string): VaultState {
  return loadVersioned<VaultState>(vaultStorageKey(scope, 'state'), {
    version: VAULT_STATE_SCHEMA_VERSION,
    fallback: EMPTY_VAULT_STATE,
    migrate: (data, fromVersion) => (fromVersion === 0 ? sanitizeVaultState(data) : null),
  });
}

export function saveVaultState(scope: string, state: VaultState): void {
  saveVersioned(vaultStorageKey(scope, 'state'), VAULT_STATE_SCHEMA_VERSION, sanitizeVaultState(state));
}

export interface VaultStateContextValue {
  scope: string;
  vaultPath: string | null;
  state: VaultState;
  isFavorite: (path: string) => boolean;
  toggleFavorite: (path: string) => void;
  recordRecent: (path: string) => void;
}

export const VaultStateContext = createContext<VaultStateContextValue | null>(null);
