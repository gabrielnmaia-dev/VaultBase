import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NoteView } from './NoteView';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderNote(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <NoteView path={path} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('NoteView', () => {
  it('mostra 404 de nota não encontrada e permite tentar novamente', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/notes')) return Promise.resolve(jsonResponse([]));
      return Promise.resolve(jsonResponse({ detail: 'nota não encontrada' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderNote('sumiu.md');

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Nota não encontrada.'),
    );
    expect(screen.getByText('sumiu.md')).toBeInTheDocument();

    const callsBefore = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/notes/sumiu.md'),
    ).length;
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(([url]) => String(url).includes('/notes/sumiu.md'))
          .length,
      ).toBeGreaterThan(callsBefore),
    );
  });

  it('mostra erro de caminho inválido (422) e mantém a nota visível em sucesso', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/notes')) {
        return Promise.resolve(jsonResponse([{ path: 'ok.md', title: 'OK' }]));
      }
      if (url.includes('..')) {
        return Promise.resolve(jsonResponse({ detail: 'path fora da vault' }, 422));
      }
      return Promise.resolve(
        jsonResponse({
          path: 'ok.md',
          title: 'Nota OK',
          body: 'Conteúdo com [[Outra]] e <script>x</script>',
          updated_at: 1,
          tags: ['dev'],
          props: {},
          links: ['Outra'],
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = renderNote('../fora.md');
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Caminho ou parâmetro inválido: path fora da vault',
      ),
    );
    first.unmount();

    renderNote('ok.md');
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Nota OK' })).toBeInTheDocument(),
    );
    expect(screen.getByText('dev')).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
  });
});
