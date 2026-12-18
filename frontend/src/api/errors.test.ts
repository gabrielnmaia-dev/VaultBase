import { describe, expect, it } from 'vitest';

import { ApiError } from './client';
import { getApiErrorMessage } from './errors';

describe('getApiErrorMessage', () => {
  it('explica backend fora do ar quando o status é null', () => {
    const error = new ApiError(
      null,
      'Não foi possível conectar ao backend. Verifique se a API está rodando em 127.0.0.1:8000.',
    );
    expect(getApiErrorMessage(error)).toContain('127.0.0.1:8000');
  });

  it('traduz 404 como nota não encontrada', () => {
    expect(getApiErrorMessage(new ApiError(404, 'not found'))).toBe(
      'Nota não encontrada.',
    );
  });

  it('trata 400 e 422 como caminho ou parâmetro inválido', () => {
    expect(getApiErrorMessage(new ApiError(400, 'path inválido'))).toBe(
      'Caminho ou parâmetro inválido: path inválido',
    );
    expect(getApiErrorMessage(new ApiError(422, 'depth > 3'))).toBe(
      'Caminho ou parâmetro inválido: depth > 3',
    );
  });

  it('usa detalhe em outros erros e fallback para erros desconhecidos', () => {
    expect(getApiErrorMessage(new ApiError(500, 'falha interna'))).toBe(
      'Erro no servidor da API: falha interna',
    );
    expect(getApiErrorMessage(new ApiError(500, 'Internal Server Error'))).toBe(
      'O servidor da API encontrou um erro interno. Tente novamente.',
    );
    expect(getApiErrorMessage(new Error('boom'))).toBe('boom');
    expect(getApiErrorMessage('texto', 'Fallback')).toBe('Fallback');
  });
});
