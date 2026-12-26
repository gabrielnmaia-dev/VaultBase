import { queryOptions } from '@tanstack/react-query';

import {
  getDatabase,
  getDatabaseRows,
  getGraph,
  getLocalGraph,
  getNote,
  listDatabases,
  listNotes,
  listTags,
} from './client';
import type { DatabaseRowsParams, GraphParams } from './client';

/**
 * Chaves de query centralizadas para invalidar/refazer com segurança depois de
 * um rebuild sem depender de strings soltas espalhadas pelos componentes.
 */
export const queryKeys = {
  notesPrefix: ['notes'] as const,
  notes: (tag?: string) => ['notes', tag ?? null] as const,
  note: (path: string) => ['note', path] as const,
  backlinksPrefix: ['backlinks'] as const,
  backlinks: (path: string) => ['backlinks', path] as const,
  tags: ['tags'] as const,
  searchPrefix: ['search'] as const,
  search: (q: string, tag?: string, limit = 20) =>
    ['search', q, tag ?? null, limit] as const,
  graphPrefix: ['graph'] as const,
  graph: (params: GraphParams) => ['graph', params] as const,
  localGraphPrefix: ['local-graph'] as const,
  localGraph: (path: string, depth: number) => ['local-graph', path, depth] as const,
  databases: ['databases'] as const,
  database: (path: string) => ['database', path] as const,
  databaseRowsPrefix: (path: string) => ['database-rows', path] as const,
  databaseRows: (params: DatabaseRowsParams) =>
    ['database-rows', params.path, params] as const,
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

export const databasesQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.databases,
    queryFn: listDatabases,
  });

export const databaseQueryOptions = (path: string) =>
  queryOptions({
    queryKey: queryKeys.database(path),
    queryFn: () => getDatabase(path),
  });

export const databaseRowsQueryOptions = (params: DatabaseRowsParams) =>
  queryOptions({
    queryKey: queryKeys.databaseRows(params),
    queryFn: () => getDatabaseRows(params),
  });
