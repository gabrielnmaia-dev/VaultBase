import type {
  FilterLeaf,
  FilterNode,
  FilterOperator,
  PropertyDefinition,
} from '../../api/types';

export interface FilterRowDraft {
  id: string;
  prop: string;
  op: FilterOperator;
  value: string;
}

export const FILTER_OPERATOR_LABELS: Record<FilterOperator, string> = {
  eq: 'igual a',
  neq: 'diferente de',
  contains: 'contém',
  not_contains: 'não contém',
  gt: 'maior que',
  gte: 'maior ou igual',
  lt: 'menor que',
  lte: 'menor ou igual',
  before: 'antes de',
  after: 'depois de',
  in: 'em (lista)',
  is_empty: 'está vazio',
  is_not_empty: 'não está vazio',
};

export const FILTER_OPERATORS: FilterOperator[] = [
  'eq',
  'neq',
  'contains',
  'not_contains',
  'gt',
  'gte',
  'lt',
  'lte',
  'before',
  'after',
  'in',
  'is_empty',
  'is_not_empty',
];

export const PSEUDO_PROPERTY_OPTIONS = ['title', 'path', 'folder', 'tags', 'updated'];

export function operatorNeedsValue(op: FilterOperator): boolean {
  return op !== 'is_empty' && op !== 'is_not_empty';
}

export function rowsToFilterNode(
  rows: FilterRowDraft[],
  combinator: 'and' | 'or',
  properties: Record<string, PropertyDefinition>,
): FilterNode | null {
  const leaves: FilterLeaf[] = [];
  for (const row of rows) {
    if (!row.prop) continue;
    if (!operatorNeedsValue(row.op)) {
      leaves.push({ prop: row.prop, op: row.op });
      continue;
    }
    const raw = row.value.trim();
    if (!raw) continue;
    const def = properties[row.prop];
    let parsedValue: unknown = raw;
    if (row.op === 'in') {
      parsedValue = raw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    } else if (def?.type === 'number' || row.prop === 'updated') {
      const n = Number(raw);
      parsedValue = Number.isNaN(n) ? raw : n;
    } else if (def?.type === 'checkbox') {
      parsedValue = ['true', 'sim', 'yes', '1'].includes(raw.toLowerCase());
    }
    leaves.push({ prop: row.prop, op: row.op, value: parsedValue });
  }
  if (leaves.length === 0) return null;
  if (leaves.length === 1) return leaves[0];
  return combinator === 'and' ? { and: leaves } : { or: leaves };
}

export function filterNodeToDraft(node: FilterNode | null | undefined): {
  combinator: 'and' | 'or';
  rows: FilterRowDraft[];
} {
  if (!node) return { combinator: 'and', rows: [] };
  const makeRow = (leaf: FilterLeaf, index: number): FilterRowDraft => ({
    id: `f-${index}-${leaf.prop}`,
    prop: leaf.prop,
    op: leaf.op,
    value: Array.isArray(leaf.value)
      ? leaf.value.join(', ')
      : leaf.value === undefined || leaf.value === null
        ? ''
        : String(leaf.value),
  });

  if ('prop' in node && 'op' in node) {
    return { combinator: 'and', rows: [makeRow(node, 0)] };
  }
  if ('or' in node && Array.isArray(node.or)) {
    const leaves = node.or.filter((c): c is FilterLeaf => 'prop' in c && 'op' in c);
    return { combinator: 'or', rows: leaves.map(makeRow) };
  }
  if ('and' in node && Array.isArray(node.and)) {
    const leaves = node.and.filter((c): c is FilterLeaf => 'prop' in c && 'op' in c);
    return { combinator: 'and', rows: leaves.map(makeRow) };
  }
  return { combinator: 'and', rows: [] };
}

/** Garante que URLs clicáveis não usem esquemas perigosos como javascript:. */
export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:'
    );
  } catch {
    return false;
  }
}

export function formatCellDisplay(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map((item) => String(item)).join(', ');
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  return String(value);
}
