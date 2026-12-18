import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { App } from './App';

afterEach(() => {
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
