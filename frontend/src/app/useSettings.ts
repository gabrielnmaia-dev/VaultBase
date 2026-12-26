import { useContext } from 'react';

import { DEFAULT_SETTINGS, SettingsContext } from '../settings/settings';

/** Acesso às preferências; em testes isolados sem provider usa os padrões. */
export function useSettings() {
  return (
    useContext(SettingsContext) ?? {
      settings: DEFAULT_SETTINGS,
      updateSettings: () => {},
      resetSettings: () => {},
    }
  );
}
