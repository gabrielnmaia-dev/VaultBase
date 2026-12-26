import { useCallback, useEffect, useRef, useState } from 'react';

import { checkForUpdate } from '../../api/updates';

/**
 * Notificador de atualização do VaultBase.
 *
 * Consulta o backend (GET /version/latest), que por sua vez consulta o
 * GitHub (releases/latest), e mostra um banner discreto quando há uma nova
 * versão estável disponível. O usuário pode abrir a release no GitHub para
 * baixar ou fechar o banner (não mostra mais nesta sessão).
 */
interface UpdateNotifierProps {
  /** Se verdadeiro, o banner aparece fixo no topo da página. */
  persistent?: boolean;
}

export function UpdateNotifier({ persistent = false }: UpdateNotifierProps) {
  const [update, setUpdate] = useState<{
    current: string;
    latest: string;
    url: string;
    name: string;
    body: string;
  } | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const checkingRef = useRef(false);

  const check = useCallback(async () => {
    if (dismissed || checkingRef.current) return;
    checkingRef.current = true;
    try {
      const result = await checkForUpdate();
      setUpdate(result);
    } finally {
      checkingRef.current = false;
    }
  }, [dismissed]);

  useEffect(() => {
    void check();
  }, [check]);

  if (!update || dismissed) return null;

  return (
    <div
      className={`fixed inset-x-0 ${
        persistent ? 'top-0 z-[60]' : 'bottom-0 z-[60]'
      } flex items-center justify-center px-4 py-2 sm:px-6 sm:py-3`}
    >
      <div className="flex w-full max-w-2xl items-center gap-3 rounded-lg border border-border bg-panel/95 backdrop-blur p-3 shadow-lg">
        <div className="flex-1">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold text-fg">
              Nova versão disponível
            </span>
            <span className="text-xs font-medium text-muted">
              v{update.current} → v{update.latest}
            </span>
          </div>
          <p className="mt-1 text-xs text-subtle line-clamp-2">
            {update.body.split('\n')[0] || 'Baixe a versão mais recente.'}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <button
            type="button"
            onClick={() => {
              window.open(update.url, '_blank', 'noopener,noreferrer');
            }}
            className="flex-1 sm:w-auto px-4 py-2 rounded-lg bg-accent text-accent-fg text-sm font-medium disabled:opacity-50"
          >
            Abrir no GitHub
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="px-4 py-2 rounded-lg text-sm font-medium text-subtle hover:bg-hover"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
