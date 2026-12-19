/**
 * Codifica um caminho de nota para uso na URL da API preservando as barras.
 *
 * A API espera /notes/sub/nota.md, não /notes/sub%2Fnota.md. Por isso cada
 * segmento é codificado individualmente com encodeURIComponent.
 */
export function encodeNotePath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/** Codifica um caminho de nota para a rota hash do front (#/note/...). */
export function noteHashPath(path: string): string {
  return `#/note/${encodeNotePath(path)}`;
}

/** Codifica um caminho de database (.vbase) para a rota hash (#/database/...). */
export function databaseHashPath(path: string): string {
  return `#/database/${encodeNotePath(path)}`;
}

/** Decodifica o caminho vindo da rota hash de volta para o path lógico da vault. */
export function decodeNotePathParam(encoded: string): string {
  return encoded
    .split('/')
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        // Segmento com % inválido: mantém como veio para a UI mostrar o erro.
        return segment;
      }
    })
    .join('/');
}
