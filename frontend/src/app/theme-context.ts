import { createContext } from 'react';

/**
 * Aparência: modo de cor (escuro/claro/sistema). A cor de destaque e os
 * demais tokens entram na etapa de Configurações (settings versionado).
 */
export type ThemeMode = 'dark' | 'light' | 'hackthebox' | 'system';
export type ResolvedTheme = 'dark' | 'light';

export const THEME_MODES: { id: ThemeMode; label: string }[] = [
  { id: 'dark', label: 'Escuro' },
  { id: 'light', label: 'Claro' },
  { id: 'hackthebox', label: 'Hack The Box' },
  { id: 'system', label: 'Sistema' },
];

export const THEME_STORAGE_KEY = 'vaultbase:theme';

export interface ThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemeMode) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Converte o valor guardado (inclusive presets antigos: obsidian/midnight →
 * escuro, light/sepia → claro) para o modo de cor atual. A migração definitiva
 * para o store versionado acontece na etapa de Configurações.
 */
export function parseThemeMode(raw: string | null): ThemeMode {
  if (raw === 'light' || raw === 'sepia') return 'light';
  if (raw === 'system') return 'system';
  if (raw === 'hackthebox' || raw === 'hack-the-box') return 'hackthebox';
  if (raw === 'dark' || raw === 'obsidian' || raw === 'midnight') return 'dark';
  return 'dark';
}
