import { THEME_MODES } from '../app/theme-context';
import type { ThemeMode } from '../app/theme-context';
import { useTheme } from '../app/useTheme';

/** Seletor de modo de cor (Escuro/Claro/Sistema). */
export function ThemeSelect({ className = '' }: { className?: string }) {
  const { theme, setTheme } = useTheme();

  return (
    <select
      aria-label="Tema"
      title="Tema"
      value={theme}
      onChange={(event) => setTheme(event.target.value as ThemeMode)}
      className={`h-8 rounded-md border border-border bg-surface px-2 text-xs text-fg transition-colors hover:border-border-strong focus-visible:border-accent ${className}`}
    >
      {THEME_MODES.map((mode) => (
        <option key={mode.id} value={mode.id}>
          {mode.label}
        </option>
      ))}
    </select>
  );
}
