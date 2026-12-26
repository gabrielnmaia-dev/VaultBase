import { describe, expect, it } from 'vitest';

import { countText } from './text-stats';

describe('countText', () => {
  it('conta palavras e caracteres inclusive em texto vazio', () => {
    expect(countText('')).toEqual({ words: 0, characters: 0 });
    expect(countText('  uma duas\n três  ')).toEqual({ words: 3, characters: 18 });
  });
});
