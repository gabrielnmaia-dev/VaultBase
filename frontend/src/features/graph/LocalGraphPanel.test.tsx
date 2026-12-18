import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { GraphResponse } from '../../api/types';
import { LocalGraphPanel } from './LocalGraphPanel';

// Substitui o canvas por botões para inspecionar dados e clique sem WebGL.
vi.mock('./GraphCanvas', () => ({
  GraphCanvas: ({
    data,
    highlightId,
    onNodeClick,
  }: {
    data: { nodes: { id: string; title: string; resolved: boolean }[] };
    highlightId?: string | null;
    onNodeClick?: (node: { id: string; resolved: boolean }) => void;
  }) => (
    <div data-testid="graph-canvas" data-highlight={highlightId ?? ''}>
      {data.nodes.map((node) => (
        <button key={node.id} type="button" onClick={() => onNodeClick?.(node)}>
          {node.title}
        </button>
      ))}
    </div>
  ),
}));

function jsonResponse(body: GraphResponse) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocalGraphPanel path="ideia.md" />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = '';
});

describe('LocalGraphPanel', () => {
  it('carrega profundidade 2, permite mudar para 3 e navega ao clicar em vizinho', async () => {
    const user = userEvent.setup();
    const graph: GraphResponse = {
      nodes: [
        { id: 'ideia.md', title: 'Ideia', tags: ['dev'], degree: 1, resolved: true },
        { id: 'sub/Alvo.md', title: 'Alvo', tags: [], degree: 1, resolved: true },
        { id: 'unresolved:x', title: 'x', tags: [], degree: 1, resolved: false },
      ],
      edges: [
        { source: 'ideia.md', target: 'sub/Alvo.md' },
        { source: 'ideia.md', target: 'unresolved:x' },
      ],
      truncated: false,
    };
    const fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(jsonResponse(graph)));
    vi.stubGlobal('fetch', fetchMock);

    renderPanel();

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Alvo' })).toBeInTheDocument(),
    );
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/graph/local?path=ideia.md&depth=2');
    expect(screen.getByTestId('graph-canvas')).toHaveAttribute(
      'data-highlight',
      'ideia.md',
    );

    const depthThree = screen.getByRole('button', { name: '3' });
    expect(depthThree).toHaveAttribute('aria-pressed', 'false');
    await user.click(depthThree);
    expect(depthThree).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url]) => url === '/api/graph/local?path=ideia.md&depth=3',
        ),
      ).toBe(true),
    );

    // Nó não resolvido não navega.
    await user.click(screen.getByRole('button', { name: 'x' }));
    expect(window.location.hash).toBe('');

    await user.click(screen.getByRole('button', { name: 'Alvo' }));
    expect(window.location.hash).toBe('#/note/sub/Alvo.md');
  });

  it('mostra mensagem quando a nota não tem vizinhos', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        nodes: [{ id: 'ideia.md', title: 'Ideia', tags: [], degree: 0, resolved: true }],
        edges: [],
        truncated: false,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderPanel();

    await waitFor(() =>
      expect(
        screen.getByText('Esta nota ainda não tem links para outras notas.'),
      ).toBeInTheDocument(),
    );
  });
});
