export interface TextStats {
  words: number;
  characters: number;
}

/** Contagem simples para a barra de status (palavras separadas por espaço). */
export function countText(body: string): TextStats {
  const trimmed = body.trim();
  return {
    words: trimmed ? trimmed.split(/\s+/).length : 0,
    characters: body.length,
  };
}

/** Formata números grandes de forma compacta em pt-BR (1200 -> 1,2 mil). */
export function formatCompactNumber(value: number): string {
  return new Intl.NumberFormat('pt-BR', { notation: 'compact' }).format(value);
}
