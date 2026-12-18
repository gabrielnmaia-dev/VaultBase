/**
 * O backend ainda serializa props como texto. Se o texto for um JSON de lista,
 * tratamos como lista de chips só na apresentação.
 *
 * TODO: substituir esta inferência quando o contrato de propriedades tipadas
 * for definido no backend (ver docs/DECISIONS.md e docs/BACKEND_GAPS.md).
 */
export function parseListProp(value: string): string[] | null {
  const trimmed = value.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) return null;
    return parsed.map((item) => (typeof item === 'string' ? item : JSON.stringify(item)));
  } catch {
    return null;
  }
}
