import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CommandPalette } from './CommandPalette';

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderPalette(onOpenChange = vi.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <CommandPalette open onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  );
  return { onOpenChange };
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = '';
});

describe('CommandPalette', () => {
  it('busca com debounce, mostra snippet como texto e abre a nota com Enter', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse([
        {
          path: 'sub/Ideia.md',
          title: 'Ideia',
          snippet: '<b>obsidian</b> é citado no corpo',
          score: -1,
        },
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { onOpenChange } = renderPalette();
    const input = screen.getByRole('textbox', { name: 'Buscar notas' });
    await user.type(input, 'obs');

    expect(screen.getByText('Buscando…')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('option', { name: /Ideia/ })).toBeInTheDocument(),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/search?q=obs&limit=20');

    // Snippet é texto puro: a tag <b> precisa aparecer literal, sem elemento <b>.
    const snippet = screen.getByText('<b>obsidian</b> é citado no corpo');
    expect(snippet.closest('b')).toBeNull();
    expect(snippet.tagName).toBe('SPAN');

    await user.keyboard('{Enter}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(window.location.hash).toBe('#/note/sub/Ideia.md');
  });

  it('navega resultados com as setas e mostra estado vazio', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse([
          { path: 'a.md', title: 'Alpha', snippet: 'primeiro', score: -2 },
          { path: 'b.md', title: 'Beta', snippet: 'segundo', score: -1 },
        ]),
      )
      .mockResolvedValueOnce(jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    renderPalette();
    const input = screen.getByRole('textbox', { name: 'Buscar notas' });
    await user.type(input, 'a');
    await waitFor(() =>
      expect(screen.getByRole('option', { name: /Alpha/ })).toBeInTheDocument(),
    );

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: /Beta/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await user.clear(input);
    await user.type(input, 'zzz');
    await waitFor(() =>
      expect(screen.getByText(/Nenhuma nota encontrada para “zzz”/)).toBeInTheDocument(),
    );
  });
});
