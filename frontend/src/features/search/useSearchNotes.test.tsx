import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useSearchNotes } from './useSearchNotes';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useSearchNotes', () => {
  it('fica idle sem consulta e faz debounce antes de chamar a API', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse([
          { path: 'ideia.md', title: 'Ideia', snippet: 'sobre obsidian', score: -1 },
        ]),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { result, rerender } = renderHook(
      ({ query }) => useSearchNotes(query, { delayMs: 40 }),
      { initialProps: { query: '' }, wrapper: createWrapper() },
    );

    expect(result.current.status).toBe('idle');
    expect(fetchMock).not.toHaveBeenCalled();

    rerender({ query: 'obs' });
    expect(result.current.status).toBe('loading');
    expect(fetchMock).not.toHaveBeenCalled();

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/search?q=obs&limit=20',
      expect.objectContaining({ headers: expect.anything() }),
    );

    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.results).toHaveLength(1);
    expect(result.current.results[0]!.title).toBe('Ideia');
  });

  it('expõe estado vazio', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    const { result, rerender } = renderHook(
      ({ query }) => useSearchNotes(query, { delayMs: 10 }),
      { initialProps: { query: '' }, wrapper: createWrapper() },
    );

    rerender({ query: 'inexistente' });
    await waitFor(() => expect(result.current.status).toBe('empty'));
    expect(result.current.results).toEqual([]);
  });

  it('expõe estado de erro e permite tentar novamente', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(
        jsonResponse([{ path: 'a.md', title: 'A', snippet: 'ok', score: -1 }]),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { result, rerender } = renderHook(
      ({ query }) => useSearchNotes(query, { delayMs: 10 }),
      { initialProps: { query: '' }, wrapper: createWrapper() },
    );

    rerender({ query: 'erro' });
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toBeTruthy();

    result.current.retry();
    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
