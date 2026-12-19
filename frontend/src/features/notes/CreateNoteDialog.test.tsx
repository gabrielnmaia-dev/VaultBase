import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CreateNoteDialog } from './CreateNoteDialog';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderDialog(onOpenChange = vi.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <CreateNoteDialog open onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  );
  return onOpenChange;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = '';
});

describe('CreateNoteDialog', () => {
  it('valida título obrigatório antes de chamar a API', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderDialog();

    await user.click(screen.getByRole('button', { name: 'Criar nota' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Informe um título para criar a nota.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('cria a nota e navega para o arquivo criado', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          path: 'Projetos/Ideia.md',
          title: 'Ideia',
          body: 'Rascunho',
          updated_at: 1,
          version: 'v1',
          tags: ['dev'],
          props: {},
          links: [],
        },
        201,
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderDialog(onOpenChange);

    await user.type(screen.getByLabelText('Título'), 'Ideia');
    await user.type(screen.getByLabelText(/Pasta/), 'Projetos');
    await user.type(screen.getByLabelText(/Tags/), 'dev, dev, ideias');
    await user.type(screen.getByLabelText(/Conteúdo inicial/), 'Rascunho');

    expect(screen.getByText('Projetos/Ideia.md')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Criar nota' }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(window.location.hash).toBe('#/note/Projetos/Ideia.md');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/notes',
      expect.objectContaining({ method: 'POST' }),
    );
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      title: 'Ideia',
      folder: 'Projetos',
      body: 'Rascunho',
      tags: ['dev', 'ideias'],
    });
  });

  it('mostra erro da API sem fechar o diálogo', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ detail: 'já existe uma nota em Projetos/Ideia.md' }, 409),
        ),
    );
    renderDialog(onOpenChange);

    await user.type(screen.getByLabelText('Título'), 'Ideia');
    await user.type(screen.getByLabelText(/Pasta/), 'Projetos');
    await user.click(screen.getByRole('button', { name: 'Criar nota' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'já existe uma nota em Projetos/Ideia.md',
      ),
    );
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
