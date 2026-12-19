import { useState } from 'react';

import { PlusIcon } from '../../components/icons';
import { CreateNoteDialog } from './CreateNoteDialog';

interface CreateNoteButtonProps {
  className?: string;
}

/**
 * Botão reutilizável de criação de nota. Cada ponto de entrada monta seu
 * próprio diálogo apenas quando aberto, evitando estado global de UI.
 */
export function CreateNoteButton({ className = '' }: CreateNoteButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-strong ${className}`}
      >
        <PlusIcon />
        Nova nota
      </button>
      {open ? <CreateNoteDialog open onOpenChange={setOpen} /> : null}
    </>
  );
}
