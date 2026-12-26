import {
  CircleHelp,
  Database,
  Files,
  HardDrive,
  PanelLeftClose,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';

import { useLayout } from '../../app/useLayout';
import type { Route } from '../../app/router';
import { useVaultState } from '../../app/useVaultState';
import { copyText } from '../../lib/clipboard';
import { vaultDisplayName } from '../../lib/vault-key';
import {
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  type SidebarTab,
} from '../../settings/layout';
import { useTabs } from '../../tabs/useTabs';
import { NoteIcon } from '../icons';
import { Menu } from '../ui/Menu';
import { useToast } from '../ui/useToast';
import { DatabasesPanel } from './sidebar/DatabasesPanel';
import { FilesPanel } from './sidebar/FilesPanel';
import { SearchPanel } from './sidebar/SearchPanel';
import { HelpDialog } from './HelpDialog';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  route: Route;
}

const TABS: { id: SidebarTab; label: string; icon: ReactNode }[] = [
  { id: 'files', label: 'Arquivos', icon: <Files size={16} strokeWidth={1.75} aria-hidden="true" /> },
  { id: 'search', label: 'Busca', icon: <Search size={16} strokeWidth={1.75} aria-hidden="true" /> },
  {
    id: 'databases',
    label: 'Databases',
    icon: <Database size={16} strokeWidth={1.75} aria-hidden="true" />,
  },
];

export function Sidebar({ open, onClose, route }: SidebarProps) {
  const { layout, updateLayout } = useLayout();
  const { vaultPath } = useVaultState();
  const { openTarget } = useTabs();
  const { notify } = useToast();
  const [helpOpen, setHelpOpen] = useState(false);
  const [resizing, setResizing] = useState(false);

  const activePath =
    route.name === 'note' || route.name === 'database' ? route.path : null;
  const vaultName = vaultDisplayName(vaultPath);

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = layout.sidebarWidth;
    setResizing(true);
    const onMove = (moveEvent: PointerEvent) => {
      updateLayout({ sidebarWidth: startWidth + (moveEvent.clientX - startX) });
    };
    const onUp = () => {
      setResizing(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const onResizerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      updateLayout({ sidebarWidth: layout.sidebarWidth - 10 });
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      updateLayout({ sidebarWidth: layout.sidebarWidth + 10 });
    }
  };

  return (
    <aside className="sidebar" data-open={open} aria-label="Barra lateral">
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-2.5">
        <div className="flex min-w-0 items-center gap-2 text-[13px] font-semibold tracking-tight text-fg">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
            <NoteIcon size={15} />
          </span>
          <span className="truncate">VaultBase</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Recolher barra lateral"
            title="Recolher barra lateral"
            onClick={() => updateLayout({ sidebarCollapsed: true })}
            className="hidden h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg min-[901px]:inline-flex"
          >
            <PanelLeftClose size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Fechar barra lateral"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg min-[901px]:hidden"
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Seções da barra lateral"
        className="flex shrink-0 items-center gap-0.5 border-b border-border px-1.5 py-1"
      >
        {TABS.map((tab) => {
          const selected = layout.sidebarTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`sidebar-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`sidebar-panel-${tab.id}`}
              title={tab.label}
              onClick={() => updateLayout({ sidebarTab: tab.id })}
              className={`inline-flex h-7 w-8 items-center justify-center rounded-md transition-colors ${
                selected
                  ? 'bg-active text-fg'
                  : 'text-muted hover:bg-hover hover:text-fg'
              }`}
            >
              {tab.icon}
              <span className="sr-only">{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div
        id={`sidebar-panel-${layout.sidebarTab}`}
        role="tabpanel"
        aria-labelledby={`sidebar-tab-${layout.sidebarTab}`}
        className="flex min-h-0 flex-1 flex-col"
      >
        {layout.sidebarTab === 'files' ? (
          <FilesPanel activePath={activePath} onNavigate={onClose} />
        ) : layout.sidebarTab === 'search' ? (
          <SearchPanel onNavigate={onClose} />
        ) : (
          <DatabasesPanel
            activePath={route.name === 'database' ? route.path : null}
            onNavigate={onClose}
          />
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1 border-t border-border p-1.5">
        <Menu
          label={`Vault atual: ${vaultName}`}
          title={vaultPath ?? 'Vault local (navegador)'}
          wrapperClassName="min-w-0 flex-1"
          triggerClassName="flex h-7 w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 text-xs text-muted transition-colors hover:bg-hover hover:text-fg"
          trigger={
            <>
              <HardDrive size={15} strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{vaultName}</span>
            </>
          }
          items={[
            {
              id: 'switch-vault',
              label: 'Trocar vault…',
              disabled: true,
              hint: vaultPath
                ? 'Disponível no aplicativo desktop pelo menu da janela.'
                : 'No modo navegador o caminho da vault não é exposto pela API.',
            },
            {
              id: 'copy-vault-path',
              label: 'Copiar caminho da vault',
              disabled: !vaultPath,
              hint: vaultPath
                ? vaultPath
                : 'No modo navegador a vault é representada pela chave “navegador”.',
              onSelect: () => {
                if (!vaultPath) return;
                void copyText(vaultPath).then((ok) => {
                  notify(
                    ok ? 'Caminho da vault copiado.' : 'Não foi possível copiar o caminho.',
                    ok ? 'success' : 'error',
                  );
                });
              },
            },
          ]}
        />
        <button
          type="button"
          aria-label="Ajuda"
          title="Ajuda"
          onClick={() => setHelpOpen(true)}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg"
        >
          <CircleHelp size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Configurações"
          title="Configurações"
          onClick={() => {
            openTarget({ kind: 'settings' });
            onClose();
          }}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg"
        >
          <Settings size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionar barra lateral"
        aria-valuemin={SIDEBAR_MIN_WIDTH}
        aria-valuemax={SIDEBAR_MAX_WIDTH}
        aria-valuenow={layout.sidebarWidth}
        tabIndex={0}
        data-dragging={resizing}
        onPointerDown={startResize}
        onKeyDown={onResizerKeyDown}
        className="sidebar-resizer"
      />

      {helpOpen ? <HelpDialog onClose={() => setHelpOpen(false)} /> : null}
    </aside>
  );
}
