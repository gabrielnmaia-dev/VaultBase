import { describe, expect, it } from 'vitest';

import type { GraphResponse } from '../api/types';
import {
  buildForceGraphData,
  colorForKey,
  getNeighborIds,
  isLinkConnectedToNode,
  MAX_NODE_RADIUS,
  MIN_NODE_RADIUS,
  nodeRadius,
  NODE_PALETTE,
} from './graph-data';

const sampleGraph: GraphResponse = {
  nodes: [
    { id: 'a.md', title: 'A', tags: ['dev'], degree: 2, resolved: true },
    { id: 'sub/b.md', title: 'B', tags: ['ia'], degree: 1, resolved: true },
    { id: 'c.md', title: 'C', tags: [], degree: 0, resolved: true },
    { id: 'unresolved:x', title: 'X', tags: [], degree: 1, resolved: false },
  ],
  edges: [
    { source: 'a.md', target: 'sub/b.md' },
    { source: 'a.md', target: 'c.md' },
    { source: 'c.md', target: 'a.md' },
  ],
  truncated: false,
};

describe('transformação do grafo', () => {
  it('colore por primeira tag e é estável para a mesma tag', () => {
    const data = buildForceGraphData(sampleGraph, 'tag');
    const a = data.nodes.find((node) => node.id === 'a.md')!;
    const b = data.nodes.find((node) => node.id === 'sub/b.md')!;
    const c = data.nodes.find((node) => node.id === 'c.md')!;

    expect(a.colorKey).toBe('dev');
    expect(a.color).toBe(colorForKey('dev'));
    expect(b.color).toBe(colorForKey('ia'));
    expect(a.color).not.toBe(b.color);
    expect(c.colorKey).toBeNull();
    expect(c.color).not.toBe(NODE_PALETTE[0]);
  });

  it('colore por pasta de primeiro nível quando o modo é folder', () => {
    const data = buildForceGraphData(sampleGraph, 'folder');
    const a = data.nodes.find((node) => node.id === 'a.md')!;
    const b = data.nodes.find((node) => node.id === 'sub/b.md')!;

    expect(a.colorKey).toBeNull();
    expect(b.colorKey).toBe('sub');
    expect(b.color).toBe(colorForKey('sub'));
  });

  it('define tamanho proporcional ao degree com teto', () => {
    expect(nodeRadius(0)).toBe(MIN_NODE_RADIUS);
    expect(nodeRadius(2)).toBeGreaterThan(nodeRadius(1));
    expect(nodeRadius(1000)).toBe(MAX_NODE_RADIUS);

    const data = buildForceGraphData(sampleGraph, 'tag');
    expect(data.nodes.find((node) => node.id === 'a.md')!.radius).toBe(nodeRadius(2));
    expect(data.nodes.find((node) => node.id === 'c.md')!.radius).toBe(nodeRadius(0));
  });

  it('copia nós e arestas para não mutar o cache e mantém não resolvidos', () => {
    const data = buildForceGraphData(sampleGraph, 'tag');
    expect(data.nodes).not.toBe(sampleGraph.nodes);
    expect(data.links).not.toBe(sampleGraph.edges);
    expect(data.nodes[0]).not.toBe(sampleGraph.nodes[0]);
    expect(data.links[0]).not.toBe(sampleGraph.edges[0]);
    const unresolved = data.nodes.find((node) => node.id === 'unresolved:x')!;
    expect(unresolved.resolved).toBe(false);
  });

  it('destaca o nó e seus vizinhos no hover', () => {
    const neighbors = getNeighborIds('a.md', sampleGraph.edges);
    expect([...neighbors].sort()).toEqual(['c.md', 'sub/b.md']);
    expect(neighbors.has('a.md')).toBe(false);
    expect(isLinkConnectedToNode(sampleGraph.edges[0]!, 'a.md')).toBe(true);
    expect(isLinkConnectedToNode(sampleGraph.edges[0]!, 'c.md')).toBe(false);
  });
});
