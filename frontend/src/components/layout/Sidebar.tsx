import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { rebuildIndex } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import {
  databasesQueryOptions,
  notesQueryOptions,
  tagsQueryOptions,
} from '../../api/queryKeys';
import {
  navigateHome,
  navigateToDatabase,
  navigateToGraph,
  navigateToNote,
} from '../../app/router';
import type { Route } from '../../app/router';
import { BrandLogo } from '../../components/BrandLogo';
import {
  CloseIcon,
  DatabaseIcon,
  GraphIcon,
  HomeIcon,
  PlusIcon,
  RefreshIcon,
  WarningIcon,
} from '../../components/icons';
import { ThemeToggle } from '../../components/ThemeToggle';
import { CreateDatabaseDialog } from '../../features/databases/CreateDatabaseDialog';
import { CreateNoteButton } from '../../features/notes/CreateNoteButton';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  route: Route;
}

export function Sidebar({ open, onClose, route }: SidebarProps) {
  const [tag, setTag] = useState('');
  const [createDbOpen, setCreateDbOpen] = useState(false);
  const [rebuildMessage, setRebuildMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const queryClient = useQueryClient();

  const tagsQuery = useQuery(tagsQueryOptions());
  const notesQuery = useQuery(notesQueryOptions(tag || undefined));
  const databasesQuery = useQuery(databasesQueryOptions());

  const rebuild = useMutation({
    mutationFn: rebuildIndex,
    onSuccess: async (result) => {
      // O rebuild pode mudar notas, tags, links, busca e grafos; invalidar tudo
      // evita esquecer alguma query derivada.
      await queryClient.invalidateQueries();
      setRebuildMessage({
        kind: 'success',
        text: `Índice atualizado (${result.status}).`,
      });
    },
    onError: (error) => {
      setRebuildMessage({
        kind: 'error',
        text: `Falha ao reindexar: ${getApiErrorMessage(error)}`,
      });
    },
  });

  const onRebuild = () => {
    setRebuildMessage(null);
    rebuild.mutate();
  };

  return (
    <aside className="sidebar" data-open={open} aria-label="Barra lateral">
      <div className="flex h-12 items-center justify-between gap-2 border-b border-border px-3">
        <BrandLogo />
        <div className="flex items-center gap-1">
          <ThemeToggle className="min-[901px]:hidden" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar barra lateral"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg min-[901px]:hidden"
          >
            <CloseIcon />
          </button>
        </div>
      </div>

      <nav
        aria-label="Navegação principal"
        className="grid grid-cols-2 gap-1.5 border-b border-border p-3"
      >
        <button
          type="button"
          onClick={() => {
            navigateHome();
            onClose();
          }}
          aria-current={route.name === 'home' ? 'page' : undefined}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
            route.name === 'home'
              ? 'bg-active text-fg'
              : 'text-muted hover:bg-hover hover:text-fg'
          }`}
        >
          <HomeIcon />
          Início
        </button>
        <button
          type="button"
          onClick={() => {
            navigateToGraph(route.name === 'note' ? route.path : undefined);
            onClose();
          }}
          aria-current={route.name === 'graph' ? 'page' : undefined}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
            route.name === 'graph'
              ? 'bg-active text-fg'
              : 'text-muted hover:bg-hover hover:text-fg'
          }`}
        >
          <GraphIcon />
          Grafo
        </button>
      </nav>

      <div className="border-b border-border p-3">
        <CreateNoteButton className="w-full" />
      </div>

      <div className="space-y-2 border-b border-border p-3">
        <div>
          <label
            htmlFor="sidebar-tag-filter"
            className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle"
          >
            Filtrar notas por tag
          </label>
          <select
            id="sidebar-tag-filter"
            value={tag}
            onChange={(event) => setTag(event.target.value)}
            className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[13px] text-fg outline-none focus-visible:border-accent"
          >
            <option value="">Todas as tags</option>
            {(tagsQuery.data ?? []).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onRebuild}
          disabled={rebuild.isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-muted transition-colors hover:border-border-strong hover:bg-hover hover:text-fg disabled:opacity-60"
        >
          <RefreshIcon
            className={`text-[15px] ${rebuild.isPending ? 'animate-spin' : ''}`}
          />
          {rebuild.isPending ? 'Reindexando…' : 'Reindexar vault'}
        </button>

        {rebuildMessage ? (
          <p
            role="status"
            aria-live="polite"
            className={`text-xs ${
              rebuildMessage.kind === 'success' ? 'text-success' : 'text-danger'
            }`}
          >
            {rebuildMessage.text}
          </p>
        ) : null}
      </div>

      <div className="border-b border-border px-2 py-2">
        <div className="flex items-center justify-between px-1 pb-1.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-subtle">
            Databases
          </span>
          <button
            type="button"
            aria-label="Criar database"
            onClick={() => setCreateDbOpen(true)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted hover:bg-hover hover:text-fg"
          >
            <PlusIcon className="text-[13px]" />
            Nova
          </button>
        </div>

        {databasesQuery.data && databasesQuery.data.length > 0 ? (
          <ul className="space-y-0.5" aria-label="Lista de databases">
            {databasesQuery.data.map((db) => {
              const active = route.name === 'database' && route.path === db.path;
              return (
                <li key={db.path}>
                  <button
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      navigateToDatabase(db.path);
                      onClose();
                    }}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors ${
                      active
                        ? 'bg-active text-fg'
                        : 'text-muted hover:bg-hover hover:text-fg'
                    }`}
                  >
                    <DatabaseIcon className="shrink-0 text-[13px] text-subtle" />
                    <span className="min-w-0 flex-1 truncate font-medium">{db.name}</span>
                    {db.has_errors ? (
                      <WarningIcon
                        className="shrink-0 text-[13px] text-danger"
                        aria-label="Database com problemas"
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-1 py-1 text-xs text-subtle">Nenhuma database.</p>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-3 pb-1.5 pt-3">
          <span className="text-[11px] font-medium uppercase tracking-wider text-subtle">
            Notas
          </span>
          {notesQuery.data ? (
            <span className="text-[11px] tabular-nums text-subtle">
              {notesQuery.data.length}
            </span>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {notesQuery.isPending ? (
            <div className="space-y-2 p-1" aria-label="Carregando notas">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="animate-pulse rounded-lg bg-hover p-2">
                  <div className="h-3 w-2/3 rounded bg-border" />
                  <div className="mt-1.5 h-2.5 w-1/2 rounded bg-border/70" />
                </div>
              ))}
            </div>
          ) : notesQuery.isError ? (
            <div className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger">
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
          ) : notesQuery.data.length === 0 ? (
            <p className="px-1 py-2 text-xs text-muted">
              {tag
                ? `Nenhuma nota com a tag “${tag}”.`
                : 'Nenhuma nota ainda. Crie uma em “Nova nota” ou reindexe a vault.'}
            </p>
          ) : (
            <ul className="space-y-0.5" aria-label="Lista de notas">
              {notesQuery.data.map((note) => {
                const active = route.name === 'note' && route.path === note.path;
                return (
                  <li key={note.path}>
                    <button
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => {
                        navigateToNote(note.path);
                        onClose();
                      }}
                      className={`w-full rounded-lg px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'bg-active text-fg'
                          : 'text-muted hover:bg-hover hover:text-fg'
                      }`}
                    >
                      <span className="block truncate text-[13px] font-medium">
                        {note.title}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[11px] text-subtle">
                        {note.path}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {createDbOpen ? <CreateDatabaseDialog open onOpenChange={setCreateDbOpen} /> : null}
    </aside>
  );
}
