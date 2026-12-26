import * as Dialog from '@radix-ui/react-dialog';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { createNote } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { navigateToNote } from '../../app/router';
import { CloseIcon, PlusIcon } from '../../components/icons';

interface CreateNoteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface CreateNoteVariables {
  title: string;
  folder: string;
  body: string;
  tags: string[];
}

function parseTags(value: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of value.split(',')) {
    const tag = raw.trim();
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      result.push(tag);
    }
  }
  return result;
}

function previewPath(title: string, folder: string): string {
  const slug =
    title
      .trim()
      .replace(/[<>:"/\\|?*]/g, '')
      .trim()
      .replace(/^\.+|\.+$/g, '') || 'Nova nota';
  const cleanFolder = folder.trim().replace(/^\/+|\/+$/g, '');
  return `${cleanFolder ? `${cleanFolder}/` : ''}${slug}.md`;
}

export function CreateNoteDialog({ open, onOpenChange }: CreateNoteDialogProps) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [folder, setFolder] = useState('');
  const [tags, setTags] = useState('');
  const [body, setBody] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (variables: CreateNoteVariables) =>
      createNote({
        title: variables.title,
        folder: variables.folder || undefined,
        body: variables.body,
        tags: variables.tags,
      }),
    onSuccess: async (detail) => {
      // Uma nota nova pode afetar listas, tags, busca, grafo e databases.
      await queryClient.invalidateQueries();
      navigateToNote(detail.path);
      onOpenChange(false);
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setValidationError('Informe um título para criar a nota.');
      return;
    }
    setValidationError(null);
    mutation.mutate({
      title: cleanTitle,
      folder: folder.trim(),
      body,
      tags: parseTags(tags),
    });
  };

  const errorMessage = validationError
    ? validationError
    : mutation.isError
      ? getApiErrorMessage(mutation.error, 'Não foi possível criar a nota.')
      : null;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55" />
        <Dialog.Content
          aria-describedby="create-note-description"
          className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border-strong bg-surface p-5 text-fg shadow-[var(--vb-shadow)]"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-base font-semibold tracking-tight">
                Nova nota
              </Dialog.Title>
              <Dialog.Description
                id="create-note-description"
                className="mt-1 text-xs leading-relaxed text-muted"
              >
                A nota será criada como um arquivo Markdown na sua vault. Nada existente é
                sobrescrito.
              </Dialog.Description>
            </div>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Fechar"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-fg"
            >
              <CloseIcon />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="create-note-title"
                className="mb-1 block text-xs font-medium text-fg"
              >
                Título
              </label>
              <input
                id="create-note-title"
                autoFocus
                type="text"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  setValidationError(null);
                }}
                placeholder="Ex.: Ideias para o próximo trimestre"
                className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-fg outline-none placeholder:text-subtle focus-visible:border-accent"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="create-note-folder"
                  className="mb-1 block text-xs font-medium text-fg"
                >
                  Pasta <span className="font-normal text-subtle">(opcional)</span>
                </label>
                <input
                  id="create-note-folder"
                  type="text"
                  value={folder}
                  onChange={(event) => setFolder(event.target.value)}
                  placeholder="Ex.: Projetos/2026"
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-fg outline-none placeholder:text-subtle focus-visible:border-accent"
                />
              </div>
              <div>
                <label
                  htmlFor="create-note-tags"
                  className="mb-1 block text-xs font-medium text-fg"
                >
                  Tags{' '}
                  <span className="font-normal text-subtle">(separadas por vírgula)</span>
                </label>
                <input
                  id="create-note-tags"
                  type="text"
                  value={tags}
                  onChange={(event) => setTags(event.target.value)}
                  placeholder="Ex.: dev, ideias"
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-fg outline-none placeholder:text-subtle focus-visible:border-accent"
                />
              </div>
            </div>

            <p className="rounded-lg border border-border bg-bg px-3 py-2 font-mono text-[11px] text-muted">
              Arquivo: <span className="text-fg">{previewPath(title, folder)}</span>
            </p>

            <div>
              <label
                htmlFor="create-note-body"
                className="mb-1 block text-xs font-medium text-fg"
              >
                Conteúdo inicial{' '}
                <span className="font-normal text-subtle">(opcional)</span>
              </label>
              <textarea
                id="create-note-body"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                rows={5}
                placeholder="Você também pode escrever depois na tela da nota."
                className="w-full resize-y rounded-lg border border-border bg-bg px-3 py-2 text-sm leading-relaxed text-fg outline-none placeholder:text-subtle focus-visible:border-accent"
              />
            </div>

            {errorMessage ? (
              <div
                role="alert"
                className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger"
              >
                {errorMessage}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                disabled={mutation.isPending}
                className="rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-fg hover:bg-hover disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={mutation.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-strong disabled:opacity-60"
              >
                <PlusIcon />
                {mutation.isPending ? 'Criando…' : 'Criar nota'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
