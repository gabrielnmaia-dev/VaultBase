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
  if (error.status === 401) {
    return 'O backend local recusou a autenticação. Reinicie o backend para gerar um novo token.';
  }
  if (error.status === 404) return 'Nota não encontrada.';
  if (error.status === 400 || error.status === 422) {
    return `Caminho ou parâmetro inválido: ${error.detail}`;
  }
  if (error.status >= 500) {
    // Erros internos (inclusive o texto padrão em inglês do FastAPI) viram uma
    // mensagem clara em português, sem esconder detalhes úteis quando existem.
    const detail =
      error.detail && error.detail !== 'Internal Server Error' ? error.detail : '';
    return detail
      ? `Erro no servidor da API: ${detail}`
      : 'O servidor da API encontrou um erro interno. Tente novamente.';
  }
  return error.detail || `Erro ${error.status} da API.`;
}
