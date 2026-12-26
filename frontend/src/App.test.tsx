import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';

beforeEach(() => {
  // O App consulta notas e tags; os testes não devem tocar a rede/backend.
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((url: string) =>
      Promise.resolve(
        new Response(JSON.stringify(url.includes('/tags') ? [] : []), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = '';
  window.localStorage.clear();
});

describe('App', () => {
  it('renderiza o shell com tema e início', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Início' })).toBeInTheDocument();
    expect(
      screen.getByRole('complementary', { name: 'Barra lateral' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('complementary', { name: 'Painel da nota' }),
    ).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toMatch(
      /obsidian|midnight|light|sepia/,
    );
  });

  it('permite trocar o preset de tema e persiste a escolha', async () => {
    const user = userEvent.setup();
    render(<App />);

    const select = screen.getAllByRole('combobox', { name: 'Tema' })[0];
    expect(select).toHaveValue('obsidian');

    await user.selectOptions(select, 'sepia');
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('sepia'));
    expect(window.localStorage.getItem('vaultbase:theme')).toBe('sepia');
  });
});
