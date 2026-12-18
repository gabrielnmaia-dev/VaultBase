import { createContext } from 'react';

export type Theme = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'vaultbase:theme';

export interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);
