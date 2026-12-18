import { queryOptions } from '@tanstack/react-query';

import { getGraph, getLocalGraph, getNote, listNotes, listTags } from './client';
import type { GraphParams } from './client';

/**
 * Chaves de query centralizadas para invalidar/refazer com segurança depois de
 * um rebuild sem depender de strings soltas espalhadas pelos componentes.
 */
export const queryKeys = {
  notes: (tag?: string) => ['notes', tag ?? null] as const,
  note: (path: string) => ['note', path] as const,
  backlinks: (path: string) => ['backlinks', path] as const,
  tags: ['tags'] as const,
  search: (q: string, tag?: string, limit = 20) =>
    ['search', q, tag ?? null, limit] as const,
  graph: (params: GraphParams) => ['graph', params] as const,
  localGraph: (path: string, depth: number) => ['local-graph', path, depth] as const,
};

export const notesQueryOptions = (tag?: string) =>
  queryOptions({
    queryKey: queryKeys.notes(tag),
    queryFn: () => listNotes({ tag }),
  });

export const tagsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.tags,
    queryFn: listTags,
  });

export const noteQueryOptions = (path: string) =>
  queryOptions({
    queryKey: queryKeys.note(path),
    queryFn: () => getNote(path),
  });

export const graphQueryOptions = (params: GraphParams) =>
  queryOptions({
    queryKey: queryKeys.graph(params),
    queryFn: () => getGraph(params),
  });

export const localGraphQueryOptions = (path: string, depth: number) =>
  queryOptions({
    queryKey: queryKeys.localGraph(path, depth),
    queryFn: () => getLocalGraph({ path, depth }),
  });
