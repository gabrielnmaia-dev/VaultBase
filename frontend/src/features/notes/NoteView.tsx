import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { getApiErrorMessage } from '../../api/errors';
import { noteQueryOptions, notesQueryOptions } from '../../api/queryKeys';
import type { NoteDetail } from '../../api/types';
import { ArrowLeftIcon } from '../../components/icons';
import { navigateHome } from '../../app/router';
import { NoteEditor } from './NoteEditor';

function NoteSkeleton() {
  return (
    <div className="note-container" aria-label="Carregando nota">
      <div className="animate-pulse space-y-4">
        <div className="h-8 w-2/3 rounded-md bg-hover" />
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
  const queryClient = useQueryClient();
  const noteQuery = useQuery(noteQueryOptions(path));
  // A lista completa resolve wikilinks no cliente enquanto a API não devolve
  // o caminho resolvido de cada link (ver docs/BACKEND_GAPS.md).
  const notesQuery = useQuery(notesQueryOptions());
  // Troca a key do editor para descartar o rascunho local ao recarregar.
  const [editorKey, setEditorKey] = useState(0);

  if (noteQuery.isPending) return <NoteSkeleton />;

  if (noteQuery.isError) {
    const message = getApiErrorMessage(noteQuery.error, 'Não foi possível abrir a nota.');
    return (
      <div className="note-container">
        <div
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-soft p-4 text-sm text-danger"
        >
          <p className="font-medium">{message}</p>
          {path ? (
            <p className="mt-1 break-all font-mono text-xs text-muted">{path}</p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void noteQuery.refetch()}
              className="rounded-md border border-danger/40 px-2.5 py-1 text-xs font-medium hover:bg-danger/10"
            >
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={() => navigateHome()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-fg hover:bg-hover"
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

  function handleSaved(updated: NoteDetail) {
    queryClient.setQueryData(noteQueryOptions(path).queryKey, updated);
    // Lista, tags, backlinks e grafo dependem do corpo/título da nota.
    void queryClient.invalidateQueries({ queryKey: ['notes'] });
    void queryClient.invalidateQueries({ queryKey: ['tags'] });
    void queryClient.invalidateQueries({ queryKey: ['backlinks', path] });
    void queryClient.invalidateQueries({ queryKey: ['graph'] });
    void queryClient.invalidateQueries({ queryKey: ['local-graph', path] });
  }

  function handleReload() {
    setEditorKey((key) => key + 1);
    void noteQuery.refetch();
  }

  return (
    <article className="note-container note-container-editor">
      <div className="mb-3 flex items-center gap-2 text-[11px] text-subtle">
        <span className="break-all font-mono">{note.path}</span>
      </div>
      <NoteEditor
        key={`${note.path}:${editorKey}`}
        path={note.path}
        title={note.title}
        body={note.body}
        version={note.version}
        tags={note.tags}
        notes={notesQuery.data ?? []}
        onSaved={handleSaved}
        onReload={handleReload}
      />
    </article>
  );
}
