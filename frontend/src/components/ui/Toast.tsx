import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { ToastContext, type ToastKind } from './toast-context';

interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
}
const TOAST_DURATION_MS = 4000;

/** Avisos curtos e temporários (nunca banners fixos na tela). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const notify = useCallback((text: string, kind: ToastKind = 'info') => {
    const id = nextIdRef.current;
    nextIdRef.current += 1;
    setToasts((previous) => [...previous.slice(-2), { id, kind, text }]);
    const timer = window.setTimeout(() => {
      timersRef.current.delete(timer);
      setToasts((previous) => previous.filter((toast) => toast.id !== id));
    }, TOAST_DURATION_MS);
    timersRef.current.add(timer);
  }, []);

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed bottom-8 right-4 z-[90] flex max-w-sm flex-col items-end gap-2"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto rounded-md border px-3 py-2 text-[13px] shadow-[var(--vb-shadow)] ${
              toast.kind === 'error'
                ? 'border-danger/40 bg-panel text-danger'
                : toast.kind === 'success'
                  ? 'border-success/40 bg-panel text-fg'
                  : 'border-border bg-panel text-fg'
            }`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
