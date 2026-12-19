import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import type { Route } from '../app/router';
import { RightPanel } from '../components/layout/RightPanel';
import { Sidebar } from '../components/layout/Sidebar';
import { Topbar } from '../components/layout/Topbar';
import { CommandPalette } from '../features/search/CommandPalette';

interface AppShellProps {
  route: Route;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function AppShell({ route, title, subtitle, children }: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
      } else if (event.key === 'Escape') {
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const hasContextPanel = route.name === 'note';

  return (
    <div className="app-shell" data-has-panel={hasContextPanel}>
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} route={route} />
      {sidebarOpen ? (
        <div
          className="sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      ) : null}
      <div className="main-column">
        <Topbar
          route={route}
          onOpenSidebar={() => setSidebarOpen(true)}
          onOpenSearch={() => setPaletteOpen(true)}
          title={title}
          subtitle={subtitle}
        />
        <main className="main-content" id="main-content">
          {children}
        </main>
      </div>
      {hasContextPanel ? <RightPanel route={route} /> : null}
      {paletteOpen ? <CommandPalette open onOpenChange={setPaletteOpen} /> : null}
    </div>
  );
}
