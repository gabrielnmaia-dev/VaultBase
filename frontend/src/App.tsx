import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';

import { AppShell } from './app/AppShell';
import { ErrorBoundary } from './app/ErrorBoundary';
import { navigateToGraph, useRoute } from './app/router';
import { ThemeProvider } from './app/ThemeProvider';
import { GraphIcon } from './components/icons';

function HomePlaceholder() {
  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col items-start justify-center px-6 py-16">
      <h2 className="text-2xl font-semibold tracking-tight text-fg">
        Bem-vindo ao VaultBase
      </h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
        Escolha uma nota na barra lateral para ler. A busca, os backlinks e os grafos
        serão conectados nos próximos passos.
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

function RoutePlaceholder({
  route,
}: {
  route: Exclude<ReturnType<typeof useRoute>, { name: 'home' }>;
}) {
  if (route.name === 'graph') {
    return (
      <div className="p-6">
        <h2 className="text-lg font-semibold">Grafo global</h2>
        <p className="mt-2 text-sm text-muted">O grafo interativo entra no passo 9.</p>
      </div>
    );
  }
  return (
    <div className="p-6">
      <h2 className="text-lg font-semibold">Nota</h2>
      <p className="mt-2 break-all font-mono text-xs text-muted">{route.path}</p>
      <p className="mt-2 text-sm text-muted">A visualização da nota entra no passo 6.</p>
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
              <HomePlaceholder />
            ) : (
              <RoutePlaceholder route={route} />
            )}
          </AppShell>
        </QueryClientProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
