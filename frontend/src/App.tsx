import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';

import { AppShell } from './app/AppShell';
import { ErrorBoundary } from './app/ErrorBoundary';
import { navigateToGraph, useRoute } from './app/router';
import { ThemeProvider } from './app/ThemeProvider';
import { GraphIcon } from './components/icons';
import { NoteView } from './features/notes/NoteView';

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

function GraphViewPlaceholder() {
  return (
    <div className="p-6">
      <h2 className="text-lg font-semibold">Grafo global</h2>
      <p className="mt-2 text-sm text-muted">O grafo interativo entra no passo 9.</p>
    </div>
  );
}

export function App() {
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

  const title =
    route.name === 'home' ? 'Início' : route.name === 'graph' ? 'Grafo global' : 'Nota';
  const subtitle = route.name === 'note' ? route.path : undefined;

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <AppShell route={route} title={title} subtitle={subtitle}>
            {route.name === 'home' ? (
              <HomeView />
            ) : route.name === 'note' ? (
              <NoteView path={route.path} />
            ) : (
              <GraphViewPlaceholder />
            )}
          </AppShell>
        </QueryClientProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
