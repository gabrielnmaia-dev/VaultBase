import { CloseIcon, GraphIcon, NoteIcon } from '../../components/icons';
import { navigateHome, navigateToGraph } from '../../app/router';
import type { Route } from '../../app/router';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  route: Route;
}

export function Sidebar({ open, onClose, route }: SidebarProps) {
  return (
    <aside className="sidebar" data-open={open} aria-label="Barra lateral">
      <div className="flex h-12 items-center justify-between gap-2 border-b border-border px-3">
        <button
          type="button"
          onClick={() => {
            navigateHome();
            onClose();
          }}
          className="flex items-center gap-2 rounded-md px-1 py-1 text-left text-sm font-semibold tracking-tight text-fg"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent-soft text-accent">
            <NoteIcon className="text-[15px]" />
          </span>
          VaultBase
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar barra lateral"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg min-[901px]:hidden"
        >
          <CloseIcon />
        </button>
      </div>

      <nav className="flex flex-col gap-1 p-2" aria-label="Navegação">
        <button
          type="button"
          onClick={() => {
            navigateHome();
            onClose();
          }}
          className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] ${
            route.name === 'home'
              ? 'bg-active text-fg'
              : 'text-muted hover:bg-hover hover:text-fg'
          }`}
        >
          <NoteIcon className="text-[15px]" />
          Início
        </button>
        <button
          type="button"
          onClick={() => {
            navigateToGraph(route.name === 'note' ? route.path : undefined);
            onClose();
          }}
          className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] ${
            route.name === 'graph'
              ? 'bg-active text-fg'
              : 'text-muted hover:bg-hover hover:text-fg'
          }`}
        >
          <GraphIcon className="text-[15px]" />
          Grafo global
        </button>
      </nav>

      <div className="mx-3 border-t border-border" />

      <div className="flex-1 overflow-y-auto p-3">
        <p className="text-[11px] font-medium uppercase tracking-wider text-subtle">
          Notas
        </p>
        <p className="mt-2 text-xs text-muted">
          A lista de notas aparece aqui no próximo passo.
        </p>
      </div>
    </aside>
  );
}
