import { createContext } from 'react';

/**
 * Presets de tema do VaultBase. O padrão é `obsidian` (grafite monocromático,
 * inspirado na visualização de grafo do Obsidian). Os demais ficam disponíveis
 * para quem preferir o azul noturno ou os temas claros.
 */
export type Theme = 'obsidian' | 'midnight' | 'light' | 'sepia';

export const THEME_PRESETS: { id: Theme; label: string }[] = [
  { id: 'obsidian', label: 'Obsidiana' },
  { id: 'midnight', label: 'Meia-noite' },
  { id: 'light', label: 'Claro' },
  { id: 'sepia', label: 'Sépia' },
];

export const THEME_STORAGE_KEY = 'vaultbase:theme';

export interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);
