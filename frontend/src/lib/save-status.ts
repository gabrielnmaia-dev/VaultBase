import { useSyncExternalStore } from 'react';

export type SaveStatus = 'idle' | 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';

let current: { path: string; status: SaveStatus } = { path: '', status: 'idle' };
const listeners = new Set<() => void>();

/** Estado de salvamento do editor ativo, compartilhado com a barra de status. */
export function setSaveStatus(path: string, status: SaveStatus): void {
  if (current.path === path && current.status === status) return;
  current = { path, status };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSaveStatus(path: string | null): SaveStatus {
  const snapshot = useSyncExternalStore(subscribe, () => current, () => current);
  if (!path || snapshot.path !== path) return 'idle';
  return snapshot.status;
}
