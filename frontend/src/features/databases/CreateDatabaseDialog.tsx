import * as Dialog from '@radix-ui/react-dialog';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { createDatabase } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { queryKeys } from '../../api/queryKeys';
import { navigateToDatabase } from '../../app/router';
import { CloseIcon } from '../../components/icons';

interface CreateDatabaseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateDatabaseDialog({
  open,
  onOpenChange,
}: CreateDatabaseDialogProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [folder, setFolder] = useState('');
  const [tag, setTag] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => {
      const cleanName = name.trim();
      const safeFile = cleanName.replace(/[<>:"/\\|?*]/g, '').trim() || 'NovaBase';
      const where: Record<string, unknown> = {};
      if (tag.trim()) where.tag = tag.trim();
      return createDatabase({
        path: `${safeFile}.vbase`,
        name: cleanName,
        source: {
          folder: folder.trim() || undefined,
          where,
        },
        properties: {
          status: {
            type: 'select',
            options: ['ideia', 'fazendo', 'feito'],
          },
          prazo: { type: 'date' },
        },
        views: [
          {
            id: 'tabela',
            name: 'Tabela',
            type: 'table',
            columns: ['title', 'status', 'prazo'],
          },
          {
            id: 'kanban',
            name: 'Kanban',
            type: 'board',
            group_by: 'status',
          },
          {
            id: 'agenda',
            name: 'Agenda',
            type: 'calendar',
            date_prop: 'prazo',
          },
        ],
      });
    },
    onSuccess: async (detail) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.databases });
      setName('');
      setFolder('');
      setTag('');
      setError(null);
      onOpenChange(false);
      navigateToDatabase(detail.path);
    },
    onError: (err) => {
      setError(getApiErrorMessage(err, 'Não foi possível criar a database.'));
    },
  });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-panel p-5 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <Dialog.Title className="text-base font-semibold text-fg">
              Nova database
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Fechar"
                className="rounded p-1 text-muted hover:bg-hover hover:text-fg"
              >
                <CloseIcon />
              </button>
            </Dialog.Close>
          </div>

          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim()) {
                setError('Informe um nome.');
                return;
              }
              setError(null);
              mutation.mutate();
            }}
          >
            <div>
              <label className="mb-1 block text-xs text-muted" htmlFor="db-create-name">
                Nome
              </label>
              <input
                id="db-create-name"
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Ex.: Projetos"
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm text-fg outline-none focus-visible:border-accent"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-muted" htmlFor="db-create-folder">
                Pasta de origem (opcional)
              </label>
              <input
                id="db-create-folder"
                type="text"
                value={folder}
                onChange={(event) => setFolder(event.target.value)}
                placeholder="Ex.: Projetos/"
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm text-fg outline-none focus-visible:border-accent"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-muted" htmlFor="db-create-tag">
                Filtrar por tag (opcional)
              </label>
              <input
                id="db-create-tag"
                type="text"
                value={tag}
                onChange={(event) => setTag(event.target.value)}
                placeholder="Ex.: projeto"
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm text-fg outline-none focus-visible:border-accent"
              />
            </div>

            {error ? (
              <p role="alert" className="text-xs text-danger">
                {error}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted hover:bg-hover"
                >
                  Cancelar
                </button>
              </Dialog.Close>
              <button
                type="submit"
                disabled={mutation.isPending}
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
              >
                {mutation.isPending ? 'Criando…' : 'Criar'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
