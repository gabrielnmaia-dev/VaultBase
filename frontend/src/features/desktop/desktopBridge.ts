import type { ApiFetch } from '../../api/runtime';

export interface BackendConnection {
  baseUrl: string;
  token: string;
}

export interface DesktopBridge {
  fetcher: ApiFetch;
  startBackend(vaultPath: string): Promise<BackendConnection>;
  stopBackend(): Promise<void>;
  chooseVault(): Promise<string | null>;
  loadLastVault(): Promise<string | null>;
  saveLastVault(vaultPath: string): Promise<void>;
  onBackendExited(callback: () => void): Promise<() => void>;
  onOpenVaultRequested(callback: () => void): Promise<() => void>;
}

export async function createTauriBridge(): Promise<DesktopBridge> {
  // Imports dinâmicos: o modo navegador nunca executa código que espera o IPC.
  const [{ invoke }, { open }, { listen }, { LazyStore }, { fetch }] = await Promise.all([
    import('@tauri-apps/api/core'),
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/api/event'),
    import('@tauri-apps/plugin-store'),
    import('@tauri-apps/plugin-http'),
  ]);
  const store = new LazyStore('settings.json');

  return {
    fetcher: (input, init) => fetch(input, init),
    startBackend: (vaultPath) =>
      invoke<BackendConnection>('start_backend', { vaultPath }),
    stopBackend: () => invoke<void>('stop_backend'),
    chooseVault: async () => {
      const selected = await open({
        title: 'Escolher vault',
        directory: true,
        multiple: false,
      });
      return typeof selected === 'string' ? selected : null;
    },
    loadLastVault: async () => {
      const value = await store.get<unknown>('lastVault');
      return typeof value === 'string' && value ? value : null;
    },
    saveLastVault: async (vaultPath) => {
      await store.set('lastVault', vaultPath);
      await store.save();
    },
    onBackendExited: (callback) =>
      listen('backend-exited', () => {
        callback();
      }),
    onOpenVaultRequested: (callback) =>
      listen('open-vault-requested', () => {
        callback();
      }),
  };
}
