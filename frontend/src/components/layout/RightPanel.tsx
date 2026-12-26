import * as Tabs from '@radix-ui/react-tabs';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useMemo } from 'react';

import { noteQueryOptions } from '../../api/queryKeys';
import type { Route } from '../../app/router';
import { useLayout } from '../../app/useLayout';
import { BacklinksPanel } from '../../features/backlinks/BacklinksPanel';
import { LocalGraphPanel } from '../../features/graph/LocalGraphPanel';
import { NoteProperties } from '../../features/notes/NoteProperties';
import { extractHeadings } from '../../lib/headings';
import type { RightPanelTab } from '../../settings/layout';

interface RightPanelProps {
  route: Route;
}

function EmptyPanelMessage() {
  return (
    <p className="text-xs leading-relaxed text-muted">
      Abra uma nota para ver backlinks, grafo local, propriedades e sumário.
    </p>
  );
}

function OutlinePanel({ body }: { body: string }) {
  const headings = useMemo(() => extractHeadings(body), [body]);

  if (headings.length === 0) {
    return (
      <p className="text-xs leading-relaxed text-muted">
        Esta nota ainda não tem títulos (#) para formar um sumário.
      </p>
    );
  }

  return (
    <nav aria-label="Sumário da nota">
      <ul className="space-y-0.5">
        {headings.map((heading) => (
          <li key={heading.id}>
            <button
              type="button"
              onClick={() => {
                const container = document.getElementById('main-content');
                if (!container) return;
                const elements = Array.from(
                  container.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6'),
                );
                const target = elements.find(
                  (element) => element.textContent?.trim() === heading.text,
                );
                target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
              }}
              className="w-full truncate rounded-md px-2 py-1 text-left text-xs text-muted transition-colors hover:bg-hover hover:text-fg"
              style={{ paddingLeft: `${8 + (heading.level - 1) * 12}px` }}
            >
              {heading.text}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Painel direito recolhível; fechado por padrão e lembrado pelo LayoutProvider. */
export function RightPanel({ route }: RightPanelProps) {
  const { layout, updateLayout } = useLayout();
  const notePath = route.name === 'note' ? route.path : null;
  const noteQuery = useQuery({
    ...noteQueryOptions(notePath ?? ''),
    enabled: notePath !== null,
  });

  const tabs: { value: RightPanelTab; label: string }[] = [
    { value: 'backlinks', label: 'Backlinks' },
    { value: 'graph', label: 'Grafo local' },
    { value: 'props', label: 'Propriedades' },
    { value: 'outline', label: 'Sumário' },
  ];

  return (
    <aside className="right-panel" aria-label="Painel da nota">
      <Tabs.Root
        value={layout.rightPanelTab}
        onValueChange={(value) =>
          updateLayout({ rightPanelTab: value as RightPanelTab })
        }
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="flex h-10 shrink-0 items-center justify-between gap-1 border-b border-border pl-2 pr-1">
          <Tabs.List
            aria-label="Informações da nota"
            className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto"
          >
            {tabs.map((tab) => (
              <Tabs.Trigger
                key={tab.value}
                value={tab.value}
                className="shrink-0 rounded-md px-2 py-1 text-xs text-muted transition-colors outline-none hover:bg-hover hover:text-fg focus-visible:bg-hover data-[state=active]:bg-active data-[state=active]:text-fg"
              >
                {tab.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <button
            type="button"
            aria-label="Fechar painel direito"
            title="Fechar painel direito"
            onClick={() => updateLayout({ rightPanelOpen: false })}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <X size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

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

        <Tabs.Content
          value="outline"
          className="flex-1 overflow-y-auto p-3 text-xs text-muted outline-none"
        >
          {notePath ? (
            noteQuery.isPending ? (
              <p>Carregando sumário…</p>
            ) : noteQuery.isError ? (
              <p className="text-danger">Não foi possível carregar o sumário.</p>
            ) : (
              <OutlinePanel body={noteQuery.data.body} />
            )
          ) : (
            <EmptyPanelMessage />
          )}
        </Tabs.Content>
      </Tabs.Root>
    </aside>
  );
}
