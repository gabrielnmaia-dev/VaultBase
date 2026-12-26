import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { getApiErrorMessage } from '../../api/errors';
import { graphQueryOptions, tagsQueryOptions } from '../../api/queryKeys';
import { navigateToNote } from '../../app/router';
import { useSettings } from '../../app/useSettings';
import { WarningIcon } from '../../components/icons';
import { PanelSection } from '../../components/ui/PanelSection';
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
  const { settings } = useSettings();
  const [showLabels, setShowLabels] = useState(settings.graphShowLabels);
  const [chargeStrength, setChargeStrength] = useState(-140);
  const [linkDistance, setLinkDistance] = useState(55);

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
    <div className="relative flex h-full min-h-[540px] flex-col">
      <div className="pointer-events-none absolute inset-0">
        {graphQuery.isPending ? (
          <p role="status" className="p-6 text-sm text-muted">
            Carregando grafo…
          </p>
        ) : graphQuery.isError ? (
          <div
            role="alert"
            className="pointer-events-auto m-4 max-w-md rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger"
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
          <div className="pointer-events-auto h-full w-full">
            <GraphCanvas
              data={forceData}
              highlightId={highlightPath ?? null}
              onNodeClick={handleNodeClick}
              showLabels={showLabels}
              chargeStrength={chargeStrength}
              linkDistance={linkDistance}
            />
          </div>
        ) : null}
      </div>

      {graphQuery.data?.truncated ? (
        <div
          role="alert"
          className="pointer-events-auto relative z-10 mx-auto mt-2 flex max-w-xl items-center gap-2 rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning"
        >
          <WarningIcon className="shrink-0 text-[15px]" />O grafo foi truncado para os{' '}
          {MAX_NODES} nós de maior grau. Use os filtros para reduzir o conjunto exibido.
        </div>
      ) : null}

      <aside
        aria-label="Controles do grafo"
        className="absolute right-3 top-3 z-10 flex max-h-[calc(100%-1.5rem)] w-64 flex-col gap-1.5 overflow-y-auto rounded-lg border border-border bg-panel/95 p-1.5 text-fg shadow-[var(--vb-shadow)] backdrop-blur"
      >
        <div className="flex items-center justify-between px-1.5 pb-0.5 text-[11px] tabular-nums text-subtle">
          <span>Grafo</span>
          {graphQuery.data ? (
            <span>
              {graphQuery.data.nodes.length} nós · {graphQuery.data.edges.length} links
            </span>
          ) : null}
        </div>

        <PanelSection title="Filtros">
          <div className="space-y-2.5">
            <div className="flex flex-col gap-1">
              <label htmlFor="graph-tag" className="text-[11px] font-medium text-subtle">
                Tag
              </label>
              <select
                id="graph-tag"
                value={tag}
                onChange={(event) => setTag(event.target.value)}
                className="h-8 rounded-md border border-border bg-surface px-2 text-xs text-fg outline-none focus-visible:border-accent"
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
                className="h-8 rounded-md border border-border bg-surface px-2 text-xs text-fg outline-none placeholder:text-subtle focus-visible:border-accent"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted">
              <input
                type="checkbox"
                checked={includeOrphans}
                onChange={(event) => setIncludeOrphans(event.target.checked)}
                className="accent-accent"
              />
              Mostrar órfãos
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted">
              <input
                type="checkbox"
                checked={includeUnresolved}
                onChange={(event) => setIncludeUnresolved(event.target.checked)}
                className="accent-accent"
              />
              Mostrar não resolvidos
            </label>
            {hasFilters ? (
              <button
                type="button"
                onClick={() => {
                  setTag('');
                  setFolderInput('');
                  setIncludeUnresolved(false);
                  setIncludeOrphans(true);
                }}
                className="btn w-full"
              >
                Limpar filtros
              </button>
            ) : null}
          </div>
        </PanelSection>

        <PanelSection title="Grupos">
          <div className="flex flex-col gap-1">
            <label htmlFor="graph-color" className="text-[11px] font-medium text-subtle">
              Cor por
            </label>
            <select
              id="graph-color"
              value={colorMode}
              onChange={(event) => setColorMode(event.target.value as GraphColorMode)}
              className="h-8 rounded-md border border-border bg-surface px-2 text-xs text-fg outline-none focus-visible:border-accent"
            >
              <option value="tag">Primeira tag</option>
              <option value="folder">Pasta</option>
            </select>
          </div>
        </PanelSection>

        <PanelSection title="Tela">
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted">
            <input
              type="checkbox"
              checked={showLabels}
              onChange={(event) => setShowLabels(event.target.checked)}
              className="accent-accent"
            />
            Mostrar rótulos
          </label>
        </PanelSection>

        <PanelSection title="Forças">
          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-subtle">
              Repulsão ({Math.abs(chargeStrength)})
              <input
                type="range"
                min={-320}
                max={-40}
                step={10}
                value={chargeStrength}
                onChange={(event) => setChargeStrength(Number(event.target.value))}
                className="mt-1 w-full accent-accent"
              />
            </label>
            <label className="block text-[11px] font-medium text-subtle">
              Distância dos links ({linkDistance})
              <input
                type="range"
                min={25}
                max={140}
                step={5}
                value={linkDistance}
                onChange={(event) => setLinkDistance(Number(event.target.value))}
                className="mt-1 w-full accent-accent"
              />
            </label>
          </div>
        </PanelSection>
      </aside>
    </div>
  );
}
