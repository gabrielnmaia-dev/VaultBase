import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { deleteNote } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { noteQueryOptions } from '../../api/queryKeys';
import { useTabs } from '../../tabs/useTabs';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface TrashNoteDialogProps {
  path: string;
  title: string;
  onClose: () => void;
}

/** Confirmação antes de mover a nota para a lixeira (.trash/ na vault). */
export function TrashNoteDialog({ path, title, onClose }: TrashNoteDialogProps) {
  const queryClient = useQueryClient();
  const { closeNoteTabs } = useTabs();
  const noteQuery = useQuery(noteQueryOptions(path));
  const [error, setError] = useState<string | null>(null);

  const trash = useMutation({
    mutationFn: () => {
      const version = noteQuery.data?.version;
      if (!version) throw new Error('Nota ainda não carregada.');
      return deleteNote(path, version);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notes'] });
      await queryClient.invalidateQueries({ queryKey: ['tags'] });
      await queryClient.invalidateQueries({ queryKey: ['graph'] });
      await queryClient.invalidateQueries({ queryKey: ['search'] });
      queryClient.removeQueries({ queryKey: ['note', path] });
      closeNoteTabs(path);
      onClose();
    },
    onError: (cause) => {
      setError(getApiErrorMessage(cause, 'Não foi possível mover a nota para a lixeira.'));
    },
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Mover para a lixeira"
      description="A nota será movida para a pasta .trash dentro da vault e sai do índice."
    >
      <p className="text-[13px] text-fg">
        Mover <strong className="font-semibold">{title}</strong> para a lixeira?
      </p>
      <p className="mt-1 break-all font-mono text-[11px] text-subtle">{path}</p>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      ) : null}
      <div className="mt-4 flex items-center justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          variant="danger"
          disabled={trash.isPending || !noteQuery.data}
          onClick={() => {
            setError(null);
            trash.mutate();
          }}
        >
          {trash.isPending ? 'Movendo…' : 'Mover para a lixeira'}
        </Button>
      </div>
    </Modal>
  );
}
