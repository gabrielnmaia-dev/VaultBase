import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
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
          version: 'v1',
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
    expect(screen.getAllByText('dev').length).toBeGreaterThan(0);
    expect(document.querySelector('script')).toBeNull();
  });

  it('edita título, corpo, tags e propriedades e salva com If-Match', async () => {
    const user = userEvent.setup();
    let sentPayload: unknown = null;
    let sentHeaders: Record<string, string> | null = null;
    const note = {
      path: 'ok.md',
      title: 'Nota OK',
      body: 'Conteúdo antigo',
      updated_at: 1,
      version: 'v1',
      tags: ['dev'],
      props: { status: 'rascunho' },
      links: [],
    };
    const updated = {
      ...note,
      title: 'Nota Editada',
      body: 'Novo **corpo**',
      updated_at: 2,
      version: 'v2',
      tags: ['dev', 'novo'],
      props: { status: 'feito', prioridade: '2' },
    };

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/notes')) {
        return Promise.resolve(jsonResponse([{ path: 'ok.md', title: 'Nota OK' }]));
      }
      if (init?.method === 'PUT') {
        sentPayload = JSON.parse(String(init.body));
        sentHeaders = init.headers as Record<string, string>;
        return Promise.resolve(jsonResponse(updated));
      }
      return Promise.resolve(jsonResponse(note));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderNote('ok.md');
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Nota OK' })).toBeInTheDocument(),
    );

    await user.click(screen.getByRole('button', { name: 'Editar nota' }));

    const titleInput = screen.getByLabelText('Título');
    await user.clear(titleInput);
    await user.type(titleInput, 'Nota Editada');

    const bodyInput = screen.getByLabelText('Conteúdo da nota (Markdown)');
    await user.clear(bodyInput);
    await user.type(bodyInput, 'Novo **corpo**');

    const tagsInput = screen.getByLabelText(/Tags/);
    await user.clear(tagsInput);
    await user.type(tagsInput, 'dev, novo');

    const statusInput = screen.getByLabelText('Valor da propriedade status');
    await user.clear(statusInput);
    await user.type(statusInput, 'feito');

    await user.click(screen.getByRole('button', { name: 'Adicionar propriedade' }));
    const keyInputs = screen.getAllByLabelText('Nome da propriedade');
    await user.type(keyInputs[keyInputs.length - 1], 'prioridade');
    const valueInputs = screen.getAllByLabelText(/Valor da propriedade/);
    await user.type(valueInputs[valueInputs.length - 1], '2');

    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Nota Editada' })).toBeInTheDocument(),
    );
    expect(sentPayload).toEqual({
      title: 'Nota Editada',
      body: 'Novo **corpo**',
      tags: ['dev', 'novo'],
      set: { status: 'feito', prioridade: '2' },
      unset: [],
    });
    expect(sentHeaders).toEqual(expect.objectContaining({ 'If-Match': '"v1"' }));
    expect(screen.getByRole('status')).toHaveTextContent('Nota salva com sucesso.');
  });

  it('pede confirmação antes de descartar alterações não salvas', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/notes')) return Promise.resolve(jsonResponse([]));
      return Promise.resolve(
        jsonResponse({
          path: 'ok.md',
          title: 'Nota OK',
          body: 'Corpo',
          updated_at: 1,
          version: 'v1',
          tags: [],
          props: {},
          links: [],
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    renderNote('ok.md');
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Nota OK' })).toBeInTheDocument(),
    );

    await user.click(screen.getByRole('button', { name: 'Editar nota' }));
    await user.type(screen.getByLabelText('Título'), ' alterado');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    const confirmGroup = screen.getByRole('group', { name: 'Confirmar descarte' });
    expect(confirmGroup).toHaveTextContent('Descartar as alterações não salvas?');
    await user.click(within(confirmGroup).getByRole('button', { name: 'Descartar' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Nota OK' })).toBeInTheDocument(),
    );
    expect(
      screen.queryByRole('button', { name: 'Salvar alterações' }),
    ).not.toBeInTheDocument();
  });

  it('mostra conflito 412 e permite recarregar a nota do disco', async () => {
    const user = userEvent.setup();
    let getCount = 0;
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/notes')) return Promise.resolve(jsonResponse([]));
      if (init?.method === 'PUT') {
        return Promise.resolve(
          jsonResponse({ detail: 'a nota foi alterada no disco' }, 412),
        );
      }
      getCount += 1;
      return Promise.resolve(
        jsonResponse({
          path: 'ok.md',
          title: getCount === 1 ? 'Nota OK' : 'Nota Atualizada no Disco',
          body: 'Corpo',
          updated_at: 1,
          version: `v${getCount}`,
          tags: [],
          props: {},
          links: [],
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    renderNote('ok.md');
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Nota OK' })).toBeInTheDocument(),
    );

    await user.click(screen.getByRole('button', { name: 'Editar nota' }));
    await user.type(screen.getByLabelText('Título'), ' local');
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('A nota foi alterada no disco'),
    );

    await user.click(screen.getByRole('button', { name: 'Recarregar do disco' }));
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Nota Atualizada no Disco' }),
      ).toBeInTheDocument(),
    );
  });
});
