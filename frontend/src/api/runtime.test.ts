import { afterEach, describe, expect, it, vi } from 'vitest';

import { getHealth } from './client';
import {
  configureDesktopApi,
  detectRuntimeMode,
  resetApiRuntime,
  resolveRuntimeMode,
  type ApiFetch,
} from './runtime';

afterEach(() => {
  resetApiRuntime();
  vi.unstubAllGlobals();
});

describe('escolha do runtime', () => {
  it('mantém navegador sem Tauri', () => {
    expect(resolveRuntimeMode({ tauri: false, devApi: 'http://127.0.0.1:8000' })).toBe(
      'browser',
    );
    expect(detectRuntimeMode({}, 'http://127.0.0.1:8000')).toBe('browser');
  });

  it('usa sidecar dentro do Tauri sem VAULTBASE_DEV_API', () => {
    expect(resolveRuntimeMode({ tauri: true, devApi: '' })).toBe('tauri-sidecar');
    expect(detectRuntimeMode({ __TAURI_INTERNALS__: {} }, '')).toBe('tauri-sidecar');
  });

  it('usa API de dev dentro do Tauri sem exigir token', () => {
    expect(resolveRuntimeMode({ tauri: true, devApi: ' http://127.0.0.1:8000 ' })).toBe(
      'tauri-dev-api',
    );
  });
});

describe('cliente no desktop', () => {
  it('usa base do sidecar e envia Bearer token no fetch do plugin', async () => {
    const fetcher = vi.fn<ApiFetch>().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    configureDesktopApi({
      mode: 'tauri-sidecar',
      baseUrl: 'http://127.0.0.1:43123/',
      token: 'token-secreto',
      fetcher,
    });

    await expect(getHealth()).resolves.toEqual({ status: 'ok' });
    expect(fetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:43123/health',
      expect.objectContaining({
        headers: {
          Accept: 'application/json',
          Authorization: 'Bearer token-secreto',
        },
      }),
    );
  });

  it('usa VAULTBASE_DEV_API sem token', async () => {
    const fetcher = vi
      .fn<ApiFetch>()
      .mockResolvedValue(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
    configureDesktopApi({
      mode: 'tauri-dev-api',
      baseUrl: 'http://127.0.0.1:8000',
      token: null,
      fetcher,
    });

    await getHealth();
    expect(fetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/health',
      expect.objectContaining({
        headers: { Accept: 'application/json' },
      }),
    );
  });

  it('mantém fetch relativo e sem Authorization no navegador', async () => {
    const browserFetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
    vi.stubGlobal('fetch', browserFetch);

    await getHealth();
    expect(browserFetch).toHaveBeenCalledWith(
      '/api/health',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
  });
});
