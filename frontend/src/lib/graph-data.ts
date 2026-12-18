import type { GraphEdge, GraphNode, GraphResponse } from '../api/types';

export type GraphColorMode = 'tag' | 'folder';

/** Paleta fixa e legível nos temas claro e escuro; a cor é estável por chave. */
export const NODE_PALETTE = [
  '#6b8afd',
  '#34c77b',
  '#e0a020',
  '#e86aa9',
  '#9b7df0',
  '#ef5a73',
  '#1cb8d4',
  '#ef8535',
] as const;

export const FALLBACK_NODE_COLOR = '#8b94a3';

export const MIN_NODE_RADIUS = 4;
export const NODE_RADIUS_STEP = 1.1;
export const MAX_NODE_RADIUS = 20;

export interface GraphDisplayNode extends GraphNode {
  color: string;
  radius: number;
  colorKey: string | null;
}

export type GraphDisplayLink = GraphEdge;

export interface ForceGraphData {
  nodes: GraphDisplayNode[];
  links: GraphDisplayLink[];
}

export function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

export function colorForKey(key: string | null): string {
  if (!key) return FALLBACK_NODE_COLOR;
  return NODE_PALETTE[hashString(key) % NODE_PALETTE.length]!;
}

function tagKey(node: GraphNode): string | null {
  const first = node.tags[0]?.trim();
  return first ? first : null;
}

function folderKey(path: string): string | null {
  const slash = path.indexOf('/');
  return slash === -1 ? null : path.slice(0, slash);
}

export function colorKeyForNode(node: GraphNode, mode: GraphColorMode): string | null {
  return mode === 'tag' ? tagKey(node) : folderKey(node.id);
}

/** Tamanho cresce com o degree, com teto para não dominar o grafo. */
export function nodeRadius(degree: number): number {
  const safeDegree = Number.isFinite(degree) ? Math.max(0, degree) : 0;
  return Math.min(MAX_NODE_RADIUS, MIN_NODE_RADIUS + safeDegree * NODE_RADIUS_STEP);
}

/**
 * Monta os dados que o force-graph pode mutar (ele adiciona x/y e troca
 * source/target por referências de nó), sem tocar nos dados do cache do Query.
 */
export function buildForceGraphData(
  graph: GraphResponse,
  colorMode: GraphColorMode,
): ForceGraphData {
  const nodes: GraphDisplayNode[] = graph.nodes.map((node) => {
    const colorKey = colorKeyForNode(node, colorMode);
    return {
      ...node,
      tags: [...node.tags],
      color: node.resolved ? colorForKey(colorKey) : FALLBACK_NODE_COLOR,
      radius: nodeRadius(node.degree),
      colorKey,
    };
  });

  const links: GraphDisplayLink[] = graph.edges.map((edge) => ({
    source: edge.source,
    target: edge.target,
  }));

  return { nodes, links };
}

/** Vizinhança de um nó (usada para destacar nó + vizinhos no hover). */
export function getNeighborIds(nodeId: string, edges: GraphEdge[]): Set<string> {
  const neighbors = new Set<string>();
  for (const edge of edges) {
    if (edge.source === nodeId && edge.target !== nodeId) neighbors.add(edge.target);
    if (edge.target === nodeId && edge.source !== nodeId) neighbors.add(edge.source);
  }
  return neighbors;
}

export function isLinkConnectedToNode(edge: GraphEdge, nodeId: string): boolean {
  return edge.source === nodeId || edge.target === nodeId;
}
