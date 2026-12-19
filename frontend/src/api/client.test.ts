import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ApiError,
  buildQuery,
  createNote,
  getBacklinks,
  getGraph,
  getLocalGraph,
  getNote,
  isNetworkError,
  searchNotes,
  updateNote,
} from './client';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('cliente da API', () => {
  it('chama /api/notes e codifica cada segmento do caminho', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        path: 'sub/Minha Nota.md',
        title: 'Minha Nota',
        body: '',
        updated_at: 1,
        tags: [],
        props: {},
        links: [],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await getNote('sub/Minha Nota.md');

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/notes/sub/Minha%20Nota.md',
      expect.objectContaining({
        headers: expect.objectContaining({ Accept: 'application/json' }),
      }),
    );
  });

  it('monta query string do grafo com os nomes do contrato', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ nodes: [], edges: [], truncated: false }));
    vi.stubGlobal('fetch', fetchMock);

    await getGraph({
      tag: 'dev',
      folder: 'sub',
      includeUnresolved: true,
      includeOrphans: false,
      maxNodes: 300,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/graph?tag=dev&folder=sub&include_unresolved=true&include_orphans=false&max_nodes=300',
      expect.anything(),
    );
  });

  it('omite parâmetros vazios e codifica path do grafo local na query', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ nodes: [], edges: [], truncated: false }));
    vi.stubGlobal('fetch', fetchMock);

    await getLocalGraph({ path: 'sub/Minha Nota.md', depth: 2 });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/graph/local?path=sub%2FMinha+Nota.md&depth=2',
      expect.anything(),
    );
    expect(buildQuery({ q: '', tag: undefined, limit: 0 })).toBe('?limit=0');
  });

  it('monta a busca com q, tag, limit e offset', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    await searchNotes({ q: 'c++', tag: 'dev', limit: 10, offset: 5 });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/search?q=c%2B%2B&tag=dev&limit=10&offset=5',
      expect.anything(),
    );
  });

  it('cria nota com POST /notes e envia o payload JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          path: 'Projetos/Ideia.md',
          title: 'Ideia',
          body: '',
          updated_at: 1,
          version: 'v1',
          tags: [],
          props: {},
          links: [],
        },
        201,
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await createNote({ title: 'Ideia', folder: 'Projetos', tags: ['dev'] });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/notes',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ title: 'Ideia', folder: 'Projetos', tags: ['dev'] }),
      }),
    );
  });

  it('atualiza nota com PUT e If-Match normalizado', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        path: 'sub/Nota.md',
        title: 'Nota',
        body: 'novo',
        updated_at: 2,
        version: 'v2',
        tags: [],
        props: {},
        links: [],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await updateNote(
      'sub/Nota.md',
      { title: 'Nota', body: 'novo', tags: [], set: { status: 'feito' }, unset: [] },
      'v1',
    );

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/notes/sub/Nota.md',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({ 'If-Match': '"v1"' }),
        body: JSON.stringify({
          title: 'Nota',
          body: 'novo',
          tags: [],
          set: { status: 'feito' },
          unset: [],
        }),
      }),
    );
  });

  it('converte resposta de erro em ApiError com status e detalhe', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ detail: 'nota não encontrada' }, 404)),
    );

    await expect(getNote('nao-existe.md')).rejects.toMatchObject({
      status: 404,
      detail: 'nota não encontrada',
    });
  });

  it('formata erros de validação 422 do FastAPI', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ detail: [{ msg: 'inválido' }] }, 422)),
    );

    const error = await getNote('a.md').catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(422);
    expect((error as ApiError).detail).toBe('inválido');
  });

  it('classifica falha de rede como backend fora do ar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const error = await getNote('a.md').catch((err: unknown) => err);

    expect(isNetworkError(error)).toBe(true);
    expect((error as ApiError).status).toBeNull();
  });

  it('trata 502/503/504 do proxy como backend indisponível', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502 })));

    const error = await getNote('a.md').catch((err: unknown) => err);

    expect(isNetworkError(error)).toBe(true);
    expect((error as ApiError).detail).toContain('127.0.0.1:8000');
  });

  it('serializa requisições concorrentes e retoma a fila após erro', async () => {
    let releaseFirst: (() => void) | undefined;
    const firstResponse = new Promise<Response>((resolve) => {
      releaseFirst = () =>
        resolve(
          jsonResponse({
            path: 'a.md',
            title: 'A',
            body: '',
            updated_at: 1,
            tags: [],
            props: {},
            links: [],
          }),
        );
    });
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => firstResponse)
      .mockResolvedValueOnce(new Response('', { status: 500 }))
      .mockResolvedValueOnce(jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    const first = getNote('a.md');
    const second = getBacklinks('b.md');
    const third = getBacklinks('c.md');

    // Nada além da primeira requisição pode ter saído antes dela terminar.
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    releaseFirst?.();
    await first;
    await expect(second).rejects.toBeInstanceOf(ApiError);
    await expect(third).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
