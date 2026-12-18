import * as Tabs from '@radix-ui/react-tabs';
import { useQuery } from '@tanstack/react-query';

import { noteQueryOptions } from '../../api/queryKeys';
import type { Route } from '../../app/router';
import { BacklinksPanel } from '../../features/backlinks/BacklinksPanel';
import { LocalGraphPanel } from '../../features/graph/LocalGraphPanel';
import { NoteProperties } from '../../features/notes/NoteProperties';

interface RightPanelProps {
  route: Route;
}

function EmptyPanelMessage() {
  return (
    <p className="text-xs leading-relaxed text-muted">
      Abra uma nota para ver backlinks, grafo local e propriedades.
    </p>
  );
}

export function RightPanel({ route }: RightPanelProps) {
  const notePath = route.name === 'note' ? route.path : null;
  const noteQuery = useQuery({
    ...noteQueryOptions(notePath ?? ''),
    enabled: notePath !== null,
  });

  return (
    <aside className="right-panel" aria-label="Painel da nota">
      <Tabs.Root defaultValue="backlinks" className="flex min-h-0 flex-1 flex-col">
        <Tabs.List
          aria-label="Informações da nota"
          className="flex h-11 shrink-0 items-center gap-1 border-b border-border px-2"
        >
          {[
            ['backlinks', 'Backlinks'],
            ['graph', 'Grafo local'],
            ['props', 'Propriedades'],
          ].map(([value, label]) => (
            <Tabs.Trigger
              key={value}
              value={value}
              className="rounded-md px-2.5 py-1 text-xs text-muted transition-colors hover:bg-hover hover:text-fg data-[state=active]:bg-active data-[state=active]:text-fg"
            >
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content
          value="backlinks"
          className="flex-1 overflow-y-auto p-3 text-xs text-muted outline-none"
        >
          {notePath ? <BacklinksPanel path={notePath} /> : <EmptyPanelMessage />}
        </Tabs.Content>

        <Tabs.Content
          value="graph"
          className="flex-1 overflow-y-auto p-3 text-xs text-muted outline-none"
        >
          {notePath ? <LocalGraphPanel path={notePath} /> : <EmptyPanelMessage />}
        </Tabs.Content>

        <Tabs.Content
          value="props"
          className="flex-1 overflow-y-auto p-3 text-xs text-muted outline-none"
        >
          {notePath ? (
            noteQuery.isPending ? (
              <p>Carregando propriedades…</p>
            ) : noteQuery.isError ? (
              <p className="text-danger">Não foi possível carregar as propriedades.</p>
            ) : (
              <NoteProperties note={noteQuery.data} />
            )
          ) : (
            <EmptyPanelMessage />
          )}
        </Tabs.Content>
      </Tabs.Root>
    </aside>
  );
}
