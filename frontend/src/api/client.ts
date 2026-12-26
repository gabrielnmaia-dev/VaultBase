import { encodeNotePath } from './paths';
import {
  getRuntimeBaseUrl,
  getRuntimeFetch,
  getRuntimeMode,
  getRuntimeToken,
} from './runtime';
import type {
  Backlink,
  DatabaseCreate,
  DatabaseDefinition,
  DatabaseDetail,
  DatabaseRow,
  DatabaseRowCreate,
  DatabaseRowsResponse,
  DatabaseSummary,
  FilterNode,
  GraphResponse,
  FolderCreate,
  FolderCreated,
  Health,
  IndexClearResponse,
  IndexStatus,
  NoteCreate,
  NoteDetail,
  NoteMoveRequest,
  NoteMoveResponse,
  NoteTrashResponse,
  NotePropertiesPatch,
  NoteSummary,
  NoteUpdate,
  RebuildResponse,
  SearchHit,
  SortRule,
} from './types';

export type QueryValue = string | number | boolean | undefined | null;

/** Monta a query string ignorando valores ausentes ou vazios. */
export function buildQuery(params: Record<string, QueryValue>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

/**
 * Base da API: /api por padrão (passa pelo proxy do Vite). VITE_API_BASE permite
 * apontar para outro prefixo sem mudar o código.
 */
export function getApiBase(): string {
  const desktopBase = getRuntimeBaseUrl();
  if (desktopBase) return desktopBase;
  const raw = import.meta.env.VITE_API_BASE;
  const base = typeof raw === 'string' && raw.length > 0 ? raw : '/api';
  return base.replace(/\/+$/, '');
}

export class ApiError extends Error {
  readonly status: number | null;
  readonly detail: string;

  constructor(status: number | null, detail: string) {
    super(status === null ? detail : `HTTP ${status}: ${detail}`);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export const BACKEND_OFFLINE_MESSAGE =
  'Não foi possível conectar ao backend. Verifique se a API está rodando em 127.0.0.1:8000.';

export function getBackendOfflineMessage(): string {
  return getRuntimeMode() === 'browser'
    ? BACKEND_OFFLINE_MESSAGE
    : 'O backend local do VaultBase parou de responder. Tente reiniciar.';
}

export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && error.status === null;
}

async function parseErrorDetail(response: Response): Promise<string> {
  const text = await response.text();
  if (!text) return `HTTP ${response.status}`;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && 'detail' in parsed) {
      const detail = (parsed as { detail: unknown }).detail;
      if (typeof detail === 'string') return detail;
      if (Array.isArray(detail)) {
        return detail
          .map((item) =>
            item && typeof item === 'object' && 'msg' in item
              ? String((item as { msg: unknown }).msg)
              : JSON.stringify(item),
          )
          .join('; ');
      }
      return JSON.stringify(detail);
    }
    return text;
  } catch {
    return text;
  }
}

// A fila garante no máximo uma requisição em voo por aba. O backend abre a
// conexão SQLite no thread do pool que inicia a dependência e pode fechá-la em
// outro thread; requisições concorrentes derrubam a API com 500. Ver
// docs/BACKEND_GAPS.md (item 7) e docs/DECISIONS.md (mitigação no cliente).
let requestQueue: Promise<void> = Promise.resolve();

function enqueueRequest<T>(task: () => Promise<T>): Promise<T> {
  const result = requestQueue.then(task, task);
  // A fila segue mesmo se a requisição anterior falhar.
  requestQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function performRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${getApiBase()}${path}`;
  let response: Response;
  try {
    const token = getRuntimeToken();
    response = await getRuntimeFetch()(url, {
      ...init,
      headers: {
        Accept: 'application/json',
        // No desktop o token vive apenas neste módulo em memória; nunca na store.
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    // TypeError do fetch normalmente significa backend fora do ar/rede local.
    throw new ApiError(null, getBackendOfflineMessage());
  }

  // Em desenvolvimento o proxy do Vite responde 502 quando o backend local está
  // fora; tratar como indisponibilidade mantém a mensagem clara e o retry.
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    throw new ApiError(null, getBackendOfflineMessage());
  }

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function request<T>(path: string, init?: RequestInit): Promise<T> {
  return enqueueRequest(() => performRequest<T>(path, init));
}

export function getHealth(): Promise<Health> {
  return request<Health>('/health');
}

export function listNotes(params: { tag?: string } = {}): Promise<NoteSummary[]> {
  return request<NoteSummary[]>(`/notes${buildQuery({ tag: params.tag })}`);
}

export function getNote(path: string): Promise<NoteDetail> {
  // A codificação por segmento é feita aqui para centralizar a regra.
  return request<NoteDetail>(`/notes/${encodeNotePath(path)}`);
}

export function createNote(payload: NoteCreate): Promise<NoteDetail> {
  return request<NoteDetail>('/notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function getBacklinks(path: string): Promise<Backlink[]> {
  return request<Backlink[]>(`/notes/${encodeNotePath(path)}/backlinks`);
}

export function listTags(): Promise<string[]> {
  return request<string[]>('/tags');
}

export function searchNotes(params: {
  q: string;
  tag?: string;
  limit?: number;
  offset?: number;
}): Promise<SearchHit[]> {
  const query = buildQuery({
    q: params.q,
    tag: params.tag,
    limit: params.limit,
    offset: params.offset,
  });
  return request<SearchHit[]>(`/search${query}`);
}

export interface GraphParams {
  tag?: string;
  folder?: string;
  includeUnresolved?: boolean;
  includeOrphans?: boolean;
  maxNodes?: number;
}

export function getGraph(params: GraphParams = {}): Promise<GraphResponse> {
  const query = buildQuery({
    tag: params.tag,
    folder: params.folder,
    include_unresolved: params.includeUnresolved,
    include_orphans: params.includeOrphans,
    max_nodes: params.maxNodes,
  });
  return request<GraphResponse>(`/graph${query}`);
}

export function getLocalGraph(params: {
  path: string;
  depth?: number;
}): Promise<GraphResponse> {
  const query = buildQuery({ path: params.path, depth: params.depth });
  return request<GraphResponse>(`/graph/local${query}`);
}

export function rebuildIndex(): Promise<RebuildResponse> {
  return request<RebuildResponse>('/index/rebuild', { method: 'POST' });
}

export function patchNoteProperties(
  path: string,
  patch: NotePropertiesPatch,
  ifMatch: string,
): Promise<NoteDetail> {
  return request<NoteDetail>(`/notes/${encodeNotePath(path)}/properties`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'If-Match': `"${ifMatch.replace(/^"|"$/g, '')}"`,
    },
    body: JSON.stringify(patch),
  });
}

export function updateNote(
  path: string,
  patch: NoteUpdate,
  ifMatch: string,
): Promise<NoteDetail> {
  return request<NoteDetail>(`/notes/${encodeNotePath(path)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'If-Match': `"${ifMatch.replace(/^"|"$/g, '')}"`,
    },
    body: JSON.stringify(patch),
  });
}

export function listDatabases(): Promise<DatabaseSummary[]> {
  return request<DatabaseSummary[]>('/databases');
}

export function getDatabase(path: string): Promise<DatabaseDetail> {
  return request<DatabaseDetail>(`/databases/${encodeNotePath(path)}`);
}

export interface DatabaseRowsParams {
  path: string;
  view?: string;
  limit?: number;
  offset?: number;
  filter?: FilterNode | null;
  sort?: SortRule[] | null;
}

export function getDatabaseRows(
  params: DatabaseRowsParams,
): Promise<DatabaseRowsResponse> {
  const query = buildQuery({
    view: params.view,
    limit: params.limit,
    offset: params.offset,
    filter: params.filter ? JSON.stringify(params.filter) : undefined,
    sort: params.sort && params.sort.length > 0 ? JSON.stringify(params.sort) : undefined,
  });
  return request<DatabaseRowsResponse>(
    `/databases/${encodeNotePath(params.path)}/rows${query}`,
  );
}

export function createDatabase(payload: DatabaseCreate): Promise<DatabaseDetail> {
  return request<DatabaseDetail>('/databases', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function updateDatabase(
  path: string,
  definition: DatabaseDefinition,
  ifMatch: string,
): Promise<DatabaseDetail> {
  return request<DatabaseDetail>(`/databases/${encodeNotePath(path)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'If-Match': `"${ifMatch.replace(/^"|"$/g, '')}"`,
    },
    body: JSON.stringify(definition),
  });
}

export function createDatabaseRow(
  path: string,
  payload: DatabaseRowCreate,
): Promise<DatabaseRow> {
  return request<DatabaseRow>(`/databases/${encodeNotePath(path)}/rows`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function createFolder(payload: FolderCreate): Promise<FolderCreated> {
  return request<FolderCreated>('/folders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function listFolders(): Promise<string[]> {
  return request<string[]>('/folders');
}

export function moveNote(
  path: string,
  payload: NoteMoveRequest,
  ifMatch: string,
): Promise<NoteMoveResponse> {
  return request<NoteMoveResponse>(`/notes/${encodeNotePath(path)}/move`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'If-Match': `"${ifMatch.replace(/^"|"$/g, '')}"`,
    },
    body: JSON.stringify(payload),
  });
}

export function deleteNote(path: string, ifMatch: string): Promise<NoteTrashResponse> {
  return request<NoteTrashResponse>(`/notes/${encodeNotePath(path)}`, {
    method: 'DELETE',
    headers: {
      'If-Match': `"${ifMatch.replace(/^"|"$/g, '')}"`,
    },
  });
}

export function getIndexStatus(): Promise<IndexStatus> {
  return request<IndexStatus>('/index/status');
}

export function clearIndex(): Promise<IndexClearResponse> {
  return request<IndexClearResponse>('/index', { method: 'DELETE' });
}
