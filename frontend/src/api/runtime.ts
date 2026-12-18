export type RuntimeMode = 'browser' | 'tauri-sidecar' | 'tauri-dev-api';

export type ApiFetch = (input: string, init?: RequestInit) => Promise<Response>;

interface ApiRuntime {
  mode: RuntimeMode;
  baseUrl: string | null;
  token: string | null;
  fetcher: ApiFetch | null;
}

export interface DesktopApiConnection {
  mode: Exclude<RuntimeMode, 'browser'>;
  baseUrl: string;
  token: string | null;
  fetcher: ApiFetch;
}

// O Vite injeta a variável somente no servidor de dev; produção recebe string
// vazia. Assim VAULTBASE_DEV_API nunca liga o Docker num pacote de release.
declare const __VAULTBASE_DEV_API__: string;

const browserRuntime: ApiRuntime = {
  mode: 'browser',
  baseUrl: null,
  token: null,
  fetcher: null,
};

let currentRuntime: ApiRuntime = browserRuntime;

export function getDesktopDevApi(): string {
  return typeof __VAULTBASE_DEV_API__ === 'string' ? __VAULTBASE_DEV_API__.trim() : '';
}

export function isTauriWindow(candidate: unknown): boolean {
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    '__TAURI_INTERNALS__' in candidate
  );
}

export function resolveRuntimeMode(options: {
  tauri: boolean;
  devApi?: string;
}): RuntimeMode {
  if (!options.tauri) return 'browser';
  return options.devApi?.trim() ? 'tauri-dev-api' : 'tauri-sidecar';
}

export function detectRuntimeMode(
  candidate: unknown = window,
  devApi = getDesktopDevApi(),
): RuntimeMode {
  return resolveRuntimeMode({ tauri: isTauriWindow(candidate), devApi });
}

export function configureDesktopApi(connection: DesktopApiConnection): void {
  currentRuntime = {
    mode: connection.mode,
    baseUrl: connection.baseUrl.replace(/\/+$/, ''),
    token: connection.token,
    fetcher: connection.fetcher,
  };
}

export function resetApiRuntime(): void {
  currentRuntime = browserRuntime;
}

export function getRuntimeMode(): RuntimeMode {
  return currentRuntime.mode;
}

export function getRuntimeBaseUrl(): string | null {
  return currentRuntime.baseUrl;
}

export function getRuntimeToken(): string | null {
  return currentRuntime.token;
}

export function getRuntimeFetch(): ApiFetch {
  if (currentRuntime.fetcher) return currentRuntime.fetcher;
  return (input, init) => globalThis.fetch(input, init);
}
