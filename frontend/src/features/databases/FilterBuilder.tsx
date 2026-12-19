import type { FilterOperator, PropertyDefinition } from '../../api/types';
import {
  FILTER_OPERATOR_LABELS,
  FILTER_OPERATORS,
  operatorNeedsValue,
  PSEUDO_PROPERTY_OPTIONS,
} from './filterUtils';
import type { FilterRowDraft } from './filterUtils';

interface FilterBuilderProps {
  properties: Record<string, PropertyDefinition>;
  combinator: 'and' | 'or';
  rows: FilterRowDraft[];
  onChangeCombinator: (next: 'and' | 'or') => void;
  onChangeRows: (next: FilterRowDraft[]) => void;
}

export function FilterBuilder({
  properties,
  combinator,
  rows,
  onChangeCombinator,
  onChangeRows,
}: FilterBuilderProps) {
  const propNames = Array.from(
    new Set([...Object.keys(properties), ...PSEUDO_PROPERTY_OPTIONS]),
  );

  const addRow = () => {
    const firstProp = propNames[0] ?? 'title';
    onChangeRows([
      ...rows,
      {
        id: `f-${Date.now()}-${rows.length}`,
        prop: firstProp,
        op: 'eq',
        value: '',
      },
    ]);
  };

  const updateRow = (id: string, patch: Partial<FilterRowDraft>) => {
    onChangeRows(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const removeRow = (id: string) => {
    onChangeRows(rows.filter((row) => row.id !== id));
  };

  return (
    <div
      className="space-y-2 rounded-lg border border-border bg-surface p-3"
      aria-label="Construtor de filtros"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-muted">
          <span>Combinar regras com</span>
          <select
            aria-label="Combinador de filtros"
            value={combinator}
            onChange={(event) => onChangeCombinator(event.target.value as 'and' | 'or')}
            className="rounded border border-border bg-panel px-2 py-0.5 text-xs text-fg"
          >
            <option value="and">E (AND)</option>
            <option value="or">OU (OR)</option>
          </select>
        </div>
        <button
          type="button"
          onClick={addRow}
          className="rounded border border-border bg-panel px-2 py-1 text-xs font-medium text-fg hover:bg-hover"
        >
          + Adicionar filtro
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-subtle">Nenhum filtro ativo.</p>
      ) : (
        <div className="space-y-1.5">
          {rows.map((row) => (
            <div key={row.id} className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Propriedade do filtro"
                value={row.prop}
                onChange={(event) => updateRow(row.id, { prop: event.target.value })}
                className="rounded border border-border bg-panel px-2 py-1 text-xs text-fg"
              >
                {propNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Operador do filtro"
                value={row.op}
                onChange={(event) =>
                  updateRow(row.id, { op: event.target.value as FilterOperator })
                }
                className="rounded border border-border bg-panel px-2 py-1 text-xs text-fg"
              >
                {FILTER_OPERATORS.map((op) => (
                  <option key={op} value={op}>
                    {FILTER_OPERATOR_LABELS[op]}
                  </option>
                ))}
              </select>

              {operatorNeedsValue(row.op) ? (
                <input
                  type="text"
                  aria-label="Valor do filtro"
                  value={row.value}
                  onChange={(event) => updateRow(row.id, { value: event.target.value })}
                  placeholder="Valor"
                  className="min-w-[140px] flex-1 rounded border border-border bg-panel px-2 py-1 text-xs text-fg outline-none focus-visible:border-accent"
                />
              ) : null}

              <button
                type="button"
                aria-label="Remover filtro"
                onClick={() => removeRow(row.id)}
                className="rounded px-2 py-1 text-xs text-muted hover:bg-danger-soft hover:text-danger"
              >
                Remover
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
