import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

import { CommandPalette } from '../features/search/CommandPalette';
import { NavBar } from '../components/layout/NavBar';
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
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Registra a nota aberta nos recentes locais da vault (fora da vault).
  useEffect(() => {
    if (route.name === 'note') recordRecent(route.path);
  }, [route, recordRecent]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
      } else if (event.key === 'Escape') {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const shellStyle = {
    '--vb-sidebar-track': layout.sidebarCollapsed ? '0px' : `${layout.sidebarWidth}px`,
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
          onToggleSidebarDesktop={() =>
            updateLayout({ sidebarCollapsed: !layout.sidebarCollapsed })
          }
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
      {paletteOpen ? <CommandPalette open onOpenChange={setPaletteOpen} /> : null}
    </div>
  );
}
