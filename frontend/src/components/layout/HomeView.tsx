import { useQuery } from '@tanstack/react-query';
import { Clock, FileText, Network, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';

import { notesQueryOptions } from '../../api/queryKeys';
import { useVaultState } from '../../app/useVaultState';
import { baseName } from '../../lib/file-tree';
import { useTabs } from '../../tabs/useTabs';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Kbd } from '../ui/Kbd';
import { NewNoteDialog } from './NewNoteDialog';

/** Tela inicial/estado vazio: três ações e uma dica curta de atalhos, sem ruído. */
export function HomeView() {
  const notesQuery = useQuery(notesQueryOptions());
  const { state: vaultState } = useVaultState();
  const { openTarget } = useTabs();
  const [newNoteOpen, setNewNoteOpen] = useState(false);

  const notes = notesQuery.data;
  const titleByPath = useMemo(() => {
    const map = new Map<string, string>();
    for (const note of notes ?? []) map.set(note.path, note.title);
    return map;
  }, [notes]);

  const recentPath = notes
    ? vaultState.recents.find((path) => titleByPath.has(path)) ?? null
    : vaultState.recents[0] ?? null;
  const recentTitle = recentPath
    ? titleByPath.get(recentPath) ?? baseName(recentPath)
    : null;

  const vaultEmpty = notes !== undefined && notes.length === 0;

  return (
    <div className="flex h-full min-h-0 items-center justify-center">
      <EmptyState
        icon={<FileText size={20} strokeWidth={1.5} aria-hidden="true" />}
        title={vaultEmpty ? 'Sua vault está pronta' : 'Nenhuma nota aberta'}
        description={
          vaultEmpty
            ? 'Nenhuma nota indexada ainda. Crie a primeira nota ou abra o grafo para explorar a vault.'
            : 'Escolha uma nota na barra lateral ou comece por uma destas ações.'
        }
        actions={
          <>
            <Button
              variant="primary"
              size="lg"
              onClick={() => setNewNoteOpen(true)}
              icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
            >
              Nova nota
            </Button>
            <Button
              size="lg"
              disabled={!recentPath}
              title={
                recentPath
                  ? `Abrir “${recentTitle}”`
                  : 'Nenhuma nota recente nesta vault ainda.'
              }
              onClick={() => {
                if (!recentPath) return;
                openTarget({ kind: 'note', path: recentPath });
              }}
              icon={<Clock size={16} strokeWidth={1.75} aria-hidden="true" />}
            >
              Abrir nota recente
            </Button>
            <Button
              size="lg"
              onClick={() => openTarget({ kind: 'graph' })}
              icon={<Network size={16} strokeWidth={1.75} aria-hidden="true" />}
            >
              Abrir grafo
            </Button>
          </>
        }
        hint={
          <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
            <Kbd>Ctrl K</Kbd>
            <span>buscar notas</span>
            <span aria-hidden="true">·</span>
            <Kbd>Ctrl clique</Kbd>
            <span>abrir em nova aba</span>
          </span>
        }
      />
      {newNoteOpen ? <NewNoteDialog onClose={() => setNewNoteOpen(false)} /> : null}
    </div>
  );
}
