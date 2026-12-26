import { useCallback, useEffect, useRef, useState } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import type { ForceGraphMethods, LinkObject, NodeObject } from 'react-force-graph-2d';

import { useTheme } from '../../app/useTheme';
import type { Theme } from '../../app/theme-context';
import {
  getNeighborIds,
  type ForceGraphData,
  type GraphDisplayLink,
  type GraphDisplayNode,
} from '../../lib/graph-data';

interface GraphCanvasProps {
  data: ForceGraphData;
  highlightId?: string | null;
  onNodeClick?: (node: GraphDisplayNode) => void;
}

const COLORS: Record<
  Theme,
  {
    linkBase: string;
    linkActive: string;
    linkDim: string;
    label: string;
    stroke: string;
    accent: string;
  }
> = {
  // Monocromático como a visualização de grafo da captura de referência.
  obsidian: {
    linkBase: 'rgba(190, 190, 190, 0.22)',
    linkActive: 'rgba(235, 235, 235, 0.95)',
    linkDim: 'rgba(190, 190, 190, 0.06)',
    label: 'rgba(222, 222, 222, 0.92)',
    stroke: 'rgba(255, 255, 255, 0.16)',
    accent: '#d6d6d6',
  },
  midnight: {
    linkBase: 'rgba(148, 163, 184, 0.28)',
    linkActive: 'rgba(138, 164, 255, 0.95)',
    linkDim: 'rgba(148, 163, 184, 0.07)',
    label: 'rgba(226, 232, 240, 0.92)',
    stroke: 'rgba(255, 255, 255, 0.18)',
    accent: '#8aa4ff',
  },
  light: {
    linkBase: 'rgba(71, 85, 105, 0.28)',
    linkActive: 'rgba(63, 95, 216, 0.9)',
    linkDim: 'rgba(71, 85, 105, 0.08)',
    label: 'rgba(30, 41, 59, 0.92)',
    stroke: 'rgba(15, 23, 42, 0.18)',
    accent: '#3f5fd8',
  },
  sepia: {
    linkBase: 'rgba(109, 99, 85, 0.3)',
    linkActive: 'rgba(154, 107, 53, 0.9)',
    linkDim: 'rgba(109, 99, 85, 0.08)',
    label: 'rgba(51, 45, 37, 0.92)',
    stroke: 'rgba(51, 45, 37, 0.18)',
    accent: '#9a6b35',
  },
};

function endpointId(value: unknown): string | null {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (value && typeof value === 'object' && 'id' in value) {
    return String((value as { id?: unknown }).id);
  }
  return null;
}

function truncateLabel(label: string, max = 24): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

/**
 * Canvas reutilizado pelo grafo global e pelo grafo local. O hover destaca o nó
 * e seus vizinhos e esmaece o resto; a simulação congela após `cooldownTicks`.
 */
export function GraphCanvas({ data, highlightId, onNodeClick }: GraphCanvasProps) {
  const { theme } = useTheme();
  const colors = COLORS[theme];
  const containerRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<
    ForceGraphMethods<GraphDisplayNode, GraphDisplayLink> | undefined
  >(undefined);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
    };
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(element);
    const frame = window.requestAnimationFrame(update);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', update);
    };
  }, []);

  // Ajusta forças para nós com raios variáveis e reaquece só quando a
  // quantidade de nós muda (nova consulta/filtro).
  useEffect(() => {
    const graph = graphRef.current;
    if (!graph || data.nodes.length === 0) return;
    const charge = graph.d3Force('charge');
    charge?.strength?.(-140);
    const link = graph.d3Force('link');
    link?.distance?.(55);
    graph.d3ReheatSimulation?.();
  }, [data.nodes.length]);

  const activeHoveredId =
    hoveredId && data.nodes.some((node) => node.id === hoveredId) ? hoveredId : null;

  const drawNode = useCallback(
    (
      node: NodeObject<GraphDisplayNode>,
      ctx: CanvasRenderingContext2D,
      globalScale: number,
    ) => {
      const x = node.x ?? 0;
      const y = node.y ?? 0;
      const radius = node.radius;
      // Alguns frames podem vir com escala inválida; protege contra NaN para
      // não perder anéis/rótulos durante o zoom inicial.
      const scale = Number.isFinite(globalScale) && globalScale > 0 ? globalScale : 1;
      const neighbors = activeHoveredId
        ? getNeighborIds(activeHoveredId, data.links)
        : null;
      const isHovered = activeHoveredId === node.id;
      const isNeighbor = neighbors?.has(String(node.id)) ?? false;
      const dimmed = Boolean(activeHoveredId && !isHovered && !isNeighbor);
      const isHighlighted = Boolean(highlightId && node.id === highlightId);

      ctx.save();
      ctx.globalAlpha = dimmed ? 0.16 : 1;

      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = node.color;
      ctx.fill();
      ctx.lineWidth = 1 / scale;
      ctx.strokeStyle = colors.stroke;
      ctx.stroke();

      if (!node.resolved) {
        // Não resolvidos têm anel tracejado para não confundir com notas reais.
        ctx.beginPath();
        ctx.setLineDash([2 / scale, 2 / scale]);
        ctx.arc(x, y, radius + 1.5 / scale, 0, Math.PI * 2);
        ctx.lineWidth = 1 / scale;
        ctx.strokeStyle = colors.stroke;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (isHighlighted || isHovered) {
        ctx.beginPath();
        ctx.arc(x, y, radius + 2.5 / scale, 0, Math.PI * 2);
        ctx.lineWidth = (isHovered ? 2 : 1.5) / scale;
        ctx.strokeStyle = isHovered ? colors.label : colors.accent;
        ctx.stroke();
      }

      const fontSize = 10 / scale;
      ctx.font = `${fontSize}px 'Inter Variable', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = colors.label;
      ctx.fillText(truncateLabel(node.title || node.id), x, y + radius + 3 / scale);
      ctx.restore();
    },
    [activeHoveredId, colors, data.links, highlightId],
  );

  const paintPointerArea = useCallback(
    (
      node: NodeObject<GraphDisplayNode>,
      paintColor: string,
      ctx: CanvasRenderingContext2D,
    ) => {
      const x = node.x ?? 0;
      const y = node.y ?? 0;
      ctx.beginPath();
      ctx.arc(x, y, node.radius + 3, 0, Math.PI * 2);
      ctx.fillStyle = paintColor;
      ctx.fill();
    },
    [],
  );

  const linkColor = useCallback(
    (link: LinkObject<GraphDisplayNode, GraphDisplayLink>) => {
      if (!activeHoveredId) return colors.linkBase;
      const source = endpointId(link.source);
      const target = endpointId(link.target);
      const connected = source === activeHoveredId || target === activeHoveredId;
      return connected ? colors.linkActive : colors.linkDim;
    },
    [activeHoveredId, colors],
  );

  const linkWidth = useCallback(
    (link: LinkObject<GraphDisplayNode, GraphDisplayLink>) => {
      if (!activeHoveredId) return 0.6;
      const source = endpointId(link.source);
      const target = endpointId(link.target);
      return source === activeHoveredId || target === activeHoveredId ? 1.2 : 0.3;
    },
    [activeHoveredId],
  );

  // "after" desenha nossa camada por cima do círculo padrão. O modo "replace"
  // do force-graph atual faz restore extra do canvas e quebra o save/restore.
  return (
    <div
      ref={containerRef}
      className="graph-surface relative h-full w-full overflow-hidden"
    >
      {size.width > 0 && size.height > 0 ? (
        <ForceGraph2D<GraphDisplayNode, GraphDisplayLink>
          ref={graphRef}
          width={size.width}
          height={size.height}
          graphData={data}
          nodeId="id"
          linkSource="source"
          linkTarget="target"
          backgroundColor="transparent"
          // O accessor-fn trata string como nome de propriedade do nó; por isso
          // o modo precisa ser uma função que devolve "after".
          nodeCanvasObjectMode={() => 'after'}
          nodeColor={(node) => node.color}
          nodeCanvasObject={drawNode}
          nodePointerAreaPaint={paintPointerArea}
          nodeLabel={(node) => `${node.title}${node.resolved ? '' : ' (não resolvida)'}`}
          linkColor={linkColor}
          linkWidth={linkWidth}
          onNodeHover={(node) => setHoveredId(node ? String(node.id) : null)}
          onNodeClick={(node) => onNodeClick?.(node)}
          onEngineStop={() => graphRef.current?.zoomToFit(300, 48)}
          minZoom={0.3}
          maxZoom={8}
          // Congela a simulação depois de estabilizar para não gastar CPU.
          cooldownTicks={120}
          cooldownTime={5000}
          d3VelocityDecay={0.35}
        />
      ) : null}
    </div>
  );
}
