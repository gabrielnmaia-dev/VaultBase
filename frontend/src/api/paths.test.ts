import { describe, expect, it } from 'vitest';

import { decodeNotePathParam, encodeNotePath, noteHashPath } from './paths';

describe('encodeNotePath', () => {
  it('preserva as barras e codifica cada segmento', () => {
    expect(encodeNotePath('sub/Nota.md')).toBe('sub/Nota.md');
  });

  it('codifica espaços, acentos e caracteres reservados sem codificar a barra', () => {
    expect(encodeNotePath('pasta com espaço/Nota #1.md')).toBe(
      'pasta%20com%20espa%C3%A7o/Nota%20%231.md',
    );
  });

  it('faz round-trip com decodeNotePathParam', () => {
    const path = 'sub/Nota com acento/100% certa.md';
    expect(decodeNotePathParam(encodeNotePath(path))).toBe(path);
  });

  it('mantém segmento inválido ao decodificar em vez de lançar erro', () => {
    expect(decodeNotePathParam('sub/%E0%A4%A/nota.md')).toBe('sub/%E0%A4%A/nota.md');
  });
});

describe('noteHashPath', () => {
  it('gera a rota hash com o caminho codificado', () => {
    expect(noteHashPath('sub/Minha Nota.md')).toBe('#/note/sub/Minha%20Nota.md');
  });
});
