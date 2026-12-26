import { describe, expect, it } from 'vitest';

import { extractHeadings, slugifyHeading } from './headings';

describe('extractHeadings', () => {
  it('extrai títulos fora de blocos de código e remove marcação inline', () => {
    const body = [
      '# Introdução',
      'texto',
      '## **Passo** `um`',
      '```md',
      '# não é título',
      '```',
      '### [[Nota|Apelido]] e [link](http://x)',
      '## Introdução',
    ].join('\n');

    expect(extractHeadings(body)).toEqual([
      { id: 'introducao', text: 'Introdução', level: 1 },
      { id: 'passo-um', text: 'Passo um', level: 2 },
      { id: 'apelido-e-link', text: 'Apelido e link', level: 3 },
      { id: 'introducao-2', text: 'Introdução', level: 2 },
    ]);
  });

  it('gera slug sem acentos e vazio vira fallback', () => {
    expect(slugifyHeading('Ação & Reação')).toBe('acao-reacao');
    expect(slugifyHeading('???')).toBe('');
  });
});
