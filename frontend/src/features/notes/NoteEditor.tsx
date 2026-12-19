import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import type { NoteDetail } from '../../api/types';
import { CheckIcon, PlusIcon, TrashIcon } from '../../components/icons';

export interface NoteSavePayload {
  title: string;
  body: string;
  tags: string[];
  set: Record<string, unknown>;
  unset: string[];
}

export interface NoteSaveError {
  message: string;
  conflict: boolean;
}

interface NoteEditorProps {
  note: NoteDetail;
  onSave: (payload: NoteSavePayload) => void;
  onCancel: () => void;
  onReloadFromDisk?: () => void;
  isSaving: boolean;
  error: NoteSaveError | null;
}

interface PropertyRow {
  id: string;
  key: string;
  value: string;
}

type SnippetKind = 'heading' | 'bullet' | 'task' | 'wikilink' | 'bold';

function parseTags(value: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of value.split(',')) {
    const tag = raw.trim();
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      result.push(tag);
    }
  }
  return result;
}

function parsePropInput(raw: string): unknown {
  const trimmed = raw.trim();
  const looksLikeStructured =
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}'));
  if (looksLikeStructured) {
    try {
      return JSON.parse(trimmed);
    } catch {
      // JSON inválido fica como texto; o backend aceita string sem quebrar.
      return trimmed;
    }
  }
  return trimmed;
}

function buildSnippet(
  kind: SnippetKind,
  selected: string,
): { text: string; selectFrom: number; selectTo: number } {
  const value = selected || '';
  switch (kind) {
    case 'heading': {
      const label = value || 'Título';
      return { text: `## ${label}`, selectFrom: 3, selectTo: 3 + label.length };
    }
    case 'bullet': {
      const text = value
        ? value
            .split('\n')
            .map((line) => `- ${line}`)
            .join('\n')
        : '- item';
      const from = value ? text.length : 2;
      return { text, selectFrom: from, selectTo: value ? from : text.length };
    }
    case 'task': {
      const label = value || 'tarefa';
      const text = value
        ? value
            .split('\n')
            .map((line) => `- [ ] ${line}`)
            .join('\n')
        : `- [ ] ${label}`;
      const from = value ? text.length : 6;
      return {
        text,
        selectFrom: from,
        selectTo: value ? from : 6 + label.length,
      };
    }
    case 'wikilink': {
      const label = value || 'Nota';
      return { text: `[[${label}]]`, selectFrom: 2, selectTo: 2 + label.length };
    }
    case 'bold': {
      const label = value || 'texto';
      return { text: `**${label}**`, selectFrom: 2, selectTo: 2 + label.length };
    }
  }
}

export function NoteEditor({
  note,
  onSave,
  onCancel,
  onReloadFromDisk,
  isSaving,
  error,
}: NoteEditorProps) {
  const [initial] = useState(() => ({
    title: note.title,
    body: note.body,
    tagsText: note.tags.join(', '),
    rows: Object.entries(note.props).map(([key, value], index) => ({
      id: `prop-${index}`,
      key,
      value,
    })),
  }));
  const nextRowId = useRef(initial.rows.length);

  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.body);
  const [tagsText, setTagsText] = useState(initial.tagsText);
  const [rows, setRows] = useState<PropertyRow[]>(initial.rows);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<{
    from: number;
    to: number;
  } | null>(null);

  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!pendingSelection || !bodyRef.current) return;
    const textarea = bodyRef.current;
    textarea.focus();
    textarea.setSelectionRange(pendingSelection.from, pendingSelection.to);
    setPendingSelection(null);
  }, [pendingSelection]);

  const rowsDirty =
    JSON.stringify(rows.map(({ key, value }) => ({ key, value }))) !==
    JSON.stringify(initial.rows.map(({ key, value }) => ({ key, value })));
  const dirty =
    title !== initial.title ||
    body !== initial.body ||
    tagsText !== initial.tagsText ||
    rowsDirty;

  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;

  const clearValidation = () => {
    if (validationError) setValidationError(null);
  };

  const handleSave = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setValidationError('Informe um título antes de salvar.');
      titleRef.current?.focus();
      return;
    }

    const nextProps = new Map<string, string>();
    for (const row of rows) {
      const key = row.key.trim();
      const value = row.value.trim();
      if (!key && !value) continue;
      if (!key) {
        setValidationError('Toda propriedade preenchida precisa de um nome.');
        return;
      }
      if (nextProps.has(key)) {
        setValidationError(`A propriedade “${key}” aparece mais de uma vez.`);
        return;
      }
      if (value) {
        nextProps.set(key, value);
      }
    }

    const set: Record<string, unknown> = {};
    const unset: string[] = [];
    for (const key of Object.keys(note.props)) {
      if (!nextProps.has(key)) unset.push(key);
    }
    for (const [key, value] of nextProps.entries()) {
      if (!(key in note.props) || note.props[key] !== value) {
        set[key] = parsePropInput(value);
      }
    }

    setValidationError(null);
    setConfirmDiscard(false);
    onSave({
      title: cleanTitle,
      body,
      tags: parseTags(tagsText),
      set,
      unset,
    });
  };

  const requestCancel = () => {
    if (!dirty) {
      onCancel();
      return;
    }
    setConfirmDiscard(true);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (!isSaving) handleSave();
    }
  };

  const insertSnippet = (kind: SnippetKind) => {
    const textarea = bodyRef.current;
    const start = textarea?.selectionStart ?? body.length;
    const end = textarea?.selectionEnd ?? body.length;
    const selected = body.slice(start, end);
    const snippet = buildSnippet(kind, selected);
    const next = body.slice(0, start) + snippet.text + body.slice(end);
    setBody(next);
    clearValidation();
    setPendingSelection({
      from: start + snippet.selectFrom,
      to: start + snippet.selectTo,
    });
  };

  const addPropertyRow = () => {
    setRows((prev) => [
      ...prev,
      { id: `prop-${nextRowId.current++}`, key: '', value: '' },
    ]);
    clearValidation();
  };

  const updateRow = (id: string, field: 'key' | 'value', value: string) => {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
    clearValidation();
  };

  const removeRow = (id: string) => {
    setRows((prev) => prev.filter((row) => row.id !== id));
    clearValidation();
  };

  const tagPreview = parseTags(tagsText);
  const shownError = validationError ?? error?.message ?? null;

  return (
    <div className="note-editor" onKeyDown={handleKeyDown}>
      <div className="editor-actionbar">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-fg">Editando nota</p>
          <p
            role="status"
            aria-live="polite"
            className={`text-[11px] ${dirty ? 'text-warning' : 'text-subtle'}`}
          >
            {isSaving
              ? 'Salvando…'
              : dirty
                ? 'Alterações não salvas'
                : 'Sem alterações pendentes'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={requestCancel}
            disabled={isSaving}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:bg-hover disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-strong disabled:opacity-60"
          >
            <CheckIcon />
            {isSaving ? 'Salvando…' : 'Salvar alterações'}
          </button>
        </div>
      </div>

      {shownError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2.5 text-xs text-danger"
        >
          <span>{shownError}</span>
          {error?.conflict && onReloadFromDisk ? (
            <button
              type="button"
              onClick={onReloadFromDisk}
              className="rounded-md border border-danger/40 px-2 py-1 font-medium hover:bg-danger/10"
            >
              Recarregar do disco
            </button>
          ) : null}
        </div>
      ) : null}

      {confirmDiscard ? (
        <div
          role="group"
          aria-label="Confirmar descarte"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning-soft px-3 py-2.5 text-xs text-warning"
        >
          <span>Descartar as alterações não salvas?</span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setConfirmDiscard(false)}
              className="rounded-md border border-border bg-surface px-2 py-1 font-medium text-fg hover:bg-hover"
            >
              Continuar editando
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="rounded-md border border-warning/40 bg-surface px-2 py-1 font-medium text-warning hover:bg-warning/10"
            >
              Descartar
            </button>
          </div>
        </div>
      ) : null}

      <section className="note-block" aria-labelledby="editor-organization-heading">
        <div className="note-block-header">
          <div>
            <h2 id="editor-organization-heading" className="note-block-title">
              Título e organização
            </h2>
            <p className="note-block-subtitle">
              O título e as tags ficam no topo do arquivo Markdown.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="note-edit-title"
              className="mb-1 block text-xs font-medium text-fg"
            >
              Título
            </label>
            <input
              ref={titleRef}
              id="note-edit-title"
              type="text"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                clearValidation();
              }}
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-base font-semibold text-fg outline-none focus-visible:border-accent"
            />
          </div>

          <div>
            <label
              htmlFor="note-edit-tags"
              className="mb-1 block text-xs font-medium text-fg"
            >
              Tags{' '}
              <span className="font-normal text-subtle">(separadas por vírgula)</span>
            </label>
            <input
              id="note-edit-tags"
              type="text"
              value={tagsText}
              onChange={(event) => {
                setTagsText(event.target.value);
                clearValidation();
              }}
              placeholder="Ex.: dev, ideias"
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-fg outline-none placeholder:text-subtle focus-visible:border-accent"
            />
            {tagPreview.length > 0 ? (
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Prévia das tags">
                {tagPreview.map((tag) => (
                  <li
                    key={tag}
                    className="rounded-full border border-tag-bg bg-tag-bg/70 px-2.5 py-0.5 text-[11px] font-medium text-tag-fg"
                  >
                    {tag}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <p className="text-[11px] text-subtle">
            Arquivo: <span className="break-all font-mono text-muted">{note.path}</span>
          </p>
        </div>
      </section>

      <section className="note-block" aria-labelledby="editor-content-heading">
        <div className="note-block-header flex-wrap">
          <div>
            <h2 id="editor-content-heading" className="note-block-title">
              Conteúdo
            </h2>
            <p className="note-block-subtitle">
              Markdown com suporte a listas de tarefas e wikilinks [[Nota]].
            </p>
          </div>
          <div
            role="toolbar"
            aria-label="Inserir Markdown"
            className="flex flex-wrap gap-1.5"
          >
            {(
              [
                ['heading', 'Título'],
                ['bullet', 'Lista'],
                ['task', 'Tarefa'],
                ['wikilink', 'Wikilink'],
                ['bold', 'Negrito'],
              ] as const
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                onClick={() => insertSnippet(kind)}
                className="rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-medium text-muted transition-colors hover:border-border-strong hover:text-fg"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <label htmlFor="note-edit-body" className="sr-only">
          Conteúdo da nota (Markdown)
        </label>
        <textarea
          ref={bodyRef}
          id="note-edit-body"
          autoFocus
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            clearValidation();
          }}
          rows={16}
          placeholder="Comece a escrever sua nota em Markdown…"
          className="min-h-[320px] w-full resize-y rounded-xl border border-border bg-bg px-3.5 py-3 text-sm leading-relaxed text-fg outline-none placeholder:text-subtle focus-visible:border-accent"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle">
          <span>
            {wordCount} {wordCount === 1 ? 'palavra' : 'palavras'}
          </span>
          <span>Ctrl/Cmd+S salva · Cancelar pede confirmação se houver mudanças</span>
        </div>
      </section>

      <section className="note-block" aria-labelledby="editor-props-heading">
        <div className="note-block-header flex-wrap">
          <div>
            <h2 id="editor-props-heading" className="note-block-title">
              Propriedades
            </h2>
            <p className="note-block-subtitle">
              Campos extras do frontmatter. Remover uma linha exclui a propriedade; listas
              podem ser escritas como JSON, por exemplo [&quot;a&quot;, &quot;b&quot;].
            </p>
          </div>
          <button
            type="button"
            onClick={addPropertyRow}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg hover:border-border-strong hover:bg-hover"
          >
            <PlusIcon />
            Adicionar propriedade
          </button>
        </div>

        {rows.length === 0 ? (
          <p className="text-xs text-muted">
            Esta nota ainda não tem propriedades personalizadas.
          </p>
        ) : (
          <div className="space-y-2">
            {rows.map((row) => (
              <div
                key={row.id}
                className="grid gap-2 sm:grid-cols-[minmax(110px,180px)_minmax(0,1fr)_auto]"
              >
                <label className="sr-only" htmlFor={`prop-key-${row.id}`}>
                  Nome da propriedade
                </label>
                <input
                  id={`prop-key-${row.id}`}
                  type="text"
                  value={row.key}
                  onChange={(event) => updateRow(row.id, 'key', event.target.value)}
                  placeholder="nome"
                  className="rounded-lg border border-border bg-bg px-2.5 py-1.5 font-mono text-xs text-fg outline-none placeholder:text-subtle focus-visible:border-accent"
                />
                <label className="sr-only" htmlFor={`prop-value-${row.id}`}>
                  Valor da propriedade {row.key || 'sem nome'}
                </label>
                <input
                  id={`prop-value-${row.id}`}
                  type="text"
                  value={row.value}
                  onChange={(event) => updateRow(row.id, 'value', event.target.value)}
                  placeholder="valor"
                  className="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-fg outline-none placeholder:text-subtle focus-visible:border-accent"
                />
                <button
                  type="button"
                  onClick={() => removeRow(row.id)}
                  aria-label={`Remover propriedade ${row.key || 'sem nome'}`}
                  title="Remover propriedade"
                  className="inline-flex h-8 w-8 items-center justify-center justify-self-start rounded-lg text-muted hover:bg-danger-soft hover:text-danger sm:justify-self-auto"
                >
                  <TrashIcon />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
