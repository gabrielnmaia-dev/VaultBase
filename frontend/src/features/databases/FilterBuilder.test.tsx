import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { FilterBuilder } from './FilterBuilder';
import type { FilterRowDraft } from './filterUtils';

function Harness() {
  const [combinator, setCombinator] = useState<'and' | 'or'>('and');
  const [rows, setRows] = useState<FilterRowDraft[]>([]);
  return (
    <FilterBuilder
      properties={{
        status: { type: 'select', options: ['ideia', 'fazendo'] },
        prazo: { type: 'date' },
      }}
      combinator={combinator}
      rows={rows}
      onChangeCombinator={setCombinator}
      onChangeRows={setRows}
    />
  );
}

describe('FilterBuilder', () => {
  it('adiciona, edita e remove linhas de filtro', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(screen.getByText('Nenhum filtro ativo.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '+ Adicionar filtro' }));
    expect(screen.getByLabelText('Propriedade do filtro')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Operador do filtro'), 'is_empty');
    expect(screen.queryByLabelText('Valor do filtro')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remover filtro' }));
    expect(screen.getByText('Nenhum filtro ativo.')).toBeInTheDocument();
  });
});
