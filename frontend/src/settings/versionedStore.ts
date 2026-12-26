/**
 * Leitura/escrita de dados locais com envelope versionado.
 *
 * Nesta etapa o adaptador é o `localStorage` (navegador e testes). A etapa de
 * Configurações troca o adaptador pelo store do Tauri no desktop mantendo o
 * mesmo envelope `{ schemaVersion, data }` e as migrações explícitas.
 */

export interface VersionedEnvelope<T> {
  schemaVersion: number;
  data: T;
}

export interface VersionedStoreOptions<T> {
  version: number;
  fallback: T;
  /**
   * Migra dados de uma versão anterior (ou formato legado) para a versão atual.
   * Recebe `fromVersion = 0` quando o valor gravado não tem envelope.
   */
  migrate?: (data: unknown, fromVersion: number) => T | null;
}

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    // localStorage pode lançar em modo privado/WebView restrita.
    return null;
  }
}

export function loadVersioned<T>(key: string, options: VersionedStoreOptions<T>): T {
  const storage = getStorage();
  if (!storage) return options.fallback;

  let parsed: unknown;
  try {
    const raw = storage.getItem(key);
    if (raw === null) return options.fallback;
    parsed = JSON.parse(raw);
  } catch {
    return options.fallback;
  }

  const isEnvelope =
    parsed !== null &&
    typeof parsed === 'object' &&
    'schemaVersion' in parsed &&
    typeof (parsed as { schemaVersion: unknown }).schemaVersion === 'number' &&
    'data' in parsed;

  if (!isEnvelope) {
    if (!options.migrate) return options.fallback;
    const migrated = options.migrate(parsed, 0);
    return migrated ?? options.fallback;
  }

  const envelope = parsed as VersionedEnvelope<unknown>;
  if (envelope.schemaVersion === options.version) {
    return (envelope.data as T) ?? options.fallback;
  }
  if (envelope.schemaVersion < options.version && options.migrate) {
    const migrated = options.migrate(envelope.data, envelope.schemaVersion);
    return migrated ?? options.fallback;
  }
  // Versão futura/desconhecida: não tenta adivinhar, usa o padrão.
  return options.fallback;
}

export function saveVersioned<T>(key: string, version: number, data: T): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const envelope: VersionedEnvelope<T> = { schemaVersion: version, data };
    storage.setItem(key, JSON.stringify(envelope));
  } catch {
    // Sem persistência disponível, o estado continua valendo na sessão.
  }
}

export function removeVersioned(key: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // ignora indisponibilidade do armazenamento local
  }
}
