import { useQuery } from '@tanstack/react-query';

import { searchNotes } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import type { SearchHit } from '../../api/types';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';

export type SearchStatus = 'idle' | 'loading' | 'success' | 'empty' | 'error';

export interface UseSearchNotesResult {
  status: SearchStatus;
  results: SearchHit[];
  error: unknown;
  query: string;
  retry: () => void;
}

export interface UseSearchNotesOptions {
  tag?: string;
  limit?: number;
  delayMs?: number;
}

/**
 * Busca notas com debounce embutido. Expõe estados explícitos para a paleta
 * (idle, loading, success, empty, error) sem a UI precisar combinar flags do
 * TanStack Query.
 */
export function useSearchNotes(
  rawQuery: string,
  options: UseSearchNotesOptions = {},
): UseSearchNotesResult {
  const { tag, limit = 20, delayMs = 250 } = options;
  const trimmed = rawQuery.trim();
  const debounced = useDebouncedValue(trimmed, delayMs);

  const searchQuery = useQuery({
    queryKey: queryKeys.search(debounced, tag, limit),
    queryFn: () => searchNotes({ q: debounced, tag, limit }),
    enabled: debounced.length > 0,
  });

  const retry = () => {
    void searchQuery.refetch();
  };

  if (!trimmed) {
    return { status: 'idle', results: [], error: null, query: '', retry };
  }

  // Enquanto o usuário digita (antes do debounce vencer) ou a query está em
  // andamento, mostramos carregando em vez dos resultados antigos.
  if (trimmed !== debounced || searchQuery.isPending) {
    return { status: 'loading', results: [], error: null, query: debounced, retry };
  }

  if (searchQuery.isError) {
    return {
      status: 'error',
      results: [],
      error: searchQuery.error,
      query: debounced,
      retry,
    };
  }

  if (searchQuery.data.length === 0) {
    return { status: 'empty', results: [], error: null, query: debounced, retry };
  }

  return {
    status: 'success',
    results: searchQuery.data,
    error: null,
    query: debounced,
    retry,
  };
}
