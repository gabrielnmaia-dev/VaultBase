import * as Dialog from '@radix-ui/react-dialog';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FilePlus,
  FileText,
  HardDrive,
  Moon,
  Network,
  RefreshCw,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

import { rebuildIndex } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { notesQueryOptions } from '../../api/queryKeys';
import { navigateToNote } from '../../app/router';
import { ThemeContext } from '../../app/theme-context';
import { TabsContext } from '../../tabs/tabs-context';
import { Kbd } from '../../components/ui/Kbd';
import { ToastContext } from '../../components/ui/toast-context';
import { useSearchNotes } from './useSearchNotes';

export type PaletteMode = 'search' | 'open' | 'commands';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode?: PaletteMode;
  onNewNote?: () => void;
}

interface PaletteItem {
  id: string;
  title: string;
  subtitle?: string;
  snippet?: string;
  icon: ReactNode;
  run: () => void;
}

const noop = () => {};

const PLACEHOLDERS: Record<PaletteMode, string> = {
  search: 'Buscar notas…',
  open: 'Abrir nota…',
  commands: 'Digite um comando…',
};

export function CommandPalette({
  open,
  onOpenChange,
  mode = 'search',
  onNewNote,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const search = useSearchNotes(mode === 'search' ? query : '');
  const notesQuery = useQuery({ ...notesQueryOptions(), enabled: open && mode === 'open' });
  const themeContext = useContext(ThemeContext);
  const resolvedTheme = themeContext?.resolvedTheme ?? 'dark';
  const setTheme = themeContext?.setTheme ?? noop;
  const tabsContext = useContext(TabsContext);
  const openTarget = tabsContext?.openTarget ?? noop;
  const toastContext = useContext(ToastContext);
  const notify = toastContext?.notify ?? noop;
  const queryClient = useQueryClient();

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  const openNote = useCallback(
    (path: string) => {
      close();
      navigateToNote(path);
    },
    [close],
  );

  const commandItems = useMemo<PaletteItem[]>(() => {
    const actions: PaletteItem[] = [
      {
        id: 'new-note',
        title: 'Nova nota',
        subtitle: 'Ctrl/Cmd+N',
        icon: <FilePlus size={15} strokeWidth={1.75} aria-hidden="true" />,
        run: () => {
          close();
          onNewNote?.();
        },
      },
      {
        id: 'open-graph',
        title: 'Abrir grafo',
        icon: <Network size={15} strokeWidth={1.75} aria-hidden="true" />,
        run: () => {
          close();
          openTarget({ kind: 'graph' });
        },
      },
      {
        id: 'toggle-theme',
        title: resolvedTheme === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro',
        icon:
          resolvedTheme === 'dark' ? (
            <Sun size={15} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Moon size={15} strokeWidth={1.75} aria-hidden="true" />
          ),
        run: () => {
          setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
          close();
          notify(
            resolvedTheme === 'dark' ? 'Tema claro aplicado.' : 'Tema escuro aplicado.',
            'success',
          );
        },
      },
      {
        id: 'reindex',
        title: 'Reindexar vault',
        icon: <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />,
        run: () => {
          close();
          void rebuildIndex()
            .then(async () => {
              await queryClient.invalidateQueries({ queryKey: ['notes'] });
              await queryClient.invalidateQueries({ queryKey: ['tags'] });
              await queryClient.invalidateQueries({ queryKey: ['graph'] });
              await queryClient.invalidateQueries({ queryKey: ['index-status'] });
              notify('Índice reconstruído.', 'success');
            })
            .catch((error: unknown) => {
              notify(getApiErrorMessage(error, 'Não foi possível reindexar.'), 'error');
            });
        },
      },
      {
        id: 'settings',
        title: 'Abrir configurações',
        subtitle: 'Ctrl/Cmd+,',
        icon: <Settings size={15} strokeWidth={1.75} aria-hidden="true" />,
        run: () => {
          close();
          openTarget({ kind: 'settings' });
        },
      },
      {
        id: 'switch-vault',
        title: 'Trocar vault…',
        subtitle: 'Aplicativo desktop',
        icon: <HardDrive size={15} strokeWidth={1.75} aria-hidden="true" />,
        run: () => {
          close();
          window.dispatchEvent(new CustomEvent('vaultbase:open-vault'));
          notify('No aplicativo desktop use Arquivo → Abrir outra vault.', 'info');
        },
      },
    ];
    const term = query.trim().toLocaleLowerCase('pt-BR');
    if (!term) return actions;
    return actions.filter((item) =>
      `${item.title} ${item.subtitle ?? ''}`.toLocaleLowerCase('pt-BR').includes(term),
    );
  }, [close, notify, onNewNote, openTarget, query, queryClient, resolvedTheme, setTheme]);

  const openItems = useMemo<PaletteItem[]>(() => {
    const term = query.trim().toLocaleLowerCase('pt-BR');
    const notes = notesQuery.data ?? [];
    return notes
      .filter(
        (note) =>
          !term ||
          note.title.toLocaleLowerCase('pt-BR').includes(term) ||
          note.path.toLocaleLowerCase('pt-BR').includes(term),
      )
      .slice(0, 50)
      .map((note) => ({
        id: note.path,
        title: note.title,
        subtitle: note.path,
        icon: <FileText size={15} strokeWidth={1.75} aria-hidden="true" />,
        run: () => openNote(note.path),
      }));
  }, [notesQuery.data, openNote, query]);

  const searchItems = useMemo<PaletteItem[]>(
    () =>
      search.results.map((hit) => ({
        id: hit.path,
        title: hit.title,
        subtitle: hit.path,
        snippet: hit.snippet,
        icon: <FileText size={15} strokeWidth={1.75} aria-hidden="true" />,
        run: () => openNote(hit.path),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [search.results],
  );

  const items =
    mode === 'commands' ? commandItems : mode === 'open' ? openItems : searchItems;
  const activeIndex = items.length === 0 ? -1 : Math.min(selectedIndex, items.length - 1);

  useEffect(() => {
    if (activeIndex < 0) return;
    const activeElement = listRef.current?.querySelector<HTMLElement>(
      `[data-result-index="${activeIndex}"]`,
    );
    activeElement?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (items.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex((activeIndex + 1) % items.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex((activeIndex - 1 + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      items[activeIndex]?.run();
    }
  };

  const nothingFound =
    mode === 'search'
      ? search.status === 'empty'
      : mode === 'open'
        ? !notesQuery.isPending && items.length === 0
        : items.length === 0;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          data-palette-mode={mode}
          className="fixed left-1/2 top-[12vh] z-50 w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-border-strong bg-surface text-fg shadow-[var(--vb-shadow)]"
        >
          <Dialog.Title className="sr-only">
            {mode === 'commands' ? 'Paleta de comandos' : 'Buscar notas'}
          </Dialog.Title>

          <div className="flex items-center gap-2.5 border-b border-border px-3.5">
            {mode === 'commands' ? (
              <span className="text-subtle" aria-hidden="true">
                ⌘
              </span>
            ) : (
              <Search size={16} strokeWidth={1.75} className="shrink-0 text-subtle" aria-hidden="true" />
            )}
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelectedIndex(0);
              }}
              onKeyDown={onInputKeyDown}
              placeholder={PLACEHOLDERS[mode]}
              aria-label={mode === 'search' ? 'Buscar notas' : PLACEHOLDERS[mode]}
              aria-controls="command-palette-results"
              aria-activedescendant={
                activeIndex >= 0 ? `search-result-${activeIndex}` : undefined
              }
              className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-subtle"
            />
            <button
              type="button"
              onClick={close}
              aria-label="Fechar paleta"
              className="icon-button"
            >
              ×
            </button>
          </div>

          <div
            ref={listRef}
            id="command-palette-results"
            role="listbox"
            aria-label={mode === 'commands' ? 'Comandos' : 'Resultados da busca'}
            className="max-h-[60vh] overflow-y-auto p-2"
          >
            {mode === 'search' && search.status === 'idle' ? (
              <p className="px-2 py-6 text-center text-xs text-muted">
                Digite para buscar em título e conteúdo. Use ↑ ↓ para navegar e Enter para
                abrir.
              </p>
            ) : null}

            {((mode === 'search' && search.status === 'loading') ||
              (mode === 'open' && notesQuery.isPending)) ? (
              <p role="status" className="px-2 py-6 text-center text-xs text-muted">
                Buscando…
              </p>
            ) : null}

            {mode === 'search' && search.status === 'error' ? (
              <div
                role="alert"
                className="mx-2 my-3 rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger"
              >
                <p>{getApiErrorMessage(search.error, 'Não foi possível buscar.')}</p>
                <button
                  type="button"
                  onClick={search.retry}
                  className="mt-2 rounded-md border border-danger/40 px-2 py-1 font-medium hover:bg-danger/10"
                >
                  Tentar novamente
                </button>
              </div>
            ) : null}

            {nothingFound &&
            !(mode === 'search' && search.status === 'idle') &&
            !(mode === 'open' && notesQuery.isPending) ? (
              <p className="px-2 py-6 text-center text-xs text-muted">
                {mode === 'commands'
                  ? `Nenhum comando para “${query}”.`
                  : `Nenhuma nota encontrada para “${query}”.`}
              </p>
            ) : null}

            {items.map((item, index) => (
              <button
                key={item.id}
                id={`search-result-${index}`}
                data-result-index={index}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                onMouseEnter={() => setSelectedIndex(index)}
                onClick={item.run}
                className={`flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left transition-colors ${
                  index === activeIndex ? 'bg-active' : 'hover:bg-hover'
                }`}
              >
                <span className="mt-0.5 shrink-0 text-subtle">{item.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[13px] font-medium text-fg">
                      {item.title}
                    </span>
                    {item.subtitle ? (
                      <span className="shrink-0 truncate font-mono text-[11px] text-subtle">
                        {item.subtitle}
                      </span>
                    ) : null}
                  </span>
                  {item.snippet ? (
                    <span className="mt-0.5 line-clamp-2 block text-xs text-muted">
                      {item.snippet}
                    </span>
                  ) : null}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-border px-3.5 py-2 text-[11px] text-subtle">
            <span className="inline-flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              navegar
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Kbd>Enter</Kbd> abrir · <Kbd>Esc</Kbd> fechar
            </span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
