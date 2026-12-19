import { DndContext, useDraggable, useDroppable } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { useState } from 'react';

import type { DatabaseGroup, DatabaseRow } from '../../api/types';
import { navigateToNote } from '../../app/router';
import { PlusIcon } from '../../components/icons';

export const EMPTY_GROUP_KEY = '__empty__';

interface DatabaseBoardViewProps {
  groups: DatabaseGroup[];
  groupBy: string;
  onMoveCard: (row: DatabaseRow, targetGroupKey: string) => void;
  onCreateInGroup: (groupKey: string, title: string) => void;
}

function KanbanCard({ row }: { row: DatabaseRow }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: row.path,
    data: { row },
  });

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
      }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      data-testid={`kanban-card-${row.path}`}
      className={`cursor-grab rounded-lg border border-border bg-panel p-2.5 shadow-sm transition-shadow active:cursor-grabbing ${
        isDragging ? 'z-20 opacity-75 shadow-md ring-2 ring-accent' : 'hover:border-border-strong'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[13px] font-medium text-fg">{row.title}</span>
        <button
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => navigateToNote(row.path)}
          className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-accent hover:bg-accent-soft"
        >
          Abrir
        </button>
      </div>
      <span className="mt-1 block truncate font-mono text-[10px] text-subtle">
        {row.path}
      </span>
    </div>
  );
}

function KanbanColumn({
  group,
  onCreateInGroup,
}: {
  group: DatabaseGroup;
  onCreateInGroup: (groupKey: string, title: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: group.key,
  });
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');

  return (
    <section
      ref={setNodeRef}
      data-testid={`kanban-column-${group.key}`}
      aria-label={`Coluna ${group.label}`}
      className={`flex w-72 shrink-0 flex-col rounded-xl border bg-surface p-2.5 transition-colors ${
        isOver ? 'border-accent bg-accent-soft/20' : 'border-border'
      }`}
    >
      <header className="mb-2 flex items-center justify-between px-1">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-fg">
          {group.label}
        </h3>
        <span className="rounded-full bg-panel px-2 py-0.5 text-[11px] tabular-nums text-muted">
          {group.count}
        </span>
      </header>

      <div className="flex flex-1 flex-col gap-2">
        {group.rows.map((row) => (
          <KanbanCard key={row.path} row={row} />
        ))}
      </div>

      {adding ? (
        <form
          className="mt-2 space-y-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = title.trim();
            if (trimmed) {
              onCreateInGroup(group.key, trimmed);
            }
            setTitle('');
            setAdding(false);
          }}
        >
          <input
            type="text"
            autoFocus
            placeholder="Título do cartão"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="w-full rounded border border-accent bg-panel px-2 py-1 text-xs text-fg outline-none"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="submit"
              className="rounded bg-accent px-2 py-1 text-xs font-medium text-white"
            >
              Criar
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setTitle('');
              }}
              className="rounded px-2 py-1 text-xs text-muted hover:bg-hover"
            >
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-muted hover:bg-hover hover:text-fg"
        >
          <PlusIcon className="text-[13px]" />
          Adicionar cartão
        </button>
      )}
    </section>
  );
}

export function DatabaseBoardView({
  groups,
  groupBy,
  onMoveCard,
  onCreateInGroup,
}: DatabaseBoardViewProps) {
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const targetKey = String(over.id);
    const draggedRow = active.data.current?.row as DatabaseRow | undefined;
    if (!draggedRow) return;
    const currentCell = draggedRow.props[groupBy];
    const currentKey =
      currentCell?.valid && typeof currentCell.value === 'string' && currentCell.value
        ? currentCell.value
        : EMPTY_GROUP_KEY;
    if (currentKey === targetKey) return;
    onMoveCard(draggedRow, targetKey);
  };

  return (
    <DndContext onDragEnd={handleDragEnd}>
      <div
        className="flex gap-3 overflow-x-auto pb-3"
        aria-label={`Quadro Kanban agrupado por ${groupBy}`}
      >
        {groups.map((group) => (
          <KanbanColumn
            key={group.key}
            group={group}
            onCreateInGroup={onCreateInGroup}
          />
        ))}
      </div>
    </DndContext>
  );
}
