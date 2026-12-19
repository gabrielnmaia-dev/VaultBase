import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';

import { AppShell } from './app/AppShell';
import { ErrorBoundary } from './app/ErrorBoundary';
import { navigateToGraph, useRoute } from './app/router';
import { ThemeProvider } from './app/ThemeProvider';
import { GraphIcon } from './components/icons';
import { DatabasePage } from './features/databases/DatabasePage';
import { DesktopGate } from './features/desktop/DesktopGate';
import { NoteView } from './features/notes/NoteView';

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

function HomeView() {
  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col items-start justify-center px-6 py-16">
      <h2 className="text-2xl font-semibold tracking-tight text-fg">
        Bem-vindo ao VaultBase
      </h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
        Escolha uma nota na barra lateral para ler. Use a busca com Ctrl/Cmd+K para
        encontrar qualquer nota da vault rapidamente.
      </p>
      <button
        type="button"
        onClick={() => navigateToGraph()}
        className="mt-5 inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-fg hover:border-border-strong"
      >
        <GraphIcon className="text-accent" />
        Abrir grafo global
      </button>
    </div>
  );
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

  // Guarda a última nota aberta para destacá-la no grafo mesmo após reload.
  useEffect(() => {
    if (route.name !== 'note') return;
    try {
      window.sessionStorage.setItem(LAST_NOTE_KEY, route.path);
    } catch {
      // sessionStorage pode estar indisponível em modo privado; é só um extra.
    }
  }, [route]);

  const title =
    route.name === 'home'
      ? 'Início'
      : route.name === 'graph'
        ? 'Grafo global'
        : route.name === 'database'
          ? 'Database'
          : 'Nota';
  const subtitle =
    route.name === 'note' || route.name === 'database' ? route.path : undefined;

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <AppShell route={route} title={title} subtitle={subtitle}>
            {route.name === 'home' ? (
              <HomeView />
            ) : route.name === 'note' ? (
              <NoteView path={route.path} />
            ) : route.name === 'database' ? (
              <DatabasePage path={route.path} />
            ) : (
              <Suspense
                fallback={<div className="p-6 text-sm text-muted">Carregando grafo…</div>}
              >
                <GraphPage highlightPath={route.from ?? readLastNote()} />
              </Suspense>
            )}
          </AppShell>
        </QueryClientProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export function App() {
  return <DesktopGate>{(session) => <VaultBaseApp key={session} />}</DesktopGate>;
}
