import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { getApiErrorMessage } from '../../api/errors';
import { noteQueryOptions, notesQueryOptions } from '../../api/queryKeys';
import { ArrowLeftIcon } from '../../components/icons';
import { navigateHome } from '../../app/router';
import { NoteEditor } from './NoteEditor';
import { NoteMarkdown } from './NoteMarkdown';

function NoteSkeleton() {
  return (
    <div className="note-container" aria-label="Carregando nota">
      <div className="animate-pulse space-y-4">
        <div className="h-8 w-2/3 rounded-lg bg-hover" />
        <div className="flex gap-2">
          <div className="h-5 w-14 rounded-full bg-hover" />
          <div className="h-5 w-20 rounded-full bg-hover" />
        </div>
        <div className="h-4 w-full rounded bg-hover" />
        <div className="h-4 w-11/12 rounded bg-hover" />
        <div className="h-4 w-4/5 rounded bg-hover" />
      </div>
    </div>
  );
}

export function NoteView({ path }: { path: string }) {
  const noteQuery = useQuery(noteQueryOptions(path));
  // A lista completa resolve wikilinks no cliente enquanto a API não devolve
  // o caminho resolvido de cada link (ver docs/BACKEND_GAPS.md).
  const notesQuery = useQuery(notesQueryOptions());
  const [isEditing, setIsEditing] = useState(false);

  if (noteQuery.isPending) return <NoteSkeleton />;

  if (noteQuery.isError) {
    const message = getApiErrorMessage(noteQuery.error, 'Não foi possível abrir a nota.');
    return (
      <div className="note-container">
        <div
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger"
        >
          <p className="font-medium">{message}</p>
          {path ? (
            <p className="mt-1 break-all font-mono text-xs text-muted">{path}</p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void noteQuery.refetch()}
              className="rounded-lg border border-danger/40 px-2.5 py-1 text-xs font-medium hover:bg-danger/10"
            >
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={() => navigateHome()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-fg hover:bg-hover"
            >
              <ArrowLeftIcon />
              Início
            </button>
          </div>
        </div>
      </div>
    );
  }

  const note = noteQuery.data;

  async function handleSave() {
    setIsEditing(false);
    void noteQuery.refetch();
  }

  return (
    <article className="note-container">
      {isEditing ? (
        <NoteEditor
          path={note.path}
          title={note.title}
          body={note.body}
          version={note.version}
          tags={note.tags}
          onSave={handleSave}
          onCancel={() => setIsEditing(false)}
        />
      ) : (
        <>
          <header className="mb-7 border-b border-border pb-5 flex items-center justify-between">
            <div>
              <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-fg">
                {note.title}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle">
                <span className="break-all font-mono">{note.path}</span>
              </div>
              {note.tags.length > 0 ? (
                <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Tags da nota">
                  {note.tags.map((tag) => (
                    <li
                      key={tag}
                      className="rounded-full border border-tag-bg bg-tag-bg/70 px-2.5 py-0.5 text-[11px] font-medium text-tag-fg"
                    >
                      {tag}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-fg hover:bg-hover"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 17l5 5 5-5"
                />
              </svg>
              Editar
            </button>
          </header>
          <NoteMarkdown body={note.body} notes={notesQuery.data ?? []} />
        </>
      )}
    </article>
  );
}
