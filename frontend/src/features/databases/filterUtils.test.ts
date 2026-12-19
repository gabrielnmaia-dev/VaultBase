import { describe, expect, it } from 'vitest';

import {
  filterNodeToDraft,
  isSafeHttpUrl,
  rowsToFilterNode,
} from './filterUtils';

describe('filterUtils', () => {
  it('converte linhas de filtro para árvore AND/OR e volta', () => {
    const props = {
      status: { type: 'select' as const, options: ['ideia', 'fazendo'] },
      prioridade: { type: 'number' as const },
    };
    const node = rowsToFilterNode(
      [
        { id: '1', prop: 'status', op: 'eq', value: 'fazendo' },
        { id: '2', prop: 'prioridade', op: 'gte', value: '2' },
        { id: '3', prop: 'status', op: 'is_not_empty', value: '' },
      ],
      'or',
      props,
    );

    expect(node).toEqual({
      or: [
        { prop: 'status', op: 'eq', value: 'fazendo' },
        { prop: 'prioridade', op: 'gte', value: 2 },
        { prop: 'status', op: 'is_not_empty' },
      ],
    });

    const draft = filterNodeToDraft(node);
    expect(draft.combinator).toBe('or');
    expect(draft.rows).toHaveLength(3);
    expect(draft.rows[1].value).toBe('2');
  });

  it('devolve nó folha único quando há apenas 1 filtro válido', () => {
    const node = rowsToFilterNode(
      [{ id: '1', prop: 'title', op: 'contains', value: 'Alpha' }],
      'and',
      {},
    );
    expect(node).toEqual({ prop: 'title', op: 'contains', value: 'Alpha' });
  });

  it('valida URLs seguras e bloqueia javascript:', () => {
    expect(isSafeHttpUrl('https://example.com')).toBe(true);
    expect(isSafeHttpUrl('http://127.0.0.1:8000')).toBe(true);
    expect(isSafeHttpUrl('mailto:a@b.com')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>')).toBe(false);
  });
});
