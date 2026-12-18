import { describe, expect, it } from 'vitest';

import {
  buildWikiIndex,
  parseWikiLink,
  resolveWikiTarget,
  wikiLinkDisplay,
} from './wikilinks';

describe('parseWikiLink', () => {
  it('separa alvo, seção e alias', () => {
    expect(parseWikiLink('Nota')).toEqual({ target: 'Nota' });
    expect(parseWikiLink('Nota#Seção')).toEqual({ target: 'Nota', section: 'Seção' });
    expect(parseWikiLink('Nota|apelido')).toEqual({ target: 'Nota', alias: 'apelido' });
    expect(parseWikiLink('sub/Nota#Seção|apelido')).toEqual({
      target: 'sub/Nota',
      section: 'Seção',
      alias: 'apelido',
    });
  });

  it('ignora alvo vazio e monta o texto de exibição', () => {
    expect(parseWikiLink('#só-seção')).toBeNull();
    expect(parseWikiLink('|sem-alvo')).toBeNull();
    expect(wikiLinkDisplay({ target: 'Nota', alias: 'apelido' })).toBe('apelido');
    expect(wikiLinkDisplay({ target: 'Nota', section: 'Seção' })).toBe('Nota#Seção');
  });
});

describe('resolução de wikilinks', () => {
  const index = buildWikiIndex([
    'Nota.md',
    'a/Nota.md',
    'sub/Outra.md',
    'sub/Nota.md',
    'pasta/sub/Profunda.md',
  ]);

  it('resolve por stem sem diferenciar maiúsculas e aceita sufixo .md', () => {
    expect(resolveWikiTarget('nota', index)).toBe('Nota.md');
    expect(resolveWikiTarget('NOTA.MD', index)).toBe('Nota.md');
    expect(resolveWikiTarget('Profunda', index)).toBe('pasta/sub/Profunda.md');
  });

  it('resolve alvo com caminho por sufixo do path', () => {
    expect(resolveWikiTarget('sub/Outra', index)).toBe('sub/Outra.md');
    expect(resolveWikiTarget('pasta/sub/Profunda.md', index)).toBe(
      'pasta/sub/Profunda.md',
    );
    expect(resolveWikiTarget('sub/Nota', index)).toBe('sub/Nota.md');
  });

  it('desempata por caminho mais curto e depois ordem alfabética', () => {
    const tie = buildWikiIndex(['b/Nota.md', 'a/Nota.md', 'Nota.md']);
    expect(resolveWikiTarget('Nota', tie)).toBe('Nota.md');
    const sameLength = buildWikiIndex(['z/Nota.md', 'a/Nota.md']);
    expect(resolveWikiTarget('Nota', sameLength)).toBe('a/Nota.md');
  });

  it('devolve null quando não há nota correspondente', () => {
    expect(resolveWikiTarget('Inexistente', index)).toBeNull();
    expect(resolveWikiTarget('nao/Existe', index)).toBeNull();
  });
});
