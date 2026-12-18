import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useMemo, useState } from 'react';

import { getApiErrorMessage } from '../../api/errors';
import { localGraphQueryOptions } from '../../api/queryKeys';
import { navigateToNote } from '../../app/router';
import { buildForceGraphData } from '../../lib/graph-data';

// O motor de força/canvas é pesado e só é baixado quando a aba do grafo abre.
const GraphCanvas = lazy(() =>
  import('./GraphCanvas').then((module) => ({ default: module.GraphCanvas })),
);

const DEPTH_OPTIONS = [1, 2, 3] as const;
type LocalDepth = (typeof DEPTH_OPTIONS)[number];

interface LocalGraphPanelProps {
  path: string;
}

/**
 * Grafo de vizinhança da nota aberta (profundidade 1–3). Compartilha o mesmo
 * canvas e as mesmas cores do grafo global; clicar em uma nota vizinha navega.
 */
export function LocalGraphPanel({ path }: LocalGraphPanelProps) {
  const [depth, setDepth] = useState<LocalDepth>(2);
  const graphQuery = useQuery(localGraphQueryOptions(path, depth));

  const forceData = useMemo(
    () => (graphQuery.data ? buildForceGraphData(graphQuery.data, 'tag') : null),
    [graphQuery.data],
  );

  return (
    <div className="flex h-full min-h-[300px] flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span
          id="local-graph-depth-label"
          className="text-[11px] font-medium text-subtle"
        >
          Profundidade
        </span>
        <div
          role="group"
          aria-labelledby="local-graph-depth-label"
          className="inline-flex rounded-lg border border-border bg-surface p-0.5"
        >
          {DEPTH_OPTIONS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={depth === value}
              onClick={() => setDepth(value)}
              className={`h-6 min-w-7 rounded-md px-1.5 text-[11px] tabular-nums transition-colors ${
                depth === value
                  ? 'bg-active font-medium text-fg'
                  : 'text-muted hover:text-fg'
              }`}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      {graphQuery.data?.truncated ? (
        <p
          role="alert"
          className="rounded-lg border border-warning/30 bg-warning-soft px-2 py-1.5 text-[11px] text-warning"
        >
          O grafo local foi truncado pelo backend.
        </p>
      ) : null}

      <div className="relative min-h-[230px] flex-1 overflow-hidden rounded-xl border border-border bg-surface">
        {graphQuery.isPending ? (
          <p role="status" className="p-4 text-xs text-muted">
            Carregando grafo local…
          </p>
        ) : graphQuery.isError ? (
          <div
            role="alert"
            className="m-3 rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger"
          >
            <p>
              {getApiErrorMessage(
                graphQuery.error,
                'Não foi possível carregar o grafo local.',
              )}
            </p>
            <button
              type="button"
              onClick={() => void graphQuery.refetch()}
              className="mt-2 rounded-md border border-danger/40 px-2 py-1 font-medium hover:bg-danger/10"
            >
              Tentar novamente
            </button>
          </div>
        ) : forceData && forceData.nodes.length <= 1 ? (
          <p className="p-4 text-xs leading-relaxed text-muted">
            Esta nota ainda não tem links para outras notas.
          </p>
        ) : forceData ? (
          <Suspense
            fallback={
              <p role="status" className="p-4 text-xs text-muted">
                Preparando grafo local…
              </p>
            }
          >
            <GraphCanvas
              data={forceData}
              highlightId={path}
              onNodeClick={(node) => {
                if (node.resolved) navigateToNote(node.id);
              }}
            />
          </Suspense>
        ) : null}
      </div>
    </div>
  );
}
