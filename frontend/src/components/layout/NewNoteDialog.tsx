import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { createNote } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { useTabs } from '../../tabs/useTabs';
import { Modal } from '../ui/Modal';

interface NewNoteDialogProps {
  folder?: string;
  onClose: () => void;
}

/** Criação de nota via POST /notes; a pasta vira o prefixo do caminho. */
export function NewNoteDialog({ folder, onClose }: NewNoteDialogProps) {
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { openTarget } = useTabs();

  const create = useMutation({
    mutationFn: (payload: { title: string; folder?: string }) => createNote(payload),
    onSuccess: async (note) => {
      await queryClient.invalidateQueries({ queryKey: ['notes'] });
      openTarget({ kind: 'note', path: note.path });
      onClose();
    },
    onError: (cause) => {
      setError(getApiErrorMessage(cause, 'Não foi possível criar a nota.'));
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Informe um título para a nota.');
      return;
    }
    setError(null);
    create.mutate({ title: trimmed, folder: folder || undefined });
  };

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Nova nota"
      description={
        folder
          ? `A nota será criada dentro da pasta “${folder}”.`
          : 'A nota será criada na raiz da vault (ou na pasta padrão configurada).'
      }
    >
      <form onSubmit={onSubmit} className="space-y-3">
        <div>
          <label
            htmlFor="new-note-title"
            className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle"
          >
            Título
          </label>
          <input
            id="new-note-title"
            type="text"
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Minha nota"
            aria-label="Título da nota"
            aria-invalid={error ? true : undefined}
            className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-[13px] text-fg outline-none placeholder:text-subtle focus-visible:border-accent"
          />
        </div>
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-md px-3 text-[13px] text-muted hover:bg-hover hover:text-fg"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={create.isPending || title.trim().length === 0}
            className="h-8 rounded-md bg-accent px-3 text-[13px] font-medium text-accent-fg hover:bg-accent-strong disabled:opacity-45"
          >
            {create.isPending ? 'Criando…' : 'Criar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
