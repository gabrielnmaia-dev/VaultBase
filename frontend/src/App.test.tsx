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
    expect(
      screen.getByRole('complementary', { name: 'Barra lateral' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('complementary', { name: 'Painel da nota' }),
    ).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toMatch(/dark|light/);
  });
});
