import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { resetApiRuntime } from '../../api/runtime';
import { DesktopGate } from './DesktopGate';
import type { DesktopBridge } from './desktopBridge';

function makeBridge(lastVault: string | null = null) {
  const listeners = {
    exited: () => {},
    openVault: () => {},
  };
  const bridge: DesktopBridge = {
    fetcher: vi.fn(),
    startBackend: vi.fn().mockResolvedValue({
      baseUrl: 'http://127.0.0.1:43123',
      token: 'token',
    }),
    stopBackend: vi.fn().mockResolvedValue(undefined),
    chooseVault: vi.fn().mockResolvedValue('/home/user/Vault'),
    loadLastVault: vi.fn().mockResolvedValue(lastVault),
    saveLastVault: vi.fn().mockResolvedValue(undefined),
    onBackendExited: vi.fn().mockImplementation((callback) => {
      listeners.exited = callback;
      return Promise.resolve(() => {});
    }),
    onOpenVaultRequested: vi.fn().mockImplementation((callback) => {
      listeners.openVault = callback;
      return Promise.resolve(() => {});
    }),
  };
  return { bridge, listeners };
}

function renderGate(bridge: DesktopBridge) {
  return render(
    <DesktopGate runtimeMode="tauri-sidecar" bridgeFactory={async () => bridge}>
      {(session) => <div>App pronto (sessão {session})</div>}
    </DesktopGate>,
  );
}

afterEach(() => {
  resetApiRuntime();
});

describe('DesktopGate', () => {
  it('mostra boas-vindas na primeira execução e abre a vault escolhida', async () => {
    const { bridge } = makeBridge();
    const user = userEvent.setup();
    renderGate(bridge);

    expect(
      await screen.findByRole('heading', { name: 'Bem-vindo ao VaultBase' }),
    ).toBeVisible();
    expect(screen.getByRole('img', { name: 'VaultBase' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Escolher vault' }));

    expect(await screen.findByText('App pronto (sessão 1)')).toBeVisible();
    expect(bridge.stopBackend).toHaveBeenCalledTimes(1);
    expect(bridge.startBackend).toHaveBeenCalledWith('/home/user/Vault');
    expect(bridge.saveLastVault).toHaveBeenCalledWith('/home/user/Vault');
  });

  it('abre a última vault automaticamente e mostra Iniciando', async () => {
    const { bridge } = makeBridge('/vault/Anterior');
    let resolveStart: ((value: { baseUrl: string; token: string }) => void) | undefined;
    vi.mocked(bridge.startBackend).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveStart = resolve;
        }),
    );
    renderGate(bridge);

    expect(await screen.findByRole('heading', { name: 'Iniciando…' })).toBeVisible();
    expect(screen.getByText('/vault/Anterior')).toBeVisible();
    await act(async () => {
      resolveStart?.({ baseUrl: 'http://127.0.0.1:43123', token: 'token' });
    });
    expect(await screen.findByText('App pronto (sessão 1)')).toBeVisible();
    expect(bridge.saveLastVault).not.toHaveBeenCalled();
  });

  it('mostra erro de inicialização e permite reiniciar', async () => {
    const { bridge } = makeBridge('/vault/Apagada');
    vi.mocked(bridge.startBackend)
      .mockRejectedValueOnce(new Error('A pasta da vault não existe: /vault/Apagada'))
      .mockResolvedValue({ baseUrl: 'http://127.0.0.1:43123', token: 'novo' });
    const user = userEvent.setup();
    renderGate(bridge);

    expect(await screen.findByRole('alert')).toHaveTextContent('não existe');
    await user.click(screen.getByRole('button', { name: 'Reiniciar' }));
    expect(await screen.findByText('App pronto (sessão 1)')).toBeVisible();
    expect(bridge.startBackend).toHaveBeenCalledTimes(2);
  });

  it('mostra erro quando o sidecar morre e reinicia com novo backend', async () => {
    const { bridge, listeners } = makeBridge('/vault/Atual');
    const user = userEvent.setup();
    renderGate(bridge);
    expect(await screen.findByText('App pronto (sessão 1)')).toBeVisible();

    act(() => listeners.exited());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'encerrado inesperadamente',
    );
    await user.click(screen.getByRole('button', { name: 'Reiniciar' }));

    expect(await screen.findByText('App pronto (sessão 2)')).toBeVisible();
    expect(bridge.startBackend).toHaveBeenCalledTimes(2);
  });

  it('atende o menu Abrir outra vault parando o backend anterior', async () => {
    const { bridge, listeners } = makeBridge('/vault/Atual');
    renderGate(bridge);
    expect(await screen.findByText('App pronto (sessão 1)')).toBeVisible();

    await act(async () => listeners.openVault());

    expect(await screen.findByText('App pronto (sessão 2)')).toBeVisible();
    expect(bridge.stopBackend).toHaveBeenCalledTimes(1);
    expect(bridge.startBackend).toHaveBeenLastCalledWith('/home/user/Vault');
    expect(bridge.saveLastVault).toHaveBeenCalledWith('/home/user/Vault');
  });
});
