import { useContext } from 'react';

import { VaultStateContext, type VaultStateContextValue } from '../settings/vaultState';

export function useVaultState(): VaultStateContextValue {
  const context = useContext(VaultStateContext);
  if (!context) throw new Error('useVaultState precisa estar dentro de VaultStateProvider');
  return context;
}
