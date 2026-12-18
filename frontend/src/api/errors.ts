import { ApiError } from './client';

/**
 * Mensagem amigável para erros da API. O backend está local; o caso mais comum
 * de falha é ele não estar rodando, então essa mensagem é explícita.
 */
export function getApiErrorMessage(
  error: unknown,
  fallback = 'Algo deu errado.',
): string {
  if (!(error instanceof ApiError)) {
    return error instanceof Error && error.message ? error.message : fallback;
  }
  if (error.status === null) return error.detail;
  if (error.status === 404) return 'Nota não encontrada.';
  if (error.status === 400 || error.status === 422) {
    return `Caminho ou parâmetro inválido: ${error.detail}`;
  }
  return error.detail || `Erro ${error.status} da API.`;
}
