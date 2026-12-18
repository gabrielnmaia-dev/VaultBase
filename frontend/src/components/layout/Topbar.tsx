import { GraphIcon, MenuIcon, WarningIcon } from '../../components/icons';
import { ThemeToggle } from '../../components/ThemeToggle';
import { navigateToGraph } from '../../app/router';
import type { Route } from '../../app/router';

interface TopbarProps {
  route: Route;
  onOpenSidebar: () => void;
  title: string;
  subtitle?: string;
}

export function Topbar({ route, onOpenSidebar, title, subtitle }: TopbarProps) {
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
        onClick={() => navigateToGraph(route.name === 'note' ? route.path : undefined)}
        aria-label="Abrir grafo global"
        title="Grafo global"
        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-hover hover:text-fg ${
          graphActive ? 'bg-active text-accent' : 'text-muted'
        }`}
      >
        <GraphIcon className="text-[17px]" />
      </button>
      <ThemeToggle className="max-[900px]:hidden" />
    </header>
  );
}
