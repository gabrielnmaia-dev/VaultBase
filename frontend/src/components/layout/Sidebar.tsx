import {
  CircleHelp,
  ArrowDownAZ,
  ArrowUpAZ,
  ChevronsDownUp,
  ChevronsUpDown,
  Database,
  FilePlus,
  Files,
  FolderPlus,
  HardDrive,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Share2,
  Settings,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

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
import { IconButton } from '../ui/IconButton';
import { Menu } from '../ui/Menu';
import { useToast } from '../ui/useToast';
import { DatabasesPanel } from './sidebar/DatabasesPanel';
import { FilesPanel, type FilesSortOrder } from './sidebar/FilesPanel';
import { SearchPanel } from './sidebar/SearchPanel';
import { HelpDialog } from './HelpDialog';
import { NewFolderDialog } from './NewFolderDialog';
import { NewNoteDialog } from './NewNoteDialog';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  route: Route;
}

const TABS: { id: SidebarTab; label: string; icon: React.ReactNode }[] = [
  {
    id: 'files',
    label: 'Arquivos',
    icon: <Files size={16} strokeWidth={1.75} aria-hidden="true" />,
  },
  {
    id: 'search',
    label: 'Busca',
    icon: <Search size={16} strokeWidth={1.75} aria-hidden="true" />,
  },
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
  const [newNoteFolder, setNewNoteFolder] = useState<string | null | undefined>(undefined);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(() => new Set());
  const [sortOrder, setSortOrder] = useState<FilesSortOrder>('asc');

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
      {layout.sidebarCollapsed ? (
        <button
          type="button"
          className="sidebar-collapse-handle desktop-only"
          aria-label="Expandir barra lateral"
          title="Expandir barra lateral"
          onClick={() => updateLayout({ sidebarCollapsed: false })}
        >
          <PanelLeftOpen size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : null}

      <div
        role="tablist"
        aria-label="Seções da barra lateral"
        className="sidebar-tabs"
      >
        {TABS.map((tab) => {
          const selected = layout.sidebarTab === tab.id;
          return (
            <IconButton
              key={tab.id}
              id={`sidebar-tab-${tab.id}`}
              role="tab"
              label={tab.label}
              active={selected}
              aria-selected={selected}
              aria-controls={`sidebar-panel-${tab.id}`}
              icon={tab.icon}
              onClick={() => updateLayout({ sidebarTab: tab.id })}
            />
          );
        })}
        <span className="spacer" />
        <IconButton
          label="Recolher barra lateral"
          icon={<PanelLeftClose size={16} strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => updateLayout({ sidebarCollapsed: true })}
          className="desktop-only"
        />
        <IconButton
          label="Fechar barra lateral"
          icon={<X size={16} strokeWidth={1.75} aria-hidden="true" />}
          onClick={onClose}
          className="mobile-only"
        />
      </div>

      {layout.sidebarTab === 'files' ? (
        <div className="sidebar-actions" aria-label="Ações de arquivos">
          <IconButton
            label="Nova nota"
            icon={<FilePlus size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => setNewNoteFolder(null)}
          />
          <IconButton
            label="Nova pasta"
            icon={<FolderPlus size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => setNewFolderOpen(true)}
          />
          <IconButton
            label={sortOrder === 'asc' ? 'Ordenar de Z a A' : 'Ordenar de A a Z'}
            icon={
              sortOrder === 'asc' ? (
                <ArrowDownAZ size={16} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <ArrowUpAZ size={16} strokeWidth={1.75} aria-hidden="true" />
              )
            }
            onClick={() => setSortOrder((value) => (value === 'asc' ? 'desc' : 'asc'))}
          />
          <IconButton
            label={
              collapsedFolders.size > 0
                ? 'Expandir todas as pastas'
                : 'Recolher todas as pastas'
            }
            icon={
              collapsedFolders.size > 0 ? (
                <ChevronsUpDown size={16} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <ChevronsDownUp size={16} strokeWidth={1.75} aria-hidden="true" />
              )
            }
            onClick={() => {
              setCollapsedFolders((previous) =>
                previous.size > 0 ? new Set() : new Set(['*']),
              );
            }}
          />
          <span className="spacer" />
        </div>
      ) : null}

      <div
        id={`sidebar-panel-${layout.sidebarTab}`}
        role="tabpanel"
        aria-labelledby={`sidebar-tab-${layout.sidebarTab}`}
        className="sidebar-body"
      >
        {layout.sidebarTab === 'files' ? (
          <FilesPanel
            activePath={activePath}
            onNavigate={onClose}
            sortOrder={sortOrder}
            collapsedFolders={collapsedFolders}
            onCollapsedFoldersChange={setCollapsedFolders}
            onCreateNote={(folder) => setNewNoteFolder(folder ?? null)}
          />
        ) : layout.sidebarTab === 'search' ? (
          <SearchPanel onNavigate={onClose} />
        ) : (
          <DatabasesPanel
            activePath={route.name === 'database' ? route.path : null}
            onNavigate={onClose}
          />
        )}
      </div>

      <nav className="sidebar-quick-links" aria-label="Grafos">
        <button
          type="button"
          className="sidebar-quick-link"
          data-active={route.name === 'graph'}
          aria-current={route.name === 'graph' ? 'page' : undefined}
          title="Abrir grafo global"
          onClick={() => {
            openTarget({ kind: 'graph' });
            onClose();
          }}
        >
          <Network size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Grafo global</span>
        </button>
        <button
          type="button"
          className="sidebar-quick-link"
          disabled={route.name !== 'note'}
          title={
            route.name === 'note'
              ? 'Abrir grafo local da nota ativa'
              : 'Abra uma nota para ver o grafo local'
          }
          onClick={() => {
            if (route.name !== 'note') return;
            updateLayout({ rightPanelOpen: true, rightPanelTab: 'graph' });
            onClose();
          }}
        >
          <Share2 size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Grafo local</span>
        </button>
      </nav>

      <footer className="sidebar-footer">
        <div className="vault-menu">
          <Menu
            label={`Vault atual: ${vaultName}`}
            title={vaultPath ?? 'Vault local (navegador)'}
            triggerClassName="vault-trigger"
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
        </div>
        <IconButton
          label="Ajuda"
          icon={<CircleHelp size={16} strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => setHelpOpen(true)}
        />
        <IconButton
          label="Configurações"
          icon={<Settings size={16} strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => {
            openTarget({ kind: 'settings' });
            onClose();
          }}
        />
      </footer>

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
      {newFolderOpen ? (
        <NewFolderDialog onClose={() => setNewFolderOpen(false)} />
      ) : null}
      {newNoteFolder !== undefined ? (
        <NewNoteDialog
          folder={newNoteFolder ?? undefined}
          onClose={() => setNewNoteFolder(undefined)}
        />
      ) : null}
    </aside>
  );
}
