import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { vaultScope } from '../lib/vault-key';
import {
  loadVaultState,
  pushRecentIn,
  saveVaultState,
  toggleFavoriteIn,
  VaultStateContext,
  type VaultState,
  type VaultStateContextValue,
} from '../settings/vaultState';
import { VaultPathContext } from './vault-path-context';

/**
 * Favoritos e recentes por vault (chave = hash do caminho da vault), fora da
 * vault. No navegador, onde o caminho é desconhecido, usa a chave `navegador`.
 * O componente é remontado quando a vault muda (ver App), então o escopo é
 * estável durante a vida do provider.
 */
export function VaultStateProvider({ children }: { children: ReactNode }) {
  const vaultPath = useContext(VaultPathContext);
  const scope = useMemo(() => vaultScope(vaultPath), [vaultPath]);
  const [state, setState] = useState<VaultState>(() => loadVaultState(scope));

  // Persistência após cada mudança (inclusive a carga inicial normalizada).
  useEffect(() => {
    saveVaultState(scope, state);
  }, [scope, state]);

  const isFavorite = useCallback(
    (path: string) => state.favorites.includes(path),
    [state.favorites],
  );

  const toggleFavorite = useCallback((path: string) => {
    setState((previous) => toggleFavoriteIn(previous, path));
  }, []);

  const recordRecent = useCallback((path: string) => {
    setState((previous) => {
      const next = pushRecentIn(previous, path);
      return next === previous ? previous : next;
    });
  }, []);

  const value = useMemo<VaultStateContextValue>(
    () => ({
      scope,
      vaultPath: vaultPath ?? null,
      state,
      isFavorite,
      toggleFavorite,
      recordRecent,
    }),
    [scope, vaultPath, state, isFavorite, toggleFavorite, recordRecent],
  );

  return <VaultStateContext.Provider value={value}>{children}</VaultStateContext.Provider>;
}
