import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { loadLayout, sanitizeLayout, saveLayout } from '../settings/layout';
import type { LayoutState } from '../settings/layout';
import { LayoutContext } from './layout-context';

/** Estado de layout persistido no dispositivo (nunca dentro da vault). */
export function LayoutProvider({ children }: { children: ReactNode }) {
  const [layout, setLayout] = useState<LayoutState>(() => loadLayout());

  // Persiste após cada mudança; salvar o estado inicial também normaliza
  // eventuais valores legados/sanitizados no armazenamento local.
  useEffect(() => {
    saveLayout(layout);
  }, [layout]);

  const updateLayout = useCallback((patch: Partial<LayoutState>) => {
    setLayout((previous) => sanitizeLayout({ ...previous, ...patch }));
  }, []);

  const value = useMemo(() => ({ layout, updateLayout }), [layout, updateLayout]);
  return <LayoutContext.Provider value={value}>{children}</LayoutContext.Provider>;
}
