import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import {
  configureDesktopApi,
  detectRuntimeMode,
  getDesktopDevApi,
  type RuntimeMode,
} from '../../api/runtime';
import { createTauriBridge } from './desktopBridge';
import type { DesktopBridge } from './desktopBridge';
import { VaultPathContext } from '../../app/vault-path-context';

type GateView =
  | { kind: 'starting'; vaultPath: string | null }
  | { kind: 'welcome' }
  | { kind: 'ready' }
  | { kind: 'error'; message: string };

interface DesktopGateProps {
  children: (session: number) => ReactNode;
  runtimeMode?: RuntimeMode;
  devApi?: string;
  bridgeFactory?: () => Promise<DesktopBridge>;
}

export function DesktopGate({
  children,
  runtimeMode = detectRuntimeMode(),
  devApi = getDesktopDevApi(),
  bridgeFactory = createTauriBridge,
}: DesktopGateProps) {
  const [view, setView] = useState<GateView>({ kind: 'starting', vaultPath: null });
  const [session, setSession] = useState(0);
  const [choosing, setChoosing] = useState(false);
  const [currentVault, setCurrentVault] = useState<string | null>(null);
  const [bridgeReady, setBridgeReady] = useState(false);
  const bridgeRef = useRef<DesktopBridge | null>(null);
  const initializedRef = useRef(false);
  const busyRef = useRef(false);

  const startVault = useCallback(
    async (vaultPath: string, options: { save?: boolean; resetRoute?: boolean } = {}) => {
      const bridge = bridgeRef.current;
      if (!bridge) return;
      busyRef.current = true;
      setCurrentVault(vaultPath);
      setView({ kind: 'starting', vaultPath });
      try {
        const connection = await bridge.startBackend(vaultPath);
        configureDesktopApi({
          mode: 'tauri-sidecar',
          baseUrl: connection.baseUrl,
          token: connection.token,
          fetcher: bridge.fetcher,
        });
        if (options.save) await bridge.saveLastVault(vaultPath);
        if (options.resetRoute) window.location.hash = '';
        // A key remonta o app e seu QueryClient: nenhuma nota da vault anterior
        // pode continuar no cache depois da troca de backend/token.
        setSession((current) => current + 1);
        setView({ kind: 'ready' });
      } catch (error) {
        setView({ kind: 'error', message: errorMessage(error) });
      } finally {
        busyRef.current = false;
      }
    },
    [],
  );

  const chooseVault = useCallback(async () => {
    const bridge = bridgeRef.current;
    if (!bridge || busyRef.current) return;
    busyRef.current = true;
    setChoosing(true);
    try {
      const selected = await bridge.chooseVault();
      if (!selected) return;
      // O comando Rust também é defensivo, mas paramos explicitamente antes da
      // troca para cumprir o fluxo e limpar qualquer processo da vault antiga.
      await bridge.stopBackend();
      await startVault(selected, { save: true, resetRoute: true });
    } catch (error) {
      setView({ kind: 'error', message: errorMessage(error) });
    } finally {
      busyRef.current = false;
      setChoosing(false);
    }
  }, [startVault]);

  const initialize = useCallback(async () => {
    if (runtimeMode === 'tauri-dev-api') {
      try {
        const { fetch } = await import('@tauri-apps/plugin-http');
        configureDesktopApi({
          mode: 'tauri-dev-api',
          baseUrl: devApi,
          token: null,
          fetcher: (input, init) => fetch(input, init),
        });
        setView({ kind: 'ready' });
      } catch (error) {
        setView({ kind: 'error', message: errorMessage(error) });
      }
      return;
    }
    if (runtimeMode !== 'tauri-sidecar') return;

    try {
      const bridge = await bridgeFactory();
      bridgeRef.current = bridge;
      setBridgeReady(true);
      await Promise.all([
        bridge.onBackendExited(() => {
          setView({
            kind: 'error',
            message:
              'O backend local foi encerrado inesperadamente. Reinicie para continuar.',
          });
        }),
        bridge.onOpenVaultRequested(() => chooseVault()),
      ]);
      const lastVault = await bridge.loadLastVault();
      if (lastVault) {
        await startVault(lastVault);
      } else {
        setView({ kind: 'welcome' });
      }
    } catch (error) {
      setView({ kind: 'error', message: errorMessage(error) });
    }
  }, [bridgeFactory, chooseVault, devApi, runtimeMode, startVault]);

  // Comando "Trocar vault" da paleta (evento DOM) chega ao mesmo fluxo do menu.
  useEffect(() => {
    const onOpenVault = () => void chooseVault();
    window.addEventListener('vaultbase:open-vault', onOpenVault);
    return () => window.removeEventListener('vaultbase:open-vault', onOpenVault);
  }, [chooseVault]);

  useEffect(() => {
    // O gate vive por toda a execução. O ref também evita iniciar o sidecar
    // duas vezes no duplo passe de efeitos do StrictMode em desenvolvimento.
    if (initializedRef.current) return;
    initializedRef.current = true;
    void initialize();
  }, [initialize]);

  if (runtimeMode === 'browser') {
    return <VaultPathContext.Provider value={null}>{children(0)}</VaultPathContext.Provider>;
  }
  if (view.kind === 'ready') {
    return (
      <VaultPathContext.Provider value={currentVault}>
        {children(session)}
      </VaultPathContext.Provider>
    );
  }

  return (
    <main className="flex h-full items-center justify-center bg-bg px-6 text-fg">
      <section className="w-full max-w-md rounded-xl border border-border bg-panel p-7 shadow-lg">
        <p className="mb-2 text-xs font-medium tracking-wider text-accent uppercase">
          VaultBase
        </p>
        {view.kind === 'starting' ? (
          <>
            <h1 className="text-xl font-semibold">Iniciando…</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              {runtimeMode === 'tauri-dev-api'
                ? 'Conectando ao backend de desenvolvimento…'
                : 'Preparando o índice local e o backend da sua vault.'}
            </p>
            {view.vaultPath ? (
              <p className="mt-3 break-all rounded-md bg-surface px-3 py-2 font-mono text-xs text-subtle">
                {view.vaultPath}
              </p>
            ) : null}
          </>
        ) : null}

        {view.kind === 'welcome' ? (
          <>
            <h1 className="text-xl font-semibold">Bem-vindo ao VaultBase</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Escolha a pasta com suas notas Markdown. Ela não será copiada nem
              modificada; o índice fica nos dados do aplicativo.
            </p>
            <button
              type="button"
              disabled={choosing}
              onClick={() => void chooseVault()}
              className="mt-6 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:bg-accent-strong disabled:opacity-60"
            >
              {choosing ? 'Abrindo seletor…' : 'Escolher vault'}
            </button>
          </>
        ) : null}

        {view.kind === 'error' ? (
          <>
            <h1 className="text-xl font-semibold">Não foi possível iniciar</h1>
            <p role="alert" className="mt-3 text-sm leading-relaxed text-danger">
              {view.message}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {currentVault ? (
                <button
                  type="button"
                  onClick={() => void startVault(currentVault)}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:bg-accent-strong"
                >
                  Reiniciar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:bg-accent-strong"
                >
                  Tentar novamente
                </button>
              )}
              {bridgeReady ? (
                <button
                  type="button"
                  disabled={choosing}
                  onClick={() => void chooseVault()}
                  className="rounded-lg border border-border bg-surface px-4 py-2 text-sm text-fg hover:border-border-strong disabled:opacity-60"
                >
                  Abrir outra vault…
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </section>
    </main>
  );
}

function errorMessage(error: unknown): string {
  if (typeof error === 'string' && error.trim()) return error;
  if (error instanceof Error && error.message) return error.message;
  return 'Falha inesperada ao iniciar o backend local. Tente novamente.';
}
