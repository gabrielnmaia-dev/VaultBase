import { describe, expect, it } from 'vitest';

import { parseListProp } from './props';

describe('parseListProp', () => {
  it('converte JSON de lista em itens de texto', () => {
    expect(parseListProp('["a", "b"]')).toEqual(['a', 'b']);
    expect(parseListProp('[1, true]')).toEqual(['1', 'true']);
  });

  it('devolve null para texto comum, objeto ou JSON inválido', () => {
    expect(parseListProp('texto qualquer')).toBeNull();
    expect(parseListProp('{"a": 1}')).toBeNull();
    expect(parseListProp('[quebrado')).toBeNull();
  });
});
