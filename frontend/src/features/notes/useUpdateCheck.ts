import { useEffect, useState } from 'react';

import { checkForUpdate } from '../../api/updates';

export interface AvailableUpdate {
  current: string;
  latest: string;
  url: string;
  name: string;
  body: string;
}

/**
 * Consulta /version/latest uma vez ao abrir o app. O aviso deixou de ser um
 * banner fixo: vira um indicador discreto na barra de status.
 */
export function useUpdateCheck(): AvailableUpdate | null {
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);

  useEffect(() => {
    let active = true;
    void checkForUpdate()
      .then((result) => {
        if (active && result) setUpdate(result);
      })
      .catch(() => {
        // Falha silenciosa: atualização é um extra, não um erro da tela.
      });
    return () => {
      active = false;
    };
  }, []);

  return update;
}
