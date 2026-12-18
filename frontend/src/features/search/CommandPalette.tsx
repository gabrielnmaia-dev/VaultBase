import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { getApiErrorMessage } from '../../api/errors';
import { navigateToNote } from '../../app/router';
import { CloseIcon, SearchIcon } from '../../components/icons';
import { useSearchNotes } from './useSearchNotes';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const search = useSearchNotes(query);
  const results = search.results;
  const activeIndex =
    results.length === 0 ? -1 : Math.min(selectedIndex, results.length - 1);

  // O componente é desmontado ao fechar (ver AppShell), então cada abertura
  // começa com query e seleção zeradas sem precisar de efeito de reset.

  const openNote = (path: string) => {
    onOpenChange(false);
    navigateToNote(path);
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex((activeIndex + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex((activeIndex - 1 + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const selected = results[activeIndex];
      if (selected) openNote(selected.path);
    }
  };

  // Mantém o item ativo visível quando navegando pelo teclado.
  useEffect(() => {
    if (activeIndex < 0) return;
    const activeElement = listRef.current?.querySelector<HTMLElement>(
      `[data-result-index="${activeIndex}"]`,
    );
    activeElement?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[12vh] z-50 w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-border-strong bg-surface text-fg shadow-[var(--vb-shadow)]"
        >
          <Dialog.Title className="sr-only">Buscar notas</Dialog.Title>

          <div className="flex items-center gap-2.5 border-b border-border px-3.5">
            <SearchIcon className="shrink-0 text-[17px] text-subtle" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelectedIndex(0);
              }}
              onKeyDown={onInputKeyDown}
              placeholder="Buscar notas…"
              aria-label="Buscar notas"
              aria-controls="command-palette-results"
              aria-activedescendant={
                activeIndex >= 0 ? `search-result-${activeIndex}` : undefined
              }
              className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-subtle"
            />
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Fechar busca"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-subtle hover:bg-hover hover:text-fg"
            >
              <CloseIcon />
            </button>
          </div>

          <div
            ref={listRef}
            id="command-palette-results"
            role="listbox"
            aria-label="Resultados da busca"
            className="max-h-[60vh] overflow-y-auto p-2"
          >
            {search.status === 'idle' ? (
              <p className="px-2 py-6 text-center text-xs text-muted">
                Digite para buscar em título e conteúdo. Use ↑ ↓ para navegar e Enter para
                abrir.
              </p>
            ) : null}

            {search.status === 'loading' ? (
              <p role="status" className="px-2 py-6 text-center text-xs text-muted">
                Buscando…
              </p>
            ) : null}

            {search.status === 'empty' ? (
              <p className="px-2 py-6 text-center text-xs text-muted">
                Nenhuma nota encontrada para “{search.query}”.
              </p>
            ) : null}

            {search.status === 'error' ? (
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

            {search.status === 'success'
              ? results.map((hit, index) => (
                  <button
                    key={`${hit.path}-${index}`}
                    id={`search-result-${index}`}
                    data-result-index={index}
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    onMouseEnter={() => setSelectedIndex(index)}
                    onClick={() => openNote(hit.path)}
                    className={`block w-full rounded-lg px-3 py-2 text-left transition-colors ${
                      index === activeIndex ? 'bg-active' : 'hover:bg-hover'
                    }`}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-[13px] font-medium text-fg">
                        {hit.title}
                      </span>
                      <span className="shrink-0 truncate font-mono text-[11px] text-subtle">
                        {hit.path}
                      </span>
                    </span>
                    {/* Snippet é texto puro da API: nunca usar HTML/Markdown aqui. */}
                    {hit.snippet ? (
                      <span className="mt-0.5 line-clamp-2 block text-xs text-muted">
                        {hit.snippet}
                      </span>
                    ) : null}
                  </button>
                ))
              : null}
          </div>

          <div className="flex items-center justify-between border-t border-border px-3.5 py-2 text-[11px] text-subtle">
            <span>↑ ↓ navegar</span>
            <span>Enter abrir · Esc fechar</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
