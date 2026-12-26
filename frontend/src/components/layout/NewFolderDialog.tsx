import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { createFolder } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

interface NewFolderDialogProps {
  onClose: () => void;
}

/** Cria uma pasta vazia via POST /folders (fora da raiz ou aninhada). */
export function NewFolderDialog({ onClose }: NewFolderDialogProps) {
  const [path, setPath] = useState('');
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const create = useMutation({
    mutationFn: (folderPath: string) => createFolder({ path: folderPath }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notes'] });
      await queryClient.invalidateQueries({ queryKey: ['folders'] });
      onClose();
    },
    onError: (cause) => {
      setError(getApiErrorMessage(cause, 'Não foi possível criar a pasta.'));
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = path.trim().replace(/^\/+|\/+$/g, '');
    if (!trimmed) {
      setError('Informe o nome da pasta.');
      return;
    }
    setError(null);
    create.mutate(trimmed);
  };

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Nova pasta"
      description="Informe o caminho relativo à vault. Use / para subpastas (ex.: Projetos/Arquivo)."
    >
      <form onSubmit={onSubmit} className="space-y-3">
        <div>
          <label
            htmlFor="new-folder-path"
            className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle"
          >
            Caminho da pasta
          </label>
          <input
            id="new-folder-path"
            type="text"
            autoFocus
            value={path}
            onChange={(event) => setPath(event.target.value)}
            placeholder="Projetos/Arquivo"
            aria-label="Caminho da pasta"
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
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={create.isPending || path.trim().length === 0}
          >
            {create.isPending ? 'Criando…' : 'Criar pasta'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
