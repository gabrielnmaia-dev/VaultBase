import { useContext } from 'react';

import { TabsContext, type TabsContextValue } from './tabs-context';

export function useTabs(): TabsContextValue {
  const context = useContext(TabsContext);
  if (!context) throw new Error('useTabs precisa estar dentro de TabsProvider');
  return context;
}
