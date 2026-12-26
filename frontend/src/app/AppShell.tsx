import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

import { CommandPalette, type PaletteMode } from '../features/search/CommandPalette';
import { databasesQueryOptions, notesQueryOptions } from '../api/queryKeys';
import { baseName } from '../lib/file-tree';
import { setWindowTitle } from '../lib/window-title';
import { NavBar } from '../components/layout/NavBar';
import { NewNoteDialog } from '../components/layout/NewNoteDialog';
import { RightPanel } from '../components/layout/RightPanel';
import { Sidebar } from '../components/layout/Sidebar';
import { StatusBar } from '../components/layout/StatusBar';
import { TabBar } from '../components/layout/TabBar';
import type { Route } from './router';
import { useLayout } from './useLayout';
import { useVaultState } from './useVaultState';

interface AppShellProps {
  route: Route;
  children: ReactNode;
}

export function AppShell({ route, children }: AppShellProps) {
  const { layout, updateLayout } = useLayout();
  const { recordRecent } = useVaultState();
  const notesQuery = useQuery(notesQueryOptions());
  const databasesQuery = useQuery(databasesQueryOptions());
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [palette, setPalette] = useState<{ open: boolean; mode: PaletteMode }>({
    open: false,
    mode: 'search',
  });
  const [newNoteOpen, setNewNoteOpen] = useState(false);

  // Registra a nota aberta nos recentes locais da vault (fora da vault).
  useEffect(() => {
    if (route.name === 'note') recordRecent(route.path);
  }, [route, recordRecent]);

  // Título dinâmico: "<nota> — VaultBase" na nota ativa (ou database).
  useEffect(() => {
    let label: string | null = null;
    if (route.name === 'note') {
      label =
        notesQuery.data?.find((note) => note.path === route.path)?.title ??
        baseName(route.path);
    } else if (route.name === 'database') {
      label =
        databasesQuery.data?.find((database) => database.path === route.path)?.name ??
        baseName(route.path);
    } else if (route.name === 'graph') {
      label = 'Grafo';
    } else if (route.name === 'settings') {
      label = 'Configurações';
    }
    void setWindowTitle(label ? `${label} — VaultBase` : 'VaultBase');
  }, [route, notesQuery.data, databasesQuery.data]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && key === 'k') {
        event.preventDefault();
        setPalette({ open: true, mode: 'search' });
      } else if (mod && key === 'o') {
        event.preventDefault();
        setPalette({ open: true, mode: 'open' });
      } else if (mod && (key === 'p' || (event.shiftKey && key === 'p'))) {
        event.preventDefault();
        setPalette({ open: true, mode: 'commands' });
      } else if (mod && key === 'n') {
        event.preventDefault();
        setNewNoteOpen(true);
      } else if (mod && event.key === ',') {
        event.preventDefault();
        updateLayout({});
        window.location.hash = '#/settings';
      } else if (event.key === 'Escape') {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [updateLayout]);

  const shellStyle = {
    // Recolhida, a sidebar continua ocupando uma faixa estreita para o botão
    // de expandir; nunca vira 0px (isso jogava o conteúdo para uma coluna nula).
    '--vb-sidebar-track': layout.sidebarCollapsed
      ? 'var(--vb-sidebar-collapsed-width)'
      : `${layout.sidebarWidth}px`,
    '--vb-right-panel-track': layout.rightPanelOpen
      ? 'var(--vb-right-panel-width)'
      : '0px',
  } as CSSProperties;

  return (
    <div
      className="app-shell"
      data-sidebar-collapsed={layout.sidebarCollapsed}
      data-right-panel={layout.rightPanelOpen}
      style={shellStyle}
    >
      <Sidebar
        open={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
        route={route}
      />
      {mobileSidebarOpen ? (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      ) : null}
      <div className="main-column">
        <TabBar
          onOpenSidebarMobile={() => setMobileSidebarOpen(true)}
          onToggleRightPanel={() =>
            updateLayout({ rightPanelOpen: !layout.rightPanelOpen })
          }
        />
        <NavBar route={route} />
        <main
          className="main-content"
          id="main-content"
          data-page-width={layout.pageWidth}
        >
          {children}
        </main>
        <StatusBar route={route} />
      </div>
      {layout.rightPanelOpen ? <RightPanel route={route} /> : null}
      {palette.open ? (
        <CommandPalette
          open
          mode={palette.mode}
          onOpenChange={(open) => setPalette((prev) => ({ ...prev, open }))}
          onNewNote={() => setNewNoteOpen(true)}
        />
      ) : null}
      {newNoteOpen ? <NewNoteDialog onClose={() => setNewNoteOpen(false)} /> : null}
    </div>
  );
}
