import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { useState } from 'react';
import type { MouseEvent } from 'react';

import { getApiErrorMessage } from '../../../api/errors';
import { notesQueryOptions, tagsQueryOptions } from '../../../api/queryKeys';
import { useSearchNotes } from '../../../features/search/useSearchNotes';
import { baseName } from '../../../lib/file-tree';
import { useTabs } from '../../../tabs/useTabs';

interface SearchPanelProps {
  onNavigate: () => void;
}

/** Aba Busca: busca por título/conteúdo + filtro por tag (sem sair da sidebar). */
export function SearchPanel({ onNavigate }: SearchPanelProps) {
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const { openTarget } = useTabs();
  const tagsQuery = useQuery(tagsQueryOptions());
  const search = useSearchNotes(query, { tag: tag || undefined, delayMs: 200 });
  const trimmed = query.trim();
  const tagNotesQuery = useQuery({
    ...notesQueryOptions(tag || undefined),
    enabled: trimmed.length === 0 && tag.length > 0,
  });

  const openNote = (path: string, newTab: boolean) => {
    openTarget({ kind: 'note', path }, newTab ? { newTab: true } : undefined);
    onNavigate();
  };

  const onResultClick = (path: string) => (event: MouseEvent<HTMLButtonElement>) => {
    if (event.metaKey || event.ctrlKey) {
      event.preventDefault();
      openNote(path, true);
      return;
    }
    openNote(path, false);
  };

  const onResultAux = (path: string) => (event: MouseEvent<HTMLButtonElement>) => {
    if (event.button === 1) {
      event.preventDefault();
      openNote(path, true);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 border-b border-border p-2">
        <div className="relative">
          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-subtle">
            <Search size={14} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar notas…"
            aria-label="Buscar notas"
            className="h-8 w-full rounded-md border border-border bg-surface pl-7 pr-7 text-[13px] text-fg outline-none placeholder:text-subtle focus-visible:border-accent"
          />
          {query ? (
            <button
              type="button"
              aria-label="Limpar busca"
              onClick={() => setQuery('')}
              className="absolute right-1 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-subtle hover:bg-hover hover:text-fg"
            >
              <X size={13} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <select
          aria-label="Filtrar por tag"
          value={tag}
          onChange={(event) => setTag(event.target.value)}
          className="h-8 w-full rounded-md border border-border bg-surface px-2 text-xs text-fg outline-none focus-visible:border-accent"
        >
          <option value="">Todas as tags</option>
          {(tagsQuery.data ?? []).map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {trimmed ? (
          search.status === 'loading' ? (
            <p role="status" className="px-2 py-3 text-xs text-subtle">
              Buscando…
            </p>
          ) : search.status === 'error' ? (
            <div className="rounded-md border border-danger/30 bg-danger-soft p-2.5 text-xs text-danger">
              <p>
                {getApiErrorMessage(search.error, 'Não foi possível buscar as notas.')}
              </p>
              <button
                type="button"
                onClick={search.retry}
                className="mt-2 rounded-md border border-danger/40 px-2 py-1 font-medium hover:bg-danger/10"
              >
                Tentar novamente
              </button>
            </div>
          ) : search.status === 'empty' ? (
            <p className="px-2 py-3 text-xs text-muted">
              Nenhuma nota encontrada para “{search.query}”.
            </p>
          ) : (
            <ul aria-label="Resultados da busca" className="space-y-0.5">
              {search.results.map((hit) => (
                <li key={hit.path}>
                  <button
                    type="button"
                    onClick={onResultClick(hit.path)}
                    onAuxClick={onResultAux(hit.path)}
                    title={hit.path}
                    className="w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-hover"
                  >
                    <span className="block truncate text-[13px] text-fg">
                      {hit.title}
                    </span>
                    {hit.snippet ? (
                      <span className="mt-0.5 line-clamp-2 block text-[11px] leading-snug text-muted">
                        {hit.snippet}
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : tag ? (
          tagNotesQuery.isPending ? (
            <p role="status" className="px-2 py-3 text-xs text-subtle">
              Carregando notas…
            </p>
          ) : tagNotesQuery.isError ? (
            <div className="rounded-md border border-danger/30 bg-danger-soft p-2.5 text-xs text-danger">
              <p>{getApiErrorMessage(tagNotesQuery.error, 'Não foi possível carregar as notas.')}</p>
              <button
                type="button"
                onClick={() => void tagNotesQuery.refetch()}
                className="mt-2 rounded-md border border-danger/40 px-2 py-1 font-medium hover:bg-danger/10"
              >
                Tentar novamente
              </button>
            </div>
          ) : (tagNotesQuery.data ?? []).length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted">
              Nenhuma nota com a tag “{tag}”.
            </p>
          ) : (
            <ul aria-label="Notas com a tag" className="space-y-0.5">
              {(tagNotesQuery.data ?? []).map((note) => (
                <li key={note.path}>
                  <button
                    type="button"
                    onClick={onResultClick(note.path)}
                    onAuxClick={onResultAux(note.path)}
                    title={note.path}
                    className="w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-hover"
                  >
                    <span className="block truncate text-[13px] text-fg">
                      {note.title || baseName(note.path)}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-subtle">
                      {note.path}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : (
          <p className="px-2 py-3 text-xs leading-relaxed text-subtle">
            Digite para buscar por título ou conteúdo. Use o filtro de tag para listar
            notas de uma tag específica.
          </p>
        )}
      </div>
    </div>
  );
}
