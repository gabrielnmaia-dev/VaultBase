import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { getApiErrorMessage } from '../../api/errors';
import { graphQueryOptions, tagsQueryOptions } from '../../api/queryKeys';
import { navigateToNote } from '../../app/router';
import { WarningIcon } from '../../components/icons';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { buildForceGraphData, type GraphColorMode } from '../../lib/graph-data';
import { GraphCanvas } from './GraphCanvas';

const MAX_NODES = 2000;

export function GraphPage({ highlightPath }: { highlightPath?: string | null }) {
  const [tag, setTag] = useState('');
  const [folderInput, setFolderInput] = useState('');
  const [includeUnresolved, setIncludeUnresolved] = useState(false);
  const [includeOrphans, setIncludeOrphans] = useState(true);
  const [colorMode, setColorMode] = useState<GraphColorMode>('tag');

  // A pasta só vai para a API depois de uma pausa na digitação.
  const folder = useDebouncedValue(folderInput.trim(), 250);

  const tagsQuery = useQuery(tagsQueryOptions());
  const params = useMemo(
    () => ({
      tag: tag || undefined,
      folder: folder || undefined,
      includeUnresolved,
      includeOrphans,
      maxNodes: MAX_NODES,
    }),
    [tag, folder, includeUnresolved, includeOrphans],
  );
  const graphQuery = useQuery(graphQueryOptions(params));

  const forceData = useMemo(
    () => (graphQuery.data ? buildForceGraphData(graphQuery.data, colorMode) : null),
    [graphQuery.data, colorMode],
  );

  const hasFilters = Boolean(tag || folder || !includeOrphans || includeUnresolved);

  const handleNodeClick = (node: { id?: string | number; resolved: boolean }) => {
    if (node.resolved && typeof node.id === 'string') {
      navigateToNote(node.id);
    }
  };

  return (
    <div className="flex h-full min-h-[540px] flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-b border-border bg-panel/60 px-4 py-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="graph-tag" className="text-[11px] font-medium text-subtle">
            Tag
          </label>
          <select
            id="graph-tag"
            value={tag}
            onChange={(event) => setTag(event.target.value)}
            className="h-8 min-w-32 rounded-lg border border-border bg-surface px-2 text-xs text-fg outline-none focus-visible:border-accent"
          >
            <option value="">Todas as tags</option>
            {(tagsQuery.data ?? []).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="graph-folder" className="text-[11px] font-medium text-subtle">
            Pasta
          </label>
          <input
            id="graph-folder"
            type="text"
            value={folderInput}
            onChange={(event) => setFolderInput(event.target.value)}
            placeholder="prefixo da pasta"
            className="h-8 w-40 rounded-lg border border-border bg-surface px-2 text-xs text-fg outline-none placeholder:text-subtle focus-visible:border-accent"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="graph-color" className="text-[11px] font-medium text-subtle">
            Cor por
          </label>
          <select
            id="graph-color"
            value={colorMode}
            onChange={(event) => setColorMode(event.target.value as GraphColorMode)}
            className="h-8 rounded-lg border border-border bg-surface px-2 text-xs text-fg outline-none focus-visible:border-accent"
          >
            <option value="tag">Primeira tag</option>
            <option value="folder">Pasta</option>
          </select>
        </div>

        <label className="mt-4 inline-flex h-8 cursor-pointer items-center gap-1.5 text-xs text-muted">
          <input
            type="checkbox"
            checked={includeOrphans}
            onChange={(event) => setIncludeOrphans(event.target.checked)}
            className="accent-accent"
          />
          Mostrar órfãos
        </label>

        <label className="mt-4 inline-flex h-8 cursor-pointer items-center gap-1.5 text-xs text-muted">
          <input
            type="checkbox"
            checked={includeUnresolved}
            onChange={(event) => setIncludeUnresolved(event.target.checked)}
            className="accent-accent"
          />
          Mostrar não resolvidos
        </label>

        <div className="ml-auto mt-4 flex h-8 items-center gap-2 text-[11px] tabular-nums text-subtle">
          {graphQuery.data ? (
            <span>
              {graphQuery.data.nodes.length} notas · {graphQuery.data.edges.length} links
            </span>
          ) : null}
          {hasFilters ? (
            <button
              type="button"
              onClick={() => {
                setTag('');
                setFolderInput('');
                setIncludeUnresolved(false);
                setIncludeOrphans(true);
              }}
              className="rounded-md border border-border px-2 py-0.5 text-[11px] text-muted hover:border-border-strong hover:text-fg"
            >
              Limpar filtros
            </button>
          ) : null}
        </div>
      </div>

      {graphQuery.data?.truncated ? (
        <div
          role="alert"
          className="flex items-center gap-2 border-b border-warning/30 bg-warning-soft px-4 py-2 text-xs text-warning"
        >
          <WarningIcon className="shrink-0 text-[15px]" />O grafo foi truncado para os{' '}
          {MAX_NODES} nós de maior grau. Use os filtros para reduzir o conjunto exibido.
        </div>
      ) : null}

      <div className="relative min-h-0 flex-1">
        {graphQuery.isPending ? (
          <p role="status" className="p-6 text-sm text-muted">
            Carregando grafo…
          </p>
        ) : graphQuery.isError ? (
          <div
            role="alert"
            className="m-4 rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger"
          >
            <p>
              {getApiErrorMessage(graphQuery.error, 'Não foi possível carregar o grafo.')}
            </p>
            <button
              type="button"
              onClick={() => void graphQuery.refetch()}
              className="mt-2 rounded-lg border border-danger/40 px-2.5 py-1 text-xs font-medium hover:bg-danger/10"
            >
              Tentar novamente
            </button>
          </div>
        ) : forceData && forceData.nodes.length === 0 ? (
          <p className="p-6 text-sm text-muted">
            Nenhuma nota corresponde aos filtros atuais.
          </p>
        ) : forceData ? (
          <GraphCanvas
            data={forceData}
            highlightId={highlightPath ?? null}
            onNodeClick={handleNodeClick}
          />
        ) : null}
      </div>
    </div>
  );
}
