import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as client from '../../api/client';
import type { DatabaseDetail, DatabaseRowsResponse } from '../../api/types';
import { DatabaseBoardView } from './DatabaseBoardView';
import { DatabasePage } from './DatabasePage';

vi.mock('../../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/client')>();
  return {
    ...actual,
    getDatabase: vi.fn(),
    getDatabaseRows: vi.fn(),
    listNotes: vi.fn(),
    patchNoteProperties: vi.fn(),
    createDatabaseRow: vi.fn(),
    updateDatabase: vi.fn(),
  };
});

const mockDetail: DatabaseDetail = {
  path: 'Projetos.vbase',
  name: 'Projetos',
  version: 'v1',
  errors: [],
  updated_at: 100,
  definition: {
    name: 'Projetos',
    source: { folder: 'Projetos/', where: { tag: 'projeto' } },
    properties: {
      status: { type: 'select', options: ['ideia', 'fazendo', 'feito'] },
      prazo: { type: 'date' },
    },
    views: [
      {
        id: 'tabela',
        name: 'Tabela',
        type: 'table',
        columns: ['title', 'status', 'prazo'],
      },
      {
        id: 'kanban',
        name: 'Kanban',
        type: 'board',
        group_by: 'status',
      },
      {
        id: 'agenda',
        name: 'Agenda',
        type: 'calendar',
        date_prop: 'prazo',
      },
    ],
  },
};

const mockRows: DatabaseRowsResponse = {
  total: 2,
  rows: [
    {
      path: 'Projetos/Alpha.md',
      title: 'Alpha',
      version: 'r1',
      props: {
        title: { value: 'Alpha', type: 'text', valid: true },
        status: { value: 'ideia', type: 'select', valid: true },
        prazo: { value: '2026-12-10', type: 'date', valid: true },
      },
    },
    {
      path: 'Projetos/Beta.md',
      title: 'Beta',
      version: 'r2',
      props: {
        title: { value: 'Beta', type: 'text', valid: true },
        status: { value: null, type: 'select', valid: true },
        prazo: { value: null, type: 'date', valid: true },
      },
    },
  ],
  groups: [
    {
      key: 'ideia',
      label: 'ideia',
      count: 1,
      rows: [
        {
          path: 'Projetos/Alpha.md',
          title: 'Alpha',
          version: 'r1',
          props: {
            title: { value: 'Alpha', type: 'text', valid: true },
            status: { value: 'ideia', type: 'select', valid: true },
          },
        },
      ],
    },
    { key: 'fazendo', label: 'fazendo', count: 0, rows: [] },
    { key: 'feito', label: 'feito', count: 0, rows: [] },
    {
      key: '__empty__',
      label: 'Sem valor',
      count: 1,
      rows: [
        {
          path: 'Projetos/Beta.md',
          title: 'Beta',
          version: 'r2',
          props: {
            title: { value: 'Beta', type: 'text', valid: true },
            status: { value: null, type: 'select', valid: true },
          },
        },
      ],
    },
  ],
};

function renderPage(path = 'Projetos.vbase') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <DatabasePage path={path} />
    </QueryClientProvider>,
  );
}

describe('DatabasePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(client.getDatabase).mockResolvedValue(mockDetail);
    vi.mocked(client.getDatabaseRows).mockResolvedValue(mockRows);
    vi.mocked(client.listNotes).mockResolvedValue([]);
  });

  it('reverte atualização otimista e exibe erro quando PATCH retorna 412', async () => {
    const user = userEvent.setup();
    vi.mocked(client.patchNoteProperties).mockRejectedValue(
      new client.ApiError(412, 'a nota foi alterada no disco'),
    );

    renderPage();

    const selects = await screen.findAllByLabelText('Editar status');
    expect(selects[0]).toHaveValue('ideia');

    await user.selectOptions(selects[0], 'feito');

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('a nota foi alterada no disco');
    });
    expect(screen.getAllByLabelText('Editar status')[0]).toHaveValue('ideia');
  });

  it('exibe lista de erros quando a database tem problemas', async () => {
    vi.mocked(client.getDatabase).mockResolvedValue({
      ...mockDetail,
      definition: null,
      errors: ['YAML inválido no arquivo'],
    });

    renderPage('Quebrada.vbase');

    expect(await screen.findByText(/database com problemas/i)).toBeInTheDocument();
    expect(screen.getByText('YAML inválido no arquivo')).toBeInTheDocument();
  });

  it('cria linha no dia ao clicar no calendário', async () => {
    const user = userEvent.setup();
    vi.mocked(client.createDatabaseRow).mockResolvedValue(mockRows.rows[0]);

    renderPage();
    await screen.findByRole('tab', { name: 'Agenda' });
    await user.click(screen.getByRole('tab', { name: 'Agenda' }));

    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-15`;
    await user.click(await screen.findByTestId(`calendar-day-${iso}`));

    await waitFor(() => {
      expect(client.createDatabaseRow).toHaveBeenCalledWith('Projetos.vbase', {
        title: `Novo item ${iso}`,
        props: { prazo: iso },
        view: 'agenda',
      });
    });
  });

  it('renderiza colunas do Kanban incluindo "Sem valor" e cria cartão na coluna', async () => {
    const user = userEvent.setup();
    const onMoveCard = vi.fn();
    const onCreateInGroup = vi.fn();

    render(
      <DatabaseBoardView
        groups={mockRows.groups ?? []}
        groupBy="status"
        onMoveCard={onMoveCard}
        onCreateInGroup={onCreateInGroup}
      />,
    );

    expect(screen.getByTestId('kanban-column-ideia')).toBeInTheDocument();
    expect(screen.getByTestId('kanban-column-__empty__')).toHaveTextContent('Sem valor');
    expect(screen.getByTestId('kanban-card-Projetos/Alpha.md')).toBeInTheDocument();

    const addButtons = screen.getAllByRole('button', { name: 'Adicionar cartão' });
    await user.click(addButtons[1]);
    await user.type(screen.getByPlaceholderText('Título do cartão'), 'Nova tarefa{Enter}');
    expect(onCreateInGroup).toHaveBeenCalledWith('fazendo', 'Nova tarefa');
  });
});
