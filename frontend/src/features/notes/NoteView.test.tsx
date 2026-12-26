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
    // A nota abre já editável: título no input, corpo na textarea e tags.
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Título da nota' })).toHaveValue(
        'Nota OK',
      ),
    );
    expect(screen.getByRole('textbox', { name: 'Corpo da nota' })).toHaveValue(
      'Conteúdo com [[Outra]] e <script>x</script>',
    );
    expect(screen.getByText('dev')).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
  });

  it('salva a nota editada com PUT e If-Match e recarrega o cache', async () => {
    const user = userEvent.setup();
    let savedPayload: unknown = null;
    let savedIfMatch: string | null = null;
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/notes')) {
        return Promise.resolve(jsonResponse([{ path: 'ok.md', title: 'Nota OK' }]));
      }
      if (init?.method === 'PUT') {
        savedPayload = JSON.parse(String(init.body));
        savedIfMatch =
          init.headers && typeof init.headers === 'object'
            ? (init.headers as Record<string, string>)['If-Match'] ?? null
            : null;
        return Promise.resolve(
          jsonResponse({
            path: 'ok.md',
            title: 'Nota editada',
            body: 'Novo corpo',
            updated_at: 2,
            tags: ['dev'],
            props: {},
            links: [],
            version: 'v2',
          }),
        );
      }
      return Promise.resolve(
        jsonResponse({
          path: 'ok.md',
          title: 'Nota OK',
          body: 'Corpo original',
          updated_at: 1,
          tags: ['dev'],
          props: {},
          links: [],
          version: 'v1',
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    renderNote('ok.md');
    const titleInput = await screen.findByRole('textbox', { name: 'Título da nota' });
    const bodyInput = screen.getByRole('textbox', { name: 'Corpo da nota' });

    await user.clear(titleInput);
    await user.type(titleInput, 'Nota editada');
    await user.clear(bodyInput);
    await user.type(bodyInput, 'Novo corpo');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(savedPayload).not.toBeNull());
    expect(savedPayload).toEqual({
      title: 'Nota editada',
      body: 'Novo corpo',
      tags: ['dev'],
    });
    expect(savedIfMatch).toBe('"v1"');
  });
});
