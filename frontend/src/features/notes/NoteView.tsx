import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { ApiError, updateNote } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { noteQueryOptions, notesQueryOptions, queryKeys } from '../../api/queryKeys';
import { ArrowLeftIcon, CheckIcon, CloseIcon, EditIcon } from '../../components/icons';
import { navigateHome } from '../../app/router';
import { NoteEditor } from './NoteEditor';
import type { NoteSaveError, NoteSavePayload } from './NoteEditor';
import { NoteMarkdown } from './NoteMarkdown';
import { NoteProperties } from './NoteProperties';

function NoteSkeleton() {
  return (
    <div className="note-workspace" aria-label="Carregando nota">
      <div className="animate-pulse space-y-4 rounded-2xl border border-border bg-surface p-5">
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

function formatUpdatedAt(seconds: number): string | null {
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function NoteHeaderMeta({
  path,
  updatedAt,
  mode,
}: {
  path: string;
  updatedAt: number;
  mode: 'read' | 'edit';
}) {
  const updatedText = formatUpdatedAt(updatedAt);
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-subtle">
      <span className="rounded-full border border-border bg-surface-2 px-2 py-0.5 font-medium text-muted">
        {mode === 'edit' ? 'Edição' : 'Leitura'}
      </span>
      <span className="break-all font-mono">{path}</span>
      {updatedText ? <span>Atualizada em {updatedText}</span> : null}
    </div>
  );
}

export function NoteView({ path }: { path: string }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'read' | 'edit'>('read');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<NoteSaveError | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [editingVersion, setEditingVersion] = useState<string | null>(null);

  const noteQuery = useQuery(noteQueryOptions(path));
  // A lista completa resolve wikilinks no cliente enquanto a API não devolve
  // o caminho resolvido de cada link (ver docs/BACKEND_GAPS.md).
  const notesQuery = useQuery(notesQueryOptions());

  const saveMutation = useMutation({
    mutationFn: (payload: NoteSavePayload) =>
      // Usa a versão capturada ao entrar em edição. Se o arquivo mudar no disco
      // e a query atualizar em segundo plano, salvar ainda falha com 412 em vez
      // de sobrescrever silenciosamente a alteração externa.
      updateNote(path, payload, editingVersion ?? noteQuery.data?.version ?? ''),
    onSuccess: async (detail) => {
      queryClient.setQueryData(queryKeys.note(detail.path), detail);
      setMode('read');
      setEditingVersion(null);
      setSaveError(null);
      setFeedback('Nota salva com sucesso.');
      // Título, corpo, tags e links podem mudar listas, busca, grafo e backlinks.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.notesPrefix }),
        queryClient.invalidateQueries({ queryKey: queryKeys.tags }),
        queryClient.invalidateQueries({ queryKey: queryKeys.backlinksPrefix }),
        queryClient.invalidateQueries({ queryKey: queryKeys.searchPrefix }),
        queryClient.invalidateQueries({ queryKey: queryKeys.graphPrefix }),
        queryClient.invalidateQueries({ queryKey: queryKeys.localGraphPrefix }),
      ]);
    },
    onError: (error) => {
      const conflict = error instanceof ApiError && error.status === 412;
      setSaveError({
        message: conflict
          ? 'A nota foi alterada no disco desde que você abriu o editor. Recarregue a versão mais recente antes de salvar de novo.'
          : getApiErrorMessage(error, 'Não foi possível salvar a nota.'),
        conflict,
      });
    },
  });

  if (noteQuery.isPending) return <NoteSkeleton />;

  if (noteQuery.isError) {
    const message = getApiErrorMessage(noteQuery.error, 'Não foi possível abrir a nota.');
    return (
      <div className="note-workspace">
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

  const startEditing = () => {
    setFeedback(null);
    setSaveError(null);
    setEditingVersion(note.version);
    setEditorKey((value) => value + 1);
    setMode('edit');
  };

  const cancelEditing = () => {
    setSaveError(null);
    setEditingVersion(null);
    setMode('read');
  };

  const reloadFromDisk = async () => {
    const result = await noteQuery.refetch();
    if (result.data) {
      setSaveError(null);
      setEditingVersion(result.data.version);
      setEditorKey((value) => value + 1);
    } else if (result.error) {
      setSaveError({
        message: getApiErrorMessage(result.error, 'Não foi possível recarregar a nota.'),
        conflict: false,
      });
    }
  };

  if (mode === 'edit') {
    return (
      <div className="note-workspace">
        <header className="note-editor-header">
          <NoteHeaderMeta path={note.path} updatedAt={note.updated_at} mode="edit" />
          <h1 className="mt-2 text-xl font-semibold leading-tight tracking-tight text-fg">
            {note.title}
          </h1>
        </header>
        <NoteEditor
          key={editorKey}
          note={note}
          onSave={(payload) => {
            setSaveError(null);
            saveMutation.mutate(payload);
          }}
          onCancel={cancelEditing}
          onReloadFromDisk={() => void reloadFromDisk()}
          isSaving={saveMutation.isPending || noteQuery.isFetching}
          error={saveError}
        />
      </div>
    );
  }

  return (
    <article className="note-workspace">
      {feedback ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-xl border border-success/30 bg-success/10 px-3.5 py-2.5 text-xs font-medium text-success"
        >
          <span className="inline-flex items-center gap-2">
            <CheckIcon />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Fechar aviso"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-success/15"
          >
            <CloseIcon />
          </button>
        </div>
      ) : null}

      <header className="note-block">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <NoteHeaderMeta path={note.path} updatedAt={note.updated_at} mode="read" />
            <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight text-fg">
              {note.title}
            </h1>
          </div>
          <button
            type="button"
            onClick={startEditing}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-strong"
          >
            <EditIcon />
            Editar nota
          </button>
        </div>
      </header>

      <section className="note-block" aria-labelledby="note-content-heading">
        <div className="note-block-header">
          <div>
            <h2 id="note-content-heading" className="note-block-title">
              Conteúdo
            </h2>
            <p className="note-block-subtitle">
              Texto renderizado a partir do arquivo Markdown.
            </p>
          </div>
          {note.body.trim() ? (
            <button
              type="button"
              onClick={startEditing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg hover:border-border-strong hover:bg-hover"
            >
              <EditIcon />
              Editar conteúdo
            </button>
          ) : null}
        </div>
        {note.body.trim() ? (
          <NoteMarkdown body={note.body} notes={notesQuery.data ?? []} />
        ) : (
          <div className="rounded-xl border border-dashed border-border-strong bg-bg px-4 py-8 text-center">
            <p className="text-sm font-medium text-fg">Esta nota ainda está vazia.</p>
            <p className="mt-1 text-xs text-muted">
              Escreva o primeiro conteúdo em Markdown para começar.
            </p>
            <button
              type="button"
              onClick={startEditing}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg hover:bg-accent-strong"
            >
              <EditIcon />
              Escrever conteúdo
            </button>
          </div>
        )}
      </section>

      <section className="note-block" aria-labelledby="note-metadata-heading">
        <div className="note-block-header">
          <div>
            <h2 id="note-metadata-heading" className="note-block-title">
              Tags e propriedades
            </h2>
            <p className="note-block-subtitle">
              Metadados salvos no frontmatter do arquivo, sem alterar o corpo.
            </p>
          </div>
          <button
            type="button"
            onClick={startEditing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg hover:border-border-strong hover:bg-hover"
          >
            <EditIcon />
            Editar metadados
          </button>
        </div>
        <div className="grid gap-5 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-subtle">
              Tags
            </h3>
            {note.tags.length > 0 ? (
              <ul className="flex flex-wrap gap-1.5" aria-label="Lista de tags">
                {note.tags.map((tag) => (
                  <li
                    key={tag}
                    className="rounded-full border border-tag-bg bg-tag-bg/70 px-2.5 py-0.5 text-[11px] font-medium text-tag-fg"
                  >
                    {tag}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">Nenhuma tag atribuída.</p>
            )}
          </div>
          <div>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-subtle">
              Propriedades
            </h3>
            <NoteProperties note={note} />
          </div>
        </div>
      </section>
    </article>
  );
}
