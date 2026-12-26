import { parseListProp } from './props';
import type { NoteDetail } from '../../api/types';

export function NoteProperties({ note }: { note: NoteDetail }) {
  const entries = Object.entries(note.props);

  if (entries.length === 0) {
    return (
      <p className="text-xs text-muted">
        Nenhuma propriedade personalizada. Use “Editar nota” para adicionar.
      </p>
    );
  }

  return (
    <dl className="space-y-2.5">
      {entries.map(([key, value]) => {
        // O contrato ainda entrega props como texto; listas em JSON viram chips
        // apenas na apresentação (ver docs/BACKEND_GAPS.md).
        const list = parseListProp(value);
        return (
          <div
            key={key}
            className="grid grid-cols-[minmax(80px,140px)_minmax(0,1fr)] items-start gap-3"
          >
            <dt className="truncate font-mono text-[11px] text-subtle" title={key}>
              {key}
            </dt>
            <dd className="min-w-0 text-[13px] text-fg">
              {list ? (
                <span className="flex flex-wrap gap-1">
                  {list.map((item, index) => (
                    <span
                      key={`${item}-${index}`}
                      className="rounded-md bg-tag-bg px-1.5 py-0.5 text-[11px] text-tag-fg"
                    >
                      {item}
                    </span>
                  ))}
                </span>
              ) : (
                <span className="break-words whitespace-pre-wrap">{value}</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
