import { useTheme } from '../app/useTheme';
import { MoonIcon, SunIcon } from './icons';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const nextLabel = theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={nextLabel}
      title={nextLabel}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-hover hover:text-fg ${className}`}
    >
      {theme === 'dark' ? (
        <SunIcon className="text-[17px]" />
      ) : (
        <MoonIcon className="text-[17px]" />
      )}
    </button>
  );
}
