import type { DragEndEvent } from '@dnd-kit/core';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { DatabaseGroup, DatabaseRow } from '../../api/types';
import { DatabaseBoardView, EMPTY_GROUP_KEY } from './DatabaseBoardView';

let capturedDragEnd: ((event: DragEndEvent) => void) | null = null;

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({
    children,
    onDragEnd,
  }: {
    children: ReactNode;
    onDragEnd: (event: DragEndEvent) => void;
  }) => {
    capturedDragEnd = onDragEnd;
    return <div>{children}</div>;
  },
  useDraggable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: () => undefined,
    transform: null,
    isDragging: false,
  }),
  useDroppable: () => ({
    setNodeRef: () => undefined,
    isOver: false,
  }),
}));

const sampleRow: DatabaseRow = {
  path: 'Projetos/Alpha.md',
  title: 'Alpha',
  version: 'v1',
  props: {
    title: { value: 'Alpha', type: 'text', valid: true },
    status: { value: 'ideia', type: 'select', valid: true },
  },
};

const sampleGroups: DatabaseGroup[] = [
  { key: 'ideia', label: 'ideia', count: 1, rows: [sampleRow] },
  { key: 'feito', label: 'feito', count: 0, rows: [] },
  { key: EMPTY_GROUP_KEY, label: 'Sem valor', count: 0, rows: [] },
];

describe('DatabaseBoardView drag', () => {
  it('move cartão entre colunas e ignora soltura na mesma coluna', () => {
    const onMoveCard = vi.fn();
    render(
      <DatabaseBoardView
        groups={sampleGroups}
        groupBy="status"
        onMoveCard={onMoveCard}
        onCreateInGroup={vi.fn()}
      />,
    );

    expect(screen.getByTestId('kanban-card-Projetos/Alpha.md')).toBeInTheDocument();
    expect(capturedDragEnd).not.toBeNull();

    // Soltar na mesma coluna não dispara escrita.
    capturedDragEnd?.({
      active: { id: sampleRow.path, data: { current: { row: sampleRow } } },
      over: { id: 'ideia' },
    } as unknown as DragEndEvent);
    expect(onMoveCard).not.toHaveBeenCalled();

    // Soltar em outra coluna chama onMoveCard com a nova opção.
    capturedDragEnd?.({
      active: { id: sampleRow.path, data: { current: { row: sampleRow } } },
      over: { id: 'feito' },
    } as unknown as DragEndEvent);
    expect(onMoveCard).toHaveBeenCalledWith(sampleRow, 'feito');

    // Soltar em "Sem valor" envia EMPTY_GROUP_KEY.
    capturedDragEnd?.({
      active: { id: sampleRow.path, data: { current: { row: sampleRow } } },
      over: { id: EMPTY_GROUP_KEY },
    } as unknown as DragEndEvent);
    expect(onMoveCard).toHaveBeenLastCalledWith(sampleRow, EMPTY_GROUP_KEY);
  });
});
