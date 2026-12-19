import { useState } from 'react';

import type { DatabaseCellValue, NoteSummary, PropertyDefinition } from '../../api/types';
import { navigateToNote } from '../../app/router';
import { formatCellDisplay, isSafeHttpUrl } from './filterUtils';

interface CellEditorProps {
  propName: string;
  cell: DatabaseCellValue | undefined;
  definition?: PropertyDefinition;
  readOnly?: boolean;
  notes?: NoteSummary[];
  onCommit: (value: unknown, unset?: boolean) => void;
  onAddSelectOption?: (option: string) => void;
}

function InvalidBadge({ raw }: { raw: unknown }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded bg-danger-soft px-1.5 py-0.5 text-[11px] text-danger"
      title={`Valor inválido: ${formatCellDisplay(raw)}`}
    >
      <span className="font-semibold">inválido</span>
      <span className="max-w-[90px] truncate">{formatCellDisplay(raw)}</span>
    </span>
  );
}

export function CellEditor({
  propName,
  cell,
  definition,
  readOnly = false,
  notes = [],
  onCommit,
  onAddSelectOption,
}: CellEditorProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [newOption, setNewOption] = useState('');

  const type = definition?.type ?? cell?.type ?? 'text';
  const value = cell?.value;
  const valid = cell?.valid ?? true;

  if (propName === 'path' || propName === 'folder' || propName === 'updated') {
    const text =
      propName === 'updated' && typeof value === 'number'
        ? new Date(value * 1000).toLocaleDateString('pt-BR')
        : formatCellDisplay(value);
    return (
      <span className="truncate font-mono text-[11px] text-subtle" title={text}>
        {text || '—'}
      </span>
    );
  }

  if (type === 'checkbox') {
    const checked = valid && value === true;
    return (
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          aria-label={`Editar ${propName}`}
          checked={checked}
          disabled={readOnly}
          onChange={(event) => onCommit(event.target.checked)}
          className="h-4 w-4 rounded border-border accent-accent"
        />
        {!valid ? <InvalidBadge raw={value} /> : null}
      </div>
    );
  }

  if (readOnly) {
    return (
      <span className="truncate text-[13px] text-fg">
        {!valid ? <InvalidBadge raw={value} /> : formatCellDisplay(value) || '—'}
      </span>
    );
  }

  if (type === 'select') {
    const options = definition?.options ?? [];
    const current = valid && typeof value === 'string' ? value : '';
    return (
      <div className="flex min-w-0 items-center gap-1.5">
        <select
          aria-label={`Editar ${propName}`}
          value={current}
          onChange={(event) => {
            const next = event.target.value;
            if (next === '__new__') {
              setEditing(true);
              setNewOption('');
              return;
            }
            onCommit(next || null, !next);
          }}
          className="max-w-full rounded border border-border bg-surface px-1.5 py-0.5 text-[12px] text-fg outline-none focus-visible:border-accent"
        >
          <option value="">Sem valor</option>
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
          {onAddSelectOption ? <option value="__new__">+ Nova opção…</option> : null}
        </select>
        {!valid ? <InvalidBadge raw={value} /> : null}
        {editing ? (
          <form
            className="flex items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              const trimmed = newOption.trim();
              if (trimmed) {
                onAddSelectOption?.(trimmed);
                onCommit(trimmed);
              }
              setEditing(false);
            }}
          >
            <input
              type="text"
              autoFocus
              aria-label={`Nova opção para ${propName}`}
              value={newOption}
              onChange={(event) => setNewOption(event.target.value)}
              onBlur={() => setEditing(false)}
              placeholder="Opção"
              className="w-24 rounded border border-accent bg-surface px-1.5 py-0.5 text-[12px] text-fg outline-none"
            />
          </form>
        ) : null}
      </div>
    );
  }

  if (type === 'multi_select') {
    const selected = valid && Array.isArray(value) ? value.map(String) : [];
    const options = definition?.options ?? [];
    return (
      <div className="flex flex-wrap items-center gap-1">
        {selected.map((chip) => (
          <span
            key={chip}
            className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent"
          >
            {chip}
            <button
              type="button"
              aria-label={`Remover ${chip} de ${propName}`}
              onClick={() => {
                const next = selected.filter((item) => item !== chip);
                onCommit(next, next.length === 0);
              }}
              className="hover:text-danger"
            >
              ×
            </button>
          </span>
        ))}
        {!valid ? <InvalidBadge raw={value} /> : null}
        <select
          aria-label={`Adicionar opção em ${propName}`}
          value=""
          onChange={(event) => {
            const pick = event.target.value;
            if (!pick) return;
            if (!selected.includes(pick)) {
              onCommit([...selected, pick]);
            }
          }}
          className="rounded border border-border bg-surface px-1 py-0.5 text-[11px] text-muted"
        >
          <option value="">+</option>
          {options
            .filter((opt) => !selected.includes(opt))
            .map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
        </select>
      </div>
    );
  }

  if (type === 'relation') {
    const targets = valid && Array.isArray(value) ? value.map(String) : [];
    return (
      <div className="flex flex-wrap items-center gap-1">
        {targets.map((target) => {
          const match = notes.find(
            (n) =>
              n.path.toLowerCase() === target.toLowerCase() ||
              n.path.toLowerCase().endsWith(`/${target.toLowerCase()}.md`) ||
              n.title.toLowerCase() === target.toLowerCase() ||
              n.path.replace(/\.md$/i, '').toLowerCase() === target.toLowerCase(),
          );
          return (
            <span
              key={target}
              className="inline-flex items-center gap-1 rounded bg-surface px-1.5 py-0.5 text-[11px] text-fg border border-border"
            >
              {match ? (
                <button
                  type="button"
                  onClick={() => navigateToNote(match.path)}
                  className="text-accent hover:underline"
                >
                  {target}
                </button>
              ) : (
                <span>{target}</span>
              )}
              <button
                type="button"
                aria-label={`Remover relação ${target}`}
                onClick={() => {
                  const next = targets.filter((t) => t !== target);
                  onCommit(
                    next.map((t) => `[[${t}]]`),
                    next.length === 0,
                  );
                }}
                className="text-subtle hover:text-danger"
              >
                ×
              </button>
            </span>
          );
        })}
        {!valid ? <InvalidBadge raw={value} /> : null}
        <select
          aria-label={`Adicionar relação em ${propName}`}
          value=""
          onChange={(event) => {
            const stem = event.target.value;
            if (!stem) return;
            const next = targets.includes(stem) ? targets : [...targets, stem];
            onCommit(next.map((t) => `[[${t}]]`));
          }}
          className="rounded border border-border bg-surface px-1 py-0.5 text-[11px] text-muted"
        >
          <option value="">+ nota</option>
          {notes.map((n) => {
            const stem = n.path.split('/').pop()?.replace(/\.md$/i, '') ?? n.title;
            return (
              <option key={n.path} value={stem}>
                {n.title}
              </option>
            );
          })}
        </select>
      </div>
    );
  }

  if (type === 'date') {
    const iso =
      valid && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)
        ? value.slice(0, 10)
        : '';
    return (
      <div className="flex items-center gap-1.5">
        <input
          type="date"
          aria-label={`Editar ${propName}`}
          value={iso}
          onChange={(event) => {
            const next = event.target.value;
            onCommit(next || null, !next);
          }}
          className="rounded border border-border bg-surface px-1.5 py-0.5 text-[12px] text-fg outline-none focus-visible:border-accent"
        />
        {!valid ? <InvalidBadge raw={value} /> : null}
      </div>
    );
  }

  if (editing) {
    return (
      <input
        type={type === 'number' ? 'number' : type === 'url' ? 'url' : 'text'}
        autoFocus
        aria-label={`Editar ${propName}`}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          setEditing(false);
          const trimmed = draft.trim();
          if (!trimmed) {
            onCommit(null, true);
            return;
          }
          if (type === 'number') {
            const n = Number(trimmed);
            onCommit(Number.isNaN(n) ? trimmed : n);
          } else if (type === 'list' || propName === 'tags') {
            onCommit(
              trimmed
                .split(',')
                .map((item) => item.trim())
                .filter(Boolean),
            );
          } else {
            onCommit(trimmed);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur();
          } else if (event.key === 'Escape') {
            setEditing(false);
          }
        }}
        className="w-full min-w-[80px] rounded border border-accent bg-surface px-1.5 py-0.5 text-[12px] text-fg outline-none"
      />
    );
  }

  if (type === 'url' && valid && typeof value === 'string' && value) {
    const safe = isSafeHttpUrl(value);
    return (
      <div className="flex min-w-0 items-center gap-1.5">
        {safe ? (
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            className="truncate text-[12px] text-accent hover:underline"
          >
            {value}
          </a>
        ) : (
          <InvalidBadge raw={value} />
        )}
        <button
          type="button"
          aria-label={`Editar ${propName}`}
          onClick={() => {
            setDraft(value);
            setEditing(true);
          }}
          className="shrink-0 text-[11px] text-subtle hover:text-fg"
        >
          editar
        </button>
      </div>
    );
  }

  const display = formatCellDisplay(value);
  return (
    <button
      type="button"
      aria-label={`Editar ${propName}`}
      onClick={() => {
        setDraft(display);
        setEditing(true);
      }}
      className="flex min-h-[24px] w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-[13px] text-fg hover:bg-hover"
    >
      {!valid ? (
        <InvalidBadge raw={value} />
      ) : display ? (
        <span className="truncate">{display}</span>
      ) : (
        <span className="text-subtle">—</span>
      )}
    </button>
  );
}
