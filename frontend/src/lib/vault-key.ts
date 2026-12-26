/**
 * Identidade local de uma vault sem gravar nada dentro dela.
 *
 * O backend ainda não expõe o caminho da vault em execução (ver
 * docs/BACKEND_GAPS.md, item 11). No desktop usamos o caminho escolhido no
 * DesktopGate; no navegador (ou quando desconhecido) usamos a chave fixa
 * `navegador`, para que favoritos/recentes/padrões continuem funcionando.
 */

export const BROWSER_VAULT_SCOPE = 'navegador';

/** Hash FNV-1a de 32 bits em hexadecimal (suficiente para chave local estável). */
export function hashString(input: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function normalizeVaultPath(vaultPath: string): string {
  const unified = vaultPath.trim().replace(/\\/g, '/').replace(/\/+/g, '/');
  if (unified === '/') return unified;
  return unified.replace(/\/+$/, '');
}

/** Escopo estável por vault: hash do caminho no desktop, `navegador` sem caminho. */
export function vaultScope(vaultPath: string | null | undefined): string {
  if (!vaultPath || !vaultPath.trim()) return BROWSER_VAULT_SCOPE;
  return `vault-${hashString(normalizeVaultPath(vaultPath))}`;
}

export function vaultStorageKey(scope: string, name: string): string {
  return `vaultbase:vault:${scope}:${name}`;
}

/** Último segmento do caminho da vault, para exibição na sidebar. */
export function vaultDisplayName(vaultPath: string | null | undefined): string {
  if (!vaultPath || !vaultPath.trim()) return 'Vault local';
  const normalized = normalizeVaultPath(vaultPath);
  const parts = normalized.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? normalized;
}
