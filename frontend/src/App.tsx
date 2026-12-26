import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';

import { AppShell } from './app/AppShell';
import { ErrorBoundary } from './app/ErrorBoundary';
import { LayoutProvider } from './app/LayoutProvider';
import { SettingsProvider } from './app/SettingsProvider';
import { useRoute } from './app/router';
import { ThemeProvider } from './app/ThemeProvider';
import { VaultStateProvider } from './app/VaultStateProvider';
import { HomeView } from './components/layout/HomeView';
import { ToastProvider } from './components/ui/Toast';
import { DatabasePage } from './features/databases/DatabasePage';
import { DesktopGate } from './features/desktop/DesktopGate';
import { NoteView } from './features/notes/NoteView';
import { SettingsPage } from './features/settings/SettingsPage';
import { TabsProvider } from './tabs/TabsProvider';

// O grafo (força + canvas) só é carregado quando a rota é aberta.
const GraphPage = lazy(() =>
  import('./features/graph/GraphPage').then((module) => ({ default: module.GraphPage })),
);

const LAST_NOTE_KEY = 'vaultbase:last-note';

function readLastNote(): string | null {
  try {
    return window.sessionStorage.getItem(LAST_NOTE_KEY);
  } catch {
    return null;
  }
}

function VaultBaseApp() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Erros de rede/404 devem aparecer rápido com botão de tentar de novo.
            retry: false,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );
  const route = useRoute();

  // Guarda a última nota aberta na sessão para destacá-la no grafo após reload.
  useEffect(() => {
    if (route.name !== 'note') return;
    try {
      window.sessionStorage.setItem(LAST_NOTE_KEY, route.path);
    } catch {
      // sessionStorage pode estar indisponível em modo privado; é só um extra.
    }
  }, [route]);

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <SettingsProvider>
        <QueryClientProvider client={queryClient}>
          <LayoutProvider>
            <VaultStateProvider>
              <TabsProvider route={route}>
                <ToastProvider>
                  <AppShell route={route}>
                    {route.name === 'home' ? (
                      <HomeView />
                    ) : route.name === 'note' ? (
                      <NoteView path={route.path} />
                    ) : route.name === 'database' ? (
                      <DatabasePage path={route.path} />
                    ) : route.name === 'settings' ? (
                      <SettingsPage section={route.section} />
                    ) : (
                      <Suspense
                        fallback={
                          <div className="p-6 text-sm text-muted">Carregando grafo…</div>
                        }
                      >
                        <GraphPage highlightPath={route.from ?? readLastNote()} />
                      </Suspense>
                    )}
                  </AppShell>
                </ToastProvider>
              </TabsProvider>
            </VaultStateProvider>
          </LayoutProvider>
        </QueryClientProvider>
        </SettingsProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export function App() {
  return <DesktopGate>{(session) => <VaultBaseApp key={session} />}</DesktopGate>;
}
