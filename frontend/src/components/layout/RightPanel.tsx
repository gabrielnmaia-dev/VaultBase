import * as Tabs from '@radix-ui/react-tabs';

// O painel direito existe em todas as rotas para manter o layout estável; o
// conteúdo depende da nota aberta e será preenchido nos próximos passos.
export function RightPanel() {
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
        {[
          ['backlinks', 'Os backlinks da nota aparecerão aqui.'],
          ['graph', 'O grafo local da nota aparecerá aqui.'],
          ['props', 'As propriedades da nota aparecerão aqui.'],
        ].map(([value, text]) => (
          <Tabs.Content
            key={value}
            value={value}
            className="flex-1 overflow-y-auto p-3 text-xs text-muted outline-none"
          >
            {text}
          </Tabs.Content>
        ))}
      </Tabs.Root>
    </aside>
  );
}
