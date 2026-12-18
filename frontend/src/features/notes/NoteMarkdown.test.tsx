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

    // O react-markdown remove o href perigoso (o link pode existir sem href).
    const href =
      screen.queryByRole('link', { name: 'clicar' })?.getAttribute('href') ?? '';
    expect(href).not.toMatch(/^javascript:/i);
  });

  it('transforma wikilinks em links navegáveis com alias e seção', () => {
    const notes = [{ path: 'Nota.md' }, { path: 'sub/Outra.md' }];
    const body = [
      'Veja [[Nota]], [[Nota|apelido]] e [[Outra#Seção]].',
      '',
      'Quebrado: [[Inexistente]].',
    ].join('\n');

    render(<NoteMarkdown body={body} notes={notes} />);

    const nota = screen.getByRole('link', { name: 'Nota' });
    expect(nota).toHaveAttribute('href', '#/note/Nota.md');
    expect(nota).toHaveClass('wikilink');

    const apelido = screen.getByRole('link', { name: 'apelido' });
    expect(apelido).toHaveAttribute('href', '#/note/Nota.md');

    const secao = screen.getByRole('link', { name: 'Outra#Seção' });
    expect(secao).toHaveAttribute('href', '#/note/sub/Outra.md');

    const unresolved = screen.getByText('Inexistente');
    expect(unresolved.tagName).toBe('SPAN');
    expect(unresolved).toHaveClass('wikilink-unresolved');
    expect(unresolved.closest('a')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Inexistente' })).toBeNull();
  });

  it('ignora wikilinks em code fences, crases inline e embeds', () => {
    const notes = [{ path: 'Nota.md' }];
    const body = [
      'Fora [[Nota]]',
      '',
      '```md',
      '[[Nota]] dentro da fence',
      '```',
      '',
      'Inline `[[Nota]]` não vira link.',
      '',
      'Embed ![[Nota]] não vira link.',
    ].join('\n');

    const { container } = render(<NoteMarkdown body={body} notes={notes} />);

    const links = screen.getAllByRole('link', { name: 'Nota' });
    expect(links).toHaveLength(1);
    expect(container.querySelector('pre')?.textContent).toContain('[[Nota]]');
    const inlineCode = Array.from(container.querySelectorAll('code')).find(
      (code) => code.closest('pre') === null,
    );
    expect(inlineCode?.textContent).toBe('[[Nota]]');
    expect(screen.getByText(/!\[\[Nota\]\]/)).toBeInTheDocument();
  });
});
