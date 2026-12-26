import type { ReactNode } from 'react';

/** Chip de tecla (atalho) com espaçamento e borda próprios. */
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}
