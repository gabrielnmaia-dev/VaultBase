import { navigateToGraph } from '../../app/router';
import type { Route } from '../../app/router';
import { GraphIcon, MenuIcon, SearchIcon, WarningIcon } from '../../components/icons';
import { ThemeSelect } from '../../components/ThemeSelect';

interface TopbarProps {
  route: Route;
  onOpenSidebar: () => void;
  onOpenSearch: () => void;
  title: string;
  subtitle?: string;
}

export function Topbar({
  route,
  onOpenSidebar,
  onOpenSearch,
  title,
  subtitle,
}: TopbarProps) {
  const graphActive = route.name === 'graph';
  return (
    <header className="topbar">
      <button
        type="button"
        onClick={onOpenSidebar}
        aria-label="Abrir barra lateral"
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg min-[901px]:hidden"
      >
        <MenuIcon />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {title === 'Erro' ? <WarningIcon className="text-danger" /> : null}
          <h1 className="truncate text-[13px] font-medium text-fg">{title}</h1>
        </div>
        {subtitle ? <p className="truncate text-[11px] text-subtle">{subtitle}</p> : null}
      </div>
      <button
        type="button"
        onClick={onOpenSearch}
        aria-label="Buscar notas (Ctrl+K)"
        title="Buscar notas (Ctrl+K)"
        className="inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-xs text-muted transition-colors hover:border-border-strong hover:text-fg"
      >
        <SearchIcon className="text-[15px]" />
        <span className="hidden sm:inline">Buscar</span>
        <kbd className="hidden rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-subtle min-[901px]:inline">
          Ctrl K
        </kbd>
      </button>
      <button
        type="button"
        onClick={() => navigateToGraph(route.name === 'note' ? route.path : undefined)}
        aria-label="Abrir grafo global"
        title="Grafo global"
        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-hover hover:text-fg ${
          graphActive ? 'bg-active text-accent' : 'text-muted'
        }`}
      >
        <GraphIcon className="text-[17px]" />
      </button>
      <ThemeSelect className="max-[900px]:hidden" />
    </header>
  );
}
