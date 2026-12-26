import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { THEME_PRESETS, THEME_STORAGE_KEY, ThemeContext } from './theme-context';
import type { Theme } from './theme-context';

function isTheme(value: string): value is Theme {
  return THEME_PRESETS.some((preset) => preset.id === value);
}

function readStoredTheme(): string | null {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    // localStorage pode lançar em modo privado; cai no tema padrão.
    return null;
  }
}

function storeTheme(theme: Theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Sem persistência disponível, o tema ainda vale para a sessão atual.
  }
}

function readInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'obsidian';
  const stored = readStoredTheme();
  if (stored === null) return 'obsidian';
  if (isTheme(stored)) return stored;
  // Compatibilidade com a versão anterior, que guardava só dark/light.
  if (stored === 'dark') return 'midnight';
  if (stored === 'light') return 'light';
  return 'obsidian';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    storeTheme(next);
  }, []);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
