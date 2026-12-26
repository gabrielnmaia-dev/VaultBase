import { request } from './client';

/**
 * Versão atual do front (injetada pelo Vite via define em vite.config.ts).
 */
declare const __APP_VERSION__: string;

export const APP_VERSION = __APP_VERSION__;

interface UpdateInfo {
  current: string;
  latest: string;
  url: string;
  name: string;
  body: string;
}

/**
 * Verifica se há uma nova versão disponível consultando o backend
 * (GET /version/latest), que por sua vez consulta o GitHub.
 *
 * Evita problemas de CSP e do plugin HTTP do Tauri (que só acessa loopback),
 * já que a requisição fica dentro do próprio app.
 *
 * Retorna null se não houver atualização ou se não for possível consultar.
 */
export async function checkForUpdate(): Promise<
  | null
  | {
      current: string;
      latest: string;
      url: string;
      name: string;
      body: string;
    }
> {
  try {
    const result = await request<UpdateInfo | null>('/version/latest');
    // O contrato prevê objeto ou null; qualquer outra coisa (ex.: proxy/mock)
    // não deve derrubar a UI.
    if (
      !result ||
      typeof result !== 'object' ||
      typeof result.current !== 'string' ||
      typeof result.latest !== 'string' ||
      typeof result.url !== 'string' ||
      typeof result.body !== 'string'
    ) {
      return null;
    }
    return result;
  } catch {
    // Falha de rede ou timeout: não mostra erro ao usuário, apenas ignora.
    return null;
  }
}

export function isNewerThan(latest: string, current: string): boolean {
  const parse = (v: string) => v.split('.').map((n) => Number(n) || 0);
  const a = parse(latest);
  const b = parse(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}
