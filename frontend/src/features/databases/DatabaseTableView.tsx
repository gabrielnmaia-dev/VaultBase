import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useMemo, useRef } from 'react';

import type {
  DatabaseDefinition,
  DatabaseRow,
  NoteSummary,
  SortRule,
} from '../../api/types';
import { navigateToNote } from '../../app/router';
import { CellEditor } from './CellEditor';

interface DatabaseTableViewProps {
  definition: DatabaseDefinition;
  columns: string[];
  rows: DatabaseRow[];
  sort: SortRule[];
  notes: NoteSummary[];
  onToggleSort: (prop: string) => void;
  onEditCell: (row: DatabaseRow, prop: string, value: unknown, unset?: boolean) => void;
  onAddSelectOption: (prop: string, option: string) => void;
  onOpenRow?: (row: DatabaseRow) => void;
}

const columnHelper = createColumnHelper<DatabaseRow>();

export function DatabaseTableView({
  definition,
  columns,
  rows,
  sort,
  notes,
  onToggleSort,
  onEditCell,
  onAddSelectOption,
  onOpenRow,
}: DatabaseTableViewProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const tableColumns = useMemo(
    () =>
      columns.map((colKey) =>
        columnHelper.display({
          id: colKey,
          header: () => {
            const active = sort.find((rule) => rule.prop === colKey);
            return (
              <button
                type="button"
                onClick={() => onToggleSort(colKey)}
                className="flex w-full items-center gap-1 text-left text-xs font-semibold uppercase tracking-wide text-muted hover:text-fg"
              >
                <span className="truncate">{colKey}</span>
                {active ? (
                  <span aria-hidden="true" className="text-accent">
                    {active.dir === 'asc' ? '↑' : '↓'}
                  </span>
                ) : null}
              </button>
            );
          },
          cell: ({ row }) => {
            const item = row.original;
            if (colKey === 'title') {
              return (
                <div className="flex min-w-0 items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <CellEditor
                      propName="title"
                      cell={item.props.title}
                      onCommit={(value, unset) => onEditCell(item, 'title', value, unset)}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateToNote(item.path)}
                    title={`Abrir ${item.path}`}
                    className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[11px] text-muted hover:border-accent hover:text-accent"
                  >
                    Abrir
                  </button>
                </div>
              );
            }
            return (
              <CellEditor
                propName={colKey}
                cell={item.props[colKey]}
                definition={definition.properties[colKey]}
                notes={notes}
                onCommit={(value, unset) => onEditCell(item, colKey, value, unset)}
                onAddSelectOption={
                  definition.properties[colKey]?.type === 'select'
                    ? (opt) => onAddSelectOption(colKey, opt)
                    : undefined
                }
              />
            );
          },
        }),
      ),
    [columns, definition.properties, notes, onAddSelectOption, onEditCell, onToggleSort, sort],
  );

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows,
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
  });

  const tableRows = table.getRowModel().rows;
  const virtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 40,
    overscan: 8,
  });

  const virtualItems = virtualizer.getVirtualItems();
  const totalHeight = virtualizer.getTotalSize();

  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-surface p-8 text-center text-sm text-muted">
        Nenhuma linha encontrada com os filtros atuais.
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      className="max-h-[65vh] overflow-auto rounded-lg border border-border bg-surface"
      role="region"
      aria-label="Tabela da database"
    >
      <table className="w-full min-w-[640px] border-collapse text-left">
        <thead className="sticky top-0 z-10 border-b border-border bg-panel">
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <th
                  key={header.id}
                  scope="col"
                  className="border-r border-border px-3 py-2 last:border-r-0"
                >
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {virtualItems.length > 0 ? (
            <>
              {virtualItems[0].start > 0 ? (
                <tr aria-hidden="true">
                  <td colSpan={columns.length} style={{ height: virtualItems[0].start }} />
                </tr>
              ) : null}
              {virtualItems.map((virtualRow) => {
                const row = tableRows[virtualRow.index];
                return (
                  <tr
                    key={row.id}
                    data-index={virtualRow.index}
                    className="h-10 cursor-pointer border-b border-border/70 last:border-b-0 hover:bg-hover/40"
                    onClick={(event) => {
                      if (!onOpenRow) return;
                      const target = event.target as HTMLElement | null;
                      if (target?.closest('input,textarea,select,button,a,[role="button"]')) return;
                      onOpenRow(row.original);
                    }}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td
                        key={cell.id}
                        className="max-w-[260px] border-r border-border/50 px-2.5 py-1.5 align-middle last:border-r-0"
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {virtualItems[virtualItems.length - 1].end < totalHeight ? (
                <tr aria-hidden="true">
                  <td
                    colSpan={columns.length}
                    style={{
                      height: totalHeight - virtualItems[virtualItems.length - 1].end,
                    }}
                  />
                </tr>
              ) : null}
            </>
          ) : (
            // Fallback em ambientes sem layout (jsdom) onde o virtualizer mede 0px.
            tableRows.map((row) => (
              <tr
                key={row.id}
                className="h-10 cursor-pointer border-b border-border/70 last:border-b-0 hover:bg-hover/40"
                onClick={(event) => {
                  if (!onOpenRow) return;
                  const target = event.target as HTMLElement | null;
                  if (target?.closest('input,textarea,select,button,a,[role="button"]')) return;
                  onOpenRow(row.original);
                }}
              >
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    className="max-w-[260px] border-r border-border/50 px-2.5 py-1.5 align-middle last:border-r-0"
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
