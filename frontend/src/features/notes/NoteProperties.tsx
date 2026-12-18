import { parseListProp } from './props';
import type { NoteDetail } from '../../api/types';

export function NoteProperties({ note }: { note: NoteDetail }) {
  const entries = Object.entries(note.props);

  if (entries.length === 0) {
    return <p className="text-xs text-muted">Esta nota não tem propriedades.</p>;
  }

  return (
    <div className="space-y-3">
      {entries.map(([key, value]) => {
        // TODO: tipos de propriedade ainda não foram definidos no backend;
        // por ora inferimos JSON de lista na apresentação (ver BACKEND_GAPS.md).
        const list = parseListProp(value);
        return (
          <div
            key={key}
            className="grid grid-cols-[96px_minmax(0,1fr)] items-start gap-2"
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
      <p className="pt-1 text-[11px] leading-relaxed text-subtle">
        Propriedades exibidas como texto; listas em JSON são mostradas como chips até os
        tipos serem definidos no backend.
      </p>
    </div>
  );
}
