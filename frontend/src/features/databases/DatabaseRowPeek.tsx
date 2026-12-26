import { useQuery } from '@tanstack/react-query';
import { Maximize2, X } from 'lucide-react';
import { useEffect } from 'react';

import { noteQueryOptions, notesQueryOptions } from '../../api/queryKeys';
import { IconButton } from '../../components/ui/IconButton';
import { NoteMarkdown } from '../notes/NoteMarkdown';

interface DatabaseRowPeekProps {
  path: string;
  onClose: () => void;
  onOpenFull: (path: string) => void;
}

/** Painel lateral ("peek") com o conteúdo da nota de uma linha da database. */
export function DatabaseRowPeek({ path, onClose, onOpenFull }: DatabaseRowPeekProps) {
  const noteQuery = useQuery(noteQueryOptions(path));
  const notesQuery = useQuery(notesQueryOptions());

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const note = noteQuery.data;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/40" role="presentation">
      <button
        type="button"
        aria-label="Fechar detalhes da linha"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      <aside
        aria-label="Detalhes da linha"
        className="relative flex h-full w-[min(440px,100vw)] flex-col border-l border-border bg-panel shadow-2xl"
      >
        <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border pl-3 pr-1.5">
          <span className="truncate font-mono text-[11px] text-subtle">{path}</span>
          <div className="flex shrink-0 items-center gap-0.5">
            <IconButton
              label="Abrir em tela cheia"
              icon={<Maximize2 size={15} strokeWidth={1.75} aria-hidden="true" />}
              onClick={() => onOpenFull(path)}
            />
            <IconButton
              label="Fechar detalhes da linha"
              icon={<X size={15} strokeWidth={1.75} aria-hidden="true" />}
              onClick={onClose}
            />
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {noteQuery.isPending ? (
            <p role="status" className="text-xs text-muted">
              Carregando nota…
            </p>
          ) : noteQuery.isError ? (
            <p role="alert" className="text-xs text-danger">
              Não foi possível abrir a nota desta linha.
            </p>
          ) : note ? (
            <>
              <h2 className="text-xl font-semibold tracking-tight text-fg">{note.title}</h2>
              {note.tags.length > 0 ? (
                <ul className="mt-2 flex flex-wrap gap-1" aria-label="Tags da nota">
                  {note.tags.map((tag) => (
                    <li
                      key={tag}
                      className="rounded-full bg-tag-bg px-2 py-0.5 text-[11px] text-tag-fg"
                    >
                      {tag}
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="note-editor mt-4">
                <NoteMarkdown body={note.body} notes={notesQuery.data ?? []} />
              </div>
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
