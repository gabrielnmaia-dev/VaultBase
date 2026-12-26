import { useQuery } from '@tanstack/react-query';
import { Clock, FileText, Network, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';

import { notesQueryOptions } from '../../api/queryKeys';
import { useVaultState } from '../../app/useVaultState';
import { baseName } from '../../lib/file-tree';
import { useTabs } from '../../tabs/useTabs';
import { EmptyState } from '../ui/EmptyState';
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
            <button
              type="button"
              onClick={() => setNewNoteOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-3.5 text-[13px] font-medium text-accent-fg transition-colors hover:bg-accent-strong"
            >
              <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
              Nova nota
            </button>
            <button
              type="button"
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
              className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-surface px-3.5 text-[13px] text-fg transition-colors hover:border-border-strong hover:bg-hover disabled:opacity-45"
            >
              <Clock size={16} strokeWidth={1.75} aria-hidden="true" />
              Abrir nota recente
            </button>
            <button
              type="button"
              onClick={() => openTarget({ kind: 'graph' })}
              className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-surface px-3.5 text-[13px] text-fg transition-colors hover:border-border-strong hover:bg-hover"
            >
              <Network size={16} strokeWidth={1.75} aria-hidden="true" />
              Abrir grafo
            </button>
          </>
        }
        hint={
          <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
            <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted">
              Ctrl/Cmd + K
            </kbd>
            busca notas
            <span aria-hidden="true">·</span>
            <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted">
              Ctrl/Cmd + clique
            </kbd>
            abre em nova aba
          </span>
        }
      />
      {newNoteOpen ? <NewNoteDialog onClose={() => setNewNoteOpen(false)} /> : null}
    </div>
  );
}
