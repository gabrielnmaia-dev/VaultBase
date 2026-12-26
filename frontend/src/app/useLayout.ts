import { useContext } from 'react';

import { LayoutContext } from './layout-context';
import type { LayoutContextValue } from './layout-context';

export function useLayout(): LayoutContextValue {
  const context = useContext(LayoutContext);
  if (!context) throw new Error('useLayout precisa estar dentro de LayoutProvider');
  return context;
}
