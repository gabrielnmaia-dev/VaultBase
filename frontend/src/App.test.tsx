import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';

const NOTES = [
  { path: 'Diário.md', title: 'Diário', updated_at: 1 },
  { path: 'Pessoal/Projetos.md', title: 'Projetos', updated_at: 2 },
];

function jsonResponse(data: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

function noteDetail(path: string, title: string) {
  return {
    path,
    title,
    body: `# ${title}\n\nConteúdo de **${title}**.`,
    updated_at: 10,
    version: 'v1',
    tags: ['teste'],
    props: {},
    links: [],
  };
}

type FetchMock = ReturnType<typeof vi.fn>;

function installFetchMock(notes = NOTES): FetchMock {
  const fetchMock = vi.fn().mockImplementation((input: string, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url.endsWith('/health')) return jsonResponse({ status: 'ok' });
    if (url.includes('/version/latest')) return jsonResponse(null);
    if (url.endsWith('/tags')) return jsonResponse(['teste']);
    if (url.endsWith('/databases')) return jsonResponse([]);
    if (url.endsWith('/notes') && method === 'POST') {
      const payload = JSON.parse(String(init?.body ?? '{}')) as {
        title: string;
        folder?: string;
      };
      const fileName = `${payload.title}.md`;
      const path = payload.folder ? `${payload.folder}/${fileName}` : fileName;
      return jsonResponse(noteDetail(path, payload.title), 201);
    }
    if (url.endsWith('/notes')) return jsonResponse(notes);
    if (url.includes('/backlinks')) return jsonResponse([]);
    if (url.includes('/graph/local')) {
      return jsonResponse({ nodes: [], edges: [], truncated: false });
    }
    if (url.includes('/local-graph')) {
      return jsonResponse({ nodes: [], edges: [] });
    }
    const noteMatch = /\/notes\/(.+)$/.exec(url);
    if (noteMatch) {
      const path = decodeURIComponent(noteMatch[1] ?? '');
      const summary = notes.find((note) => note.path === path);
      return jsonResponse(noteDetail(path, summary?.title ?? path));
    }
    return jsonResponse([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  installFetchMock();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = '';
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('App shell', () => {
  it('renderiza o shell com sidebar, tela inicial vazia e painel direito fechado', async () => {
    render(<App />);

    expect(
      screen.getByRole('complementary', { name: 'Barra lateral' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('tablist', { name: 'Seções da barra lateral' }),
    ).toBeInTheDocument();

    expect(
      await screen.findByRole('heading', { name: 'Nenhuma nota aberta' }),
    ).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).getByRole('button', { name: 'Nova nota' })).toBeInTheDocument();
    expect(
      within(main).getByRole('button', { name: 'Abrir nota recente' }),
    ).toBeDisabled();
    expect(within(main).getByRole('button', { name: 'Abrir grafo' })).toBeInTheDocument();

    // Painel direito nasce fechado e só aparece depois de aberto pelo usuário.
    expect(
      screen.queryByRole('complementary', { name: 'Painel da nota' }),
    ).not.toBeInTheDocument();

    expect(screen.getByRole('contentinfo', { name: 'Barra de status' })).toBeInTheDocument();
    expect(await screen.findByText('Backend online')).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('mostra as seções da sidebar e a árvore de notas', async () => {
    const user = userEvent.setup();
    render(<App />);

    const filesPanel = await screen.findByRole('tree', { name: 'Árvore de arquivos' });
    expect(within(filesPanel).getByText('Diário')).toBeInTheDocument();
    expect(within(filesPanel).getByText('Pessoal')).toBeInTheDocument();

    // Aba Busca.
    await user.click(screen.getByRole('tab', { name: 'Busca' }));
    expect(screen.getByRole('searchbox', { name: 'Buscar notas' })).toBeInTheDocument();

    // Aba Databases.
    await user.click(screen.getByRole('tab', { name: 'Databases' }));
    expect(await screen.findByText('Nenhuma database ainda')).toBeInTheDocument();
  });

  it('troca o tema em Configurações e persiste a escolha', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Configurações' }));
    expect(
      await screen.findByRole('heading', { name: 'Configurações' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Aparência' }));
    const select = screen.getByRole('combobox', { name: 'Tema' });
    expect(select).toHaveValue('dark');

    await user.selectOptions(select, 'light');
    await waitFor(() =>
      expect(document.documentElement.dataset.theme).toBe('light'),
    );
    expect(window.localStorage.getItem('vaultbase:theme')).toBe('light');
  });
});

describe('Abas e navegação', () => {
  it('abre notas em abas, reutiliza a aba existente e fecha', async () => {
    const user = userEvent.setup();
    render(<App />);

    const tree = await screen.findByRole('tree', { name: 'Árvore de arquivos' });
    await user.click(within(tree).getByRole('button', { name: 'Diário' }));

    await waitFor(() => expect(window.location.hash).toBe('#/note/Di%C3%A1rio.md'));
    expect(await screen.findByRole('tab', { name: /Diário/ })).toBeInTheDocument();

    // Clicar de novo na mesma nota apenas ativa a aba existente (sem duplicar).
    await user.click(within(tree).getByRole('button', { name: 'Diário' }));
    expect(screen.getAllByRole('tab', { name: /Diário/ })).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Fechar Diário' }));
    expect(screen.queryByRole('tab', { name: /Diário/ })).not.toBeInTheDocument();
    expect(window.location.hash).toBe('#/');
  });

  it('abre em nova aba com Ctrl+clique e fecha com o botão do meio', async () => {
    const user = userEvent.setup();
    render(<App />);

    const tree = await screen.findByRole('tree', { name: 'Árvore de arquivos' });
    await user.click(within(tree).getByRole('button', { name: 'Diário' }));
    await screen.findByRole('tab', { name: /Diário/ });

    fireEvent.click(within(tree).getByRole('button', { name: 'Projetos' }), {
      ctrlKey: true,
    });
    expect(await screen.findByRole('tab', { name: /Projetos/ })).toBeInTheDocument();
    const tabList = screen.getByRole('tablist', { name: 'Abas abertas' });
    expect(within(tabList).getAllByRole('tab')).toHaveLength(2);

    const projetosTab = screen.getByRole('tab', { name: /Projetos/ });
    fireEvent(
      projetosTab,
      new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('tab', { name: /Projetos/ })).not.toBeInTheDocument(),
    );
    expect(window.location.hash).toBe('#/note/Di%C3%A1rio.md');
  });

  it('volta e avança no histórico das abas', async () => {
    const user = userEvent.setup();
    render(<App />);

    const tree = await screen.findByRole('tree', { name: 'Árvore de arquivos' });
    await user.click(within(tree).getByRole('button', { name: 'Diário' }));
    await waitFor(() => expect(window.location.hash).toBe('#/note/Di%C3%A1rio.md'));
    await user.click(within(tree).getByRole('button', { name: 'Projetos' }));
    await waitFor(() => expect(window.location.hash).toContain('Projetos.md'));

    const back = screen.getByRole('button', { name: 'Voltar' });
    const forward = screen.getByRole('button', { name: 'Avançar' });
    expect(forward).toBeDisabled();

    await user.click(back);
    await waitFor(() => expect(window.location.hash).toBe('#/note/Di%C3%A1rio.md'));
    expect(forward).toBeEnabled();

    await user.click(back);
    await waitFor(() => expect(window.location.hash).toBe('#/'));
    expect(back).toBeDisabled();

    await user.click(forward);
    await waitFor(() => expect(window.location.hash).toBe('#/note/Di%C3%A1rio.md'));
    await user.click(forward);
    await waitFor(() => expect(window.location.hash).toContain('Projetos.md'));
    expect(forward).toBeDisabled();
  });

  it('cria uma nota pelo diálogo e abre a nova aba', async () => {
    const user = userEvent.setup();
    const fetchMock = installFetchMock();
    render(<App />);

    const main = await screen.findByRole('main');
    await user.click(within(main).getByRole('button', { name: 'Nova nota' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Título da nota'), 'Ideias');
    await user.click(within(dialog).getByRole('button', { name: 'Criar' }));

    await waitFor(() =>
      expect(window.location.hash).toBe('#/note/Ideias.md'),
    );
    expect(await screen.findByRole('tab', { name: /Ideias/ })).toBeInTheDocument();
    const postCall = fetchMock.mock.calls.find(
      ([url, init]) =>
        String(url).endsWith('/notes') &&
        (init as RequestInit | undefined)?.method === 'POST',
    );
    expect(postCall).toBeTruthy();
    expect(JSON.parse(String((postCall?.[1] as RequestInit).body))).toEqual({
      title: 'Ideias',
    });
  });
});

describe('Painel direito e layout', () => {
  it('abre o painel direito e lembra o estado escolhido', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);

    expect(
      screen.queryByRole('complementary', { name: 'Painel da nota' }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Alternar painel direito' }));
    const panel = await screen.findByRole('complementary', { name: 'Painel da nota' });
    expect(panel).toBeInTheDocument();
    expect(within(panel).getByRole('tab', { name: 'Sumário' })).toBeInTheDocument();

    await waitFor(() => {
      const raw = window.localStorage.getItem('vaultbase:layout');
      expect(raw).toBeTruthy();
      const envelope = JSON.parse(raw ?? '{}') as {
        schemaVersion: number;
        data: { rightPanelOpen: boolean };
      };
      expect(envelope.schemaVersion).toBe(1);
      expect(envelope.data.rightPanelOpen).toBe(true);
    });

    unmount();
    render(<App />);
    expect(
      await screen.findByRole('complementary', { name: 'Painel da nota' }),
    ).toBeInTheDocument();
  });

  it('recolhe a sidebar sem esconder o conteúdo e permite expandir de novo', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Nenhuma nota aberta' }),
    ).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Recolher barra lateral' })[0]);
    await waitFor(() => {
      const raw = window.localStorage.getItem('vaultbase:layout');
      const envelope = JSON.parse(raw ?? '{}') as {
        data: { sidebarCollapsed: boolean };
      };
      expect(envelope.data.sidebarCollapsed).toBe(true);
    });

    // O bug original escondia o conteúdo porque a coluna da sidebar virava 0px
    // e o conteúdo caía nela. O shell precisa continuar visível e oferecer a
    // expansão pela borda.
    const main = screen.getByRole('main');
    expect(within(main).getByRole('heading', { name: 'Nenhuma nota aberta' })).toBeInTheDocument();
    const shell = container.querySelector('.app-shell');
    expect(shell).toHaveAttribute('data-sidebar-collapsed', 'true');
    expect(
      (shell as HTMLElement).style.getPropertyValue('--vb-sidebar-track'),
    ).not.toBe('0px');

    const expand = screen.getByRole('button', { name: 'Expandir barra lateral' });
    await user.click(expand);
    expect(
      await screen.findByRole('heading', { name: 'Nenhuma nota aberta' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recolher barra lateral' })).toBeInTheDocument();
  });

  it('expõe atalhos visíveis para o grafo global e para o grafo local da nota', async () => {
    const user = userEvent.setup();
    render(<App />);

    const graphNav = await screen.findByRole('navigation', { name: 'Grafos' });
    const globalButton = within(graphNav).getByRole('button', { name: 'Grafo global' });
    const localButton = within(graphNav).getByRole('button', { name: 'Grafo local' });
    expect(globalButton).toBeEnabled();
    expect(localButton).toBeDisabled();

    await user.click(globalButton);
    await waitFor(() => expect(window.location.hash).toBe('#/graph'));
    expect(await screen.findByRole('tab', { name: /Grafo/ })).toBeInTheDocument();

    // O grafo local fica disponível quando há uma nota ativa.
    await user.click(
      within(await screen.findByRole('tree', { name: 'Árvore de arquivos' })).getByRole(
        'button',
        { name: 'Diário' },
      ),
    );
    await waitFor(() => expect(window.location.hash).toContain('Di%C3%A1rio.md'));
    expect(within(graphNav).getByRole('button', { name: 'Grafo local' })).toBeEnabled();
    await user.click(within(graphNav).getByRole('button', { name: 'Grafo local' }));
    const panel = await screen.findByRole('complementary', { name: 'Painel da nota' });
    expect(within(panel).getByRole('tab', { name: 'Grafo local' })).toBeInTheDocument();
  });
});
