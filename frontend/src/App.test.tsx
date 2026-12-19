import { render, screen } from '@testing-library/react';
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
    // Marca no cabecalho da barra lateral e no estado inicial.
    expect(screen.getAllByRole('img', { name: 'VaultBase' })).toHaveLength(2);
    expect(
      screen.getByRole('complementary', { name: 'Barra lateral' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('complementary', { name: 'Painel da nota' }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Nova nota' }).length).toBeGreaterThan(
      0,
    );
    expect(document.documentElement.dataset.theme).toMatch(/dark|light/);
  });
});
