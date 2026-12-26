import { describe, expect, it } from 'vitest';

import { parseHash } from './router';

describe('parseHash', () => {
  it('trata hash vazio e raiz como início', () => {
    expect(parseHash('')).toEqual({ name: 'home' });
    expect(parseHash('#/')).toEqual({ name: 'home' });
  });

  it('decodifica o caminho da nota com barras preservadas', () => {
    expect(parseHash('#/note/sub/Minha%20Nota.md')).toEqual({
      name: 'note',
      path: 'sub/Minha Nota.md',
    });
  });

  it('identifica a rota do grafo e o parâmetro from', () => {
    expect(parseHash('#/graph')).toEqual({ name: 'graph' });
    expect(parseHash('#/graph?from=sub%2FNota.md')).toEqual({
      name: 'graph',
      from: 'sub/Nota.md',
    });
  });


  it('reconhece a rota de Configurações e sua seção', () => {
    expect(parseHash('#/settings')).toEqual({ name: 'settings' });
    expect(parseHash('#/settings/appearance')).toEqual({
      name: 'settings',
      section: 'appearance',
    });
  });

  it('cai para início em hash desconhecido', () => {
    expect(parseHash('#/qualquer')).toEqual({ name: 'home' });
    expect(parseHash('#/note/')).toEqual({ name: 'home' });
  });
});
