import { createContext } from 'react';

import type { Tab, TabTarget, TabsState } from './tabsState';

export interface TabsContextValue {
  state: TabsState;
  active: Tab | null;
  openTarget: (target: TabTarget, options?: { newTab?: boolean }) => void;
  activateTab: (id: string) => void;
  closeTab: (id: string) => void;
  closeOtherTabs: (id: string) => void;
  reorderTabs: (fromIndex: number, toIndex: number) => void;
  renamePath: (fromPath: string, toPath: string) => void;
  closeNoteTabs: (path: string) => void;
  goBack: () => void;
  goForward: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
}

export const TabsContext = createContext<TabsContextValue | null>(null);
