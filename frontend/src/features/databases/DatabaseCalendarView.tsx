import { useMemo, useState } from 'react';

import type { DatabaseRow } from '../../api/types';
import { navigateToNote } from '../../app/router';

interface DatabaseCalendarViewProps {
  rows: DatabaseRow[];
  dateProp: string;
  onCreateOnDate: (isoDate: string) => void;
}

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function DatabaseCalendarView({
  rows,
  dateProp,
  onCreateOnDate,
}: DatabaseCalendarViewProps) {
  const today = useMemo(() => new Date(), []);
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth()); // 0..11

  const monthLabel = useMemo(
    () =>
      new Date(year, month, 1).toLocaleDateString('pt-BR', {
        month: 'long',
        year: 'numeric',
      }),
    [year, month],
  );

  const itemsByDate = useMemo(() => {
    const map = new Map<string, DatabaseRow[]>();
    for (const row of rows) {
      const cell = row.props[dateProp];
      if (!cell || !cell.valid || typeof cell.value !== 'string') continue;
      const iso = cell.value.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) continue;
      const list = map.get(iso) ?? [];
      list.push(row);
      map.set(iso, list);
    }
    return map;
  }, [rows, dateProp]);

  const cells = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const result: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < firstDay; i += 1) result.push({ iso: null, day: null });
    for (let d = 1; d <= daysInMonth; d += 1) {
      result.push({ iso: `${year}-${pad2(month + 1)}-${pad2(d)}`, day: d });
    }
    while (result.length % 7 !== 0) result.push({ iso: null, day: null });
    return result;
  }, [year, month]);

  const goPrev = () => {
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const goNext = () => {
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else {
      setMonth((m) => m + 1);
    }
  };

  return (
    <div className="space-y-3" aria-label={`Calendário por ${dateProp}`}>
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={goPrev}
          className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs text-fg hover:bg-hover"
        >
          ← Anterior
        </button>
        <h3 className="text-sm font-semibold capitalize text-fg">{monthLabel}</h3>
        <button
          type="button"
          onClick={goNext}
          className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs text-fg hover:bg-hover"
        >
          Próximo →
        </button>
      </div>

      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-border bg-border">
        {WEEKDAYS.map((dayName) => (
          <div
            key={dayName}
            className="bg-panel px-2 py-1.5 text-center text-[11px] font-semibold uppercase text-muted"
          >
            {dayName}
          </div>
        ))}
        {cells.map((cell, index) => {
          if (!cell.iso || cell.day === null) {
            return <div key={`empty-${index}`} className="min-h-[88px] bg-surface/50" />;
          }
          const iso = cell.iso;
          const items = itemsByDate.get(iso) ?? [];
          return (
            <div
              key={iso}
              data-testid={`calendar-day-${iso}`}
              onClick={() => onCreateOnDate(iso)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onCreateOnDate(iso);
                }
              }}
              aria-label={`Criar linha em ${iso}`}
              className="flex min-h-[88px] cursor-pointer flex-col gap-1 bg-surface p-1.5 transition-colors hover:bg-hover/60"
            >
              <span className="text-[11px] font-medium tabular-nums text-subtle">
                {cell.day}
              </span>
              {items.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    navigateToNote(item.path);
                  }}
                  className="truncate rounded bg-accent-soft px-1.5 py-0.5 text-left text-[11px] font-medium text-accent hover:underline"
                >
                  {item.title}
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
