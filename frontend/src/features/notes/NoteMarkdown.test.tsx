import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NoteMarkdown } from './NoteMarkdown';

describe('NoteMarkdown', () => {
  it('não interpreta HTML cru do conteúdo da nota', () => {
    const body = [
      'Texto seguro com **negrito**.',
      '',
      '<script>window.__xss = true</script>',
      '',
      '<img src="x" onerror="window.__xss = true" />',
      '',
      '<div data-html="cru">bloco html</div>',
    ].join('\n');

    const { container } = render(<NoteMarkdown body={body} />);

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[data-html="cru"]')).toBeNull();
    expect(screen.getByText('negrito').tagName).toBe('STRONG');
    expect((window as Window & { __xss?: boolean }).__xss).toBeUndefined();
  });

  it('renderiza Markdown GFM e links externos com rel seguro', () => {
    const body = [
      '| A | B |',
      '| - | - |',
      '| 1 | 2 |',
      '',
      '- [x] feito',
      '- [ ] pendente',
      '',
      '[site](https://example.com)',
    ].join('\n');

    render(<NoteMarkdown body={body} />);

    expect(screen.getByRole('table')).toBeInTheDocument();
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).not.toBeChecked();
    const link = screen.getByRole('link', { name: 'site' });
    expect(link).toHaveAttribute('href', 'https://example.com');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('neutraliza link com esquema javascript:', () => {
    render(<NoteMarkdown body="[clicar](javascript:alert(1))" />);

    const link = screen.queryByRole('link', { name: 'clicar' });
    if (link) {
      expect(link.getAttribute('href') ?? '').not.toMatch(/^javascript:/i);
    }
  });
});
