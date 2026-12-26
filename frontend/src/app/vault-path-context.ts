import { createContext } from 'react';

/** Caminho da vault em execução (desktop) ou null no modo navegador. */
export const VaultPathContext = createContext<string | null>(null);
