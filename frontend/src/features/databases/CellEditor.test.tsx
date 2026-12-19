import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CellEditor } from './CellEditor';

describe('CellEditor', () => {
  it('edita texto e número ao clicar e sair do campo', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();

    render(
      <CellEditor
        propName="prioridade"
        cell={{ value: 2, type: 'number', valid: true }}
        definition={{ type: 'number' }}
        onCommit={onCommit}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Editar prioridade' }));
    const input = screen.getByRole('spinbutton', { name: 'Editar prioridade' });
    await user.clear(input);
    await user.type(input, '5{Enter}');

    expect(onCommit).toHaveBeenCalledWith(5);
  });

  it('alterna checkbox', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();

    render(
      <CellEditor
        propName="feito"
        cell={{ value: false, type: 'checkbox', valid: true }}
        definition={{ type: 'checkbox' }}
        onCommit={onCommit}
      />,
    );

    await user.click(screen.getByRole('checkbox', { name: 'Editar feito' }));
    expect(onCommit).toHaveBeenCalledWith(true);
  });

  it('altera data ISO', () => {
    const onCommit = vi.fn();

    render(
      <CellEditor
        propName="prazo"
        cell={{ value: '2026-05-01', type: 'date', valid: true }}
        definition={{ type: 'date' }}
        onCommit={onCommit}
      />,
    );

    const input = screen.getByLabelText('Editar prazo');
    fireEvent.change(input, { target: { value: '2026-06-15' } });
    expect(onCommit).toHaveBeenLastCalledWith('2026-06-15', false);
  });

  it('edita select e permite criar nova opção', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    const onAddOption = vi.fn();

    render(
      <CellEditor
        propName="status"
        cell={{ value: 'ideia', type: 'select', valid: true }}
        definition={{ type: 'select', options: ['ideia', 'fazendo'] }}
        onCommit={onCommit}
        onAddSelectOption={onAddOption}
      />,
    );

    await user.selectOptions(screen.getByLabelText('Editar status'), 'fazendo');
    expect(onCommit).toHaveBeenCalledWith('fazendo', false);

    await user.selectOptions(screen.getByLabelText('Editar status'), '__new__');
    const newInput = screen.getByLabelText('Nova opção para status');
    await user.type(newInput, 'revisao{Enter}');
    expect(onAddOption).toHaveBeenCalledWith('revisao');
    expect(onCommit).toHaveBeenCalledWith('revisao');
  });

  it('edita multi_select com chips e remove chip', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();

    render(
      <CellEditor
        propName="labels"
        cell={{ value: ['web'], type: 'multi_select', valid: true }}
        definition={{ type: 'multi_select', options: ['web', 'mobile'] }}
        onCommit={onCommit}
      />,
    );

    await user.selectOptions(screen.getByLabelText('Adicionar opção em labels'), 'mobile');
    expect(onCommit).toHaveBeenCalledWith(['web', 'mobile']);

    await user.click(screen.getByRole('button', { name: 'Remover web de labels' }));
    expect(onCommit).toHaveBeenCalledWith([], true);
  });

  it('adiciona relação usando wikilink entre colchetes', async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();

    render(
      <CellEditor
        propName="cliente"
        cell={{ value: [], type: 'relation', valid: true }}
        definition={{ type: 'relation' }}
        notes={[{ path: 'Clientes/Acme.md', title: 'Acme', updated_at: 1 }]}
        onCommit={onCommit}
      />,
    );

    await user.selectOptions(screen.getByLabelText('Adicionar relação em cliente'), 'Acme');
    expect(onCommit).toHaveBeenCalledWith(['[[Acme]]']);
  });

  it('exibe badge inválido para valor incompatível e bloqueia URL javascript:', () => {
    render(
      <>
        <CellEditor
          propName="prioridade"
          cell={{ value: 'alta', type: 'number', valid: false }}
          definition={{ type: 'number' }}
          onCommit={vi.fn()}
        />
        <CellEditor
          propName="site"
          cell={{ value: 'javascript:alert(1)', type: 'url', valid: true }}
          definition={{ type: 'url' }}
          onCommit={vi.fn()}
        />
      </>,
    );

    expect(screen.getAllByText('inválido')).toHaveLength(2);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
