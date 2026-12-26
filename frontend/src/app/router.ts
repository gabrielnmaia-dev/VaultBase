import { useMemo, useSyncExternalStore } from 'react';

import { databaseHashPath, decodeNotePathParam, noteHashPath } from '../api/paths';

export type Route =
  | { name: 'home' }
  | { name: 'note'; path: string }
  | { name: 'database'; path: string }
  | { name: 'graph'; from?: string }
  | { name: 'settings'; section?: string };

/** Converte o hash atual da URL em uma rota tipada. */
export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, '');
  if (raw === '' || raw === '/') return { name: 'home' };

  if (raw.startsWith('/note/')) {
    const encoded = raw.slice('/note/'.length);
    if (!encoded) return { name: 'home' };
    return { name: 'note', path: decodeNotePathParam(encoded) };
  }

  if (raw.startsWith('/database/')) {
    const encoded = raw.slice('/database/'.length);
    if (!encoded) return { name: 'home' };
    return { name: 'database', path: decodeNotePathParam(encoded) };
  }

  if (raw === '/graph' || raw.startsWith('/graph?')) {
    const query = raw.slice('/graph'.length).replace(/^\?/, '');
    const from = new URLSearchParams(query).get('from');
    return from ? { name: 'graph', from } : { name: 'graph' };
  }

  if (raw === '/settings' || raw.startsWith('/settings/')) {
    const encoded = raw.slice('/settings'.length).replace(/^\//, '');
    if (!encoded) return { name: 'settings' };
    return { name: 'settings', section: decodeNotePathParam(encoded) };
  }

  return { name: 'home' };
}

function subscribe(callback: () => void) {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}

function getSnapshot() {
  return window.location.hash;
}

/** Lê e observa o hash da URL sem biblioteca de rotas. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getSnapshot, () => '');
  return useMemo(() => parseHash(hash), [hash]);
}

export function navigateTo(hash: string) {
  if (window.location.hash === hash) return;
  window.location.hash = hash;
}

export function navigateToNote(path: string) {
  navigateTo(noteHashPath(path));
}

export function navigateToDatabase(path: string) {
  navigateTo(databaseHashPath(path));
}

export function navigateToGraph(from?: string) {
  const query = from ? `?from=${encodeURIComponent(from)}` : '';
  navigateTo(`#/graph${query}`);
}

export function navigateToSettings(section?: string) {
  navigateTo(section ? `#/settings/${encodeURIComponent(section)}` : '#/settings');
}

export function navigateHome() {
  navigateTo('#/');
}
