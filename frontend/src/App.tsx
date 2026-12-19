import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';

import { getApiErrorMessage } from './api/errors';
import { notesQueryOptions } from './api/queryKeys';
import { AppShell } from './app/AppShell';
import { ErrorBoundary } from './app/ErrorBoundary';
import { navigateToGraph, navigateToNote, useRoute } from './app/router';
import { ThemeProvider } from './app/ThemeProvider';
import { BrandLogo } from './components/BrandLogo';
import { GraphIcon } from './components/icons';
import { DatabasePage } from './features/databases/DatabasePage';
import { DesktopGate } from './features/desktop/DesktopGate';
import { CreateNoteButton } from './features/notes/CreateNoteButton';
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
  const notesQuery = useQuery(notesQueryOptions());
  const recentNotes = [...(notesQuery.data ?? [])]
    .sort((a, b) => b.updated_at - a.updated_at)
    .slice(0, 5);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-5 py-9">
      <section className="note-block">
        <BrandLogo size="lg" className="mb-4" />
        <h2 className="text-2xl font-semibold tracking-tight text-fg">
          Bem-vindo ao VaultBase
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
          Suas notas são arquivos Markdown locais. Crie uma nota nova, escolha uma
          existente na barra lateral ou use a busca para chegar rápido ao conteúdo.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <CreateNoteButton />
          <button
            type="button"
            onClick={() => navigateToGraph()}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-fg hover:border-border-strong hover:bg-hover"
          >
            <GraphIcon className="text-accent" />
            Abrir grafo global
          </button>
        </div>
        <p className="mt-3 text-[11px] text-subtle">
          Dica: Ctrl/Cmd+K abre a busca em qualquer tela.
        </p>
      </section>

      <section className="note-block" aria-labelledby="recent-notes-heading">
        <div className="note-block-header">
          <div>
            <h2 id="recent-notes-heading" className="note-block-title">
              Notas recentes
            </h2>
            <p className="note-block-subtitle">
              Atalho para as últimas notas atualizadas na vault.
            </p>
          </div>
        </div>

        {notesQuery.isPending ? (
          <p role="status" className="text-xs text-muted">
            Carregando notas…
          </p>
        ) : notesQuery.isError ? (
          <div
            role="alert"
            className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger"
          >
            <p>
              {getApiErrorMessage(
                notesQuery.error,
                'Não foi possível carregar as notas.',
              )}
            </p>
            <button
              type="button"
              onClick={() => void notesQuery.refetch()}
              className="mt-2 rounded-md border border-danger/40 px-2 py-1 font-medium hover:bg-danger/10"
            >
              Tentar novamente
            </button>
          </div>
        ) : recentNotes.length === 0 ? (
          <p className="text-xs text-muted">
            Nenhuma nota na vault ainda. Use “Nova nota” para criar a primeira.
          </p>
        ) : (
          <ul className="space-y-1" aria-label="Notas recentes">
            {recentNotes.map((note) => (
              <li key={note.path}>
                <button
                  type="button"
                  onClick={() => navigateToNote(note.path)}
                  className="flex w-full flex-wrap items-baseline justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-hover"
                >
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg">
                    {note.title}
                  </span>
                  <span className="truncate font-mono text-[11px] text-subtle">
                    {note.path}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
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
              <NoteView key={route.path} path={route.path} />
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
