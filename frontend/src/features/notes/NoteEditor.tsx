import { useCallback, useState } from 'react';

import { ApiError, updateNote } from '../../api/client';
import type { NoteDetail, NoteUpdate } from '../../api/types';
import { NoteMarkdown } from './NoteMarkdown';

/**
 * Editor de notas no estilo bloco de notas (notion/obsidian).
 *
 * A nota abre já editável: textarea à esquerda e prévia Markdown à direita
 * (em telas largas). O salvamento é explícito (botão ou Ctrl/Cmd+S) e envia
 * PUT /notes/{path} com If-Match (concorrência otimista).
 */
interface NoteEditorProps {
  path: string;
  title: string;
  body: string;
  version: string;
  tags: string[];
  notes: { path: string }[];
  onSaved: (note: NoteDetail) => void;
  onReload: () => void;
}

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index]);
}

export function NoteEditor({
  path,
  title,
  body,
  version,
  tags,
  notes,
  onSaved,
  onReload,
}: NoteEditorProps) {
  const [localTitle, setLocalTitle] = useState(title);
  const [localBody, setLocalBody] = useState(body);
  const [localTags, setLocalTags] = useState(tags);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  const dirty =
    localTitle !== title || localBody !== body || !sameTags(localTags, tags);

  const handleSave = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    setConflict(false);
    const payload: NoteUpdate = {
      title: localTitle,
      body: localBody,
      tags: localTags,
    };
    try {
      const updated = await updateNote(path, payload, version);
      onSaved(updated);
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 412) {
        setConflict(true);
        setSaveError(
          'A nota foi alterada em outro lugar (conflito de versão). Recarregue antes de salvar.',
        );
      } else if (error instanceof Error) {
        setSaveError(error.message);
      } else {
        setSaveError('Erro ao salvar a nota.');
      }
    } finally {
      setSaving(false);
    }
  }, [saving, localTitle, localBody, localTags, path, version, onSaved]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSave();
      }
    },
    [handleSave],
  );

  return (
    <div className="note-editor">
      <header className="note-editor-header">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
          <input
            type="text"
            value={localTitle}
            onChange={(event) => setLocalTitle(event.target.value)}
            placeholder="Título da nota"
            aria-label="Título da nota"
            className="note-title-input"
          />
          <NotePropertiesChip tags={localTags} onChange={setLocalTags} />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-subtle" aria-live="polite">
            {saving ? 'Salvando…' : dirty ? 'Alterações não salvas' : 'Salvo'}
          </span>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !dirty}
            className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-fg transition-colors hover:border-border-strong hover:bg-hover disabled:opacity-45"
            title="Salvar (Ctrl/Cmd+S)"
          >
            Salvar
          </button>
        </div>
      </header>

      {saveError ? (
        <div role="alert" className="note-editor-error">
          <span>{saveError}</span>
          {conflict ? (
            <button
              type="button"
              onClick={onReload}
              className="ml-2 shrink-0 underline hover:text-fg"
            >
              Recarregar nota
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setSaveError(null);
              setConflict(false);
            }}
            className="ml-2 shrink-0 underline hover:text-fg"
          >
            Dispensar
          </button>
        </div>
      ) : null}

      <div className="note-editor-body">
        <div className="note-editor-pane note-editor-input">
          <textarea
            value={localBody}
            onChange={(event) => setLocalBody(event.target.value)}
            placeholder="Escreva sua nota aqui…"
            aria-label="Corpo da nota"
            className="note-textarea"
            spellCheck={false}
            onKeyDown={handleKeyDown}
          />
        </div>

        <div className="note-editor-pane note-editor-preview">
          <NoteMarkdown body={localBody} notes={notes} />
        </div>
      </div>
    </div>
  );
}

interface NotePropertiesChipProps {
  tags: string[];
  onChange: (tags: string[]) => void;
}

function NotePropertiesChip({ tags, onChange }: NotePropertiesChipProps) {
  const [inputValue, setInputValue] = useState('');

  function handleAdd() {
    const tag = inputValue.trim();
    if (!tag || tags.includes(tag)) {
      setInputValue('');
      return;
    }
    onChange([...tags, tag]);
    setInputValue('');
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((tag) => (
        <span
          key={tag}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-tag-bg px-2 py-0.5 text-[11px] font-medium text-tag-fg"
        >
          {tag}
          <button
            type="button"
            aria-label={`Remover tag ${tag}`}
            onClick={() => onChange(tags.filter((item) => item !== tag))}
            className="text-subtle hover:text-fg"
          >
            ×
          </button>
        </span>
      ))}
      <input
        type="text"
        value={inputValue}
        onChange={(event) => setInputValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            handleAdd();
          }
        }}
        placeholder="+ tag"
        aria-label="Adicionar tag"
        className="w-20 rounded border border-border bg-transparent px-1.5 py-0.5 text-[11px] text-fg placeholder-subtle outline-none focus-visible:border-border-strong"
      />
    </div>
  );
}
