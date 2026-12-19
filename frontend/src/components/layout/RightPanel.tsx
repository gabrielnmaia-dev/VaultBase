import * as Tabs from '@radix-ui/react-tabs';

import type { Route } from '../../app/router';
import { BacklinksPanel } from '../../features/backlinks/BacklinksPanel';
import { LocalGraphPanel } from '../../features/graph/LocalGraphPanel';

interface RightPanelProps {
  route: Route;
}

function EmptyPanelMessage() {
  return (
    <p className="text-xs leading-relaxed text-muted">
      Abra uma nota para ver backlinks e o grafo local.
    </p>
  );
}

export function RightPanel({ route }: RightPanelProps) {
  const notePath = route.name === 'note' ? route.path : null;

  return (
    <aside className="right-panel" aria-label="Painel da nota">
      <div className="border-b border-border px-3 py-2.5">
        <p className="text-xs font-semibold text-fg">Contexto da nota</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-subtle">
          Conexões e vizinhança sem sair do editor.
        </p>
      </div>
      <Tabs.Root defaultValue="backlinks" className="flex min-h-0 flex-1 flex-col">
        <Tabs.List
          aria-label="Informações da nota"
          className="flex h-10 shrink-0 items-center gap-1 border-b border-border px-2"
        >
          {[
            ['backlinks', 'Backlinks'],
            ['graph', 'Grafo local'],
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
      </Tabs.Root>
    </aside>
  );
}
