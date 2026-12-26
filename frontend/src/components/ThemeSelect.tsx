import { THEME_PRESETS } from '../app/theme-context';
import type { Theme } from '../app/theme-context';
import { useTheme } from '../app/useTheme';

/** Seletor compacto de preset de tema, usado na barra superior e na lateral. */
export function ThemeSelect({ className = '' }: { className?: string }) {
  const { theme, setTheme } = useTheme();

  return (
    <select
      aria-label="Tema"
      title="Tema"
      value={theme}
      onChange={(event) => setTheme(event.target.value as Theme)}
      className={`h-8 rounded-md border border-border bg-transparent px-2 text-xs text-muted transition-colors hover:border-border-strong hover:text-fg focus-visible:border-accent ${className}`}
    >
      {THEME_PRESETS.map((preset) => (
        <option key={preset.id} value={preset.id}>
          {preset.label}
        </option>
      ))}
    </select>
  );
}
