import { createContext } from 'react';

import type { LayoutState } from '../settings/layout';

export interface LayoutContextValue {
  layout: LayoutState;
  updateLayout: (patch: Partial<LayoutState>) => void;
}

export const LayoutContext = createContext<LayoutContextValue | null>(null);
