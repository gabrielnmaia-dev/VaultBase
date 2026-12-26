import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import {
  parseThemeMode,
  THEME_MODES,
  THEME_STORAGE_KEY,
  ThemeContext,
} from './theme-context';
import type { ResolvedTheme, ThemeMode } from './theme-context';

function readStoredMode(): ThemeMode {
  try {
    if (typeof window === 'undefined') return 'dark';
    return parseThemeMode(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    // localStorage pode lançar em modo privado; cai no tema padrão.
    return 'dark';
  }
}

function storeMode(mode: ThemeMode) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Sem persistência disponível, o tema ainda vale para a sessão atual.
  }
}

function readSystemPrefersLight(): boolean {
  try {
    return typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: light)').matches
      : false;
  } catch {
    return false;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readStoredMode);
  const [systemLight, setSystemLight] = useState<boolean>(readSystemPrefersLight);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (event: MediaQueryListEvent) => setSystemLight(event.matches);
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, []);

  const resolvedTheme: ResolvedTheme =
    theme === 'system'
      ? systemLight
        ? 'light'
        : 'dark'
      : theme === 'hackthebox'
        ? 'dark'
        : theme;

  useEffect(() => {
    // O tema Hack The Box usa tokens próprios; o modo de cor resolvido
    // continua sendo escuro para lógica (canvas, cores de contraste etc.).
    document.documentElement.dataset.theme =
      theme === 'system' ? resolvedTheme : theme;
  }, [resolvedTheme, theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    const valid = THEME_MODES.some((mode) => mode.id === next);
    const mode = valid ? next : 'dark';
    setThemeState(mode);
    storeMode(mode);
  }, []);

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme }),
    [theme, resolvedTheme, setTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
