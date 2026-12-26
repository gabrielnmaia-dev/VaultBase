import { useCallback, useEffect, useRef, useState } from 'react';

import { updateNote } from '../../api/client';
import { NoteMarkdown } from './NoteMarkdown';

/**
 * Editor de notas no estilo bloco de notas (notion/obsidian).
 *
 * Modo de edição com textarea à esquerda e preview Markdown à direita.
 * O salvamento é feito com Ctrl/Cmd+S ou botão "Salvar", enviando PUT
 * /notes/{path} com If-Match (concorrência otimista).
 */
interface NoteEditorProps {
  path: string;
  title: string;
  body: string;
  version: string;
  tags: string[];
  onSave: () => void;
  onCancel: () => void;
}

export function NoteEditor({
  path,
  title,
  body,
  version,
  tags,
  onSave,
  onCancel,
}: NoteEditorProps) {
  const [localTitle, setLocalTitle] = useState(title);
  const [localBody, setLocalBody] = useState(body);
  const [localTags, setLocalTags] = useState(tags);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Fecha o editor com Escape.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  // Salva com Ctrl/Cmd + S.
  const handleSave = useCallback(async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await updateNote(path, { title: localTitle, body: localBody, tags: localTags }, version);
      onSave();
    } catch (error: unknown) {
      if (error instanceof Error) {
        setSaveError(error.message);
      } else {
        setSaveError('Erro ao salvar a nota.');
      }
      setSaving(false);
    }
  }, [path, localTitle, localBody, localTags, version, onSave]);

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
      <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border bg-bg/50">
        <div className="flex flex-1 gap-3">
          <input
            type="text"
            value={localTitle}
            onChange={(event) => setLocalTitle(event.target.value)}
            placeholder="Título da nota"
            className="flex-1 bg-transparent border-none text-[28px] font-semibold leading-tight tracking-tight text-fg placeholder-subtle focus:ring-0"
          />
          <NotePropertiesChip tags={localTags} onChange={setLocalTags} />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-lg border border-border text-sm font-medium text-subtle hover:bg-hover"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-1.5 rounded-lg bg-fg text-fg-inverse text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? 'Salvando…' : 'Salvar (Ctrl+S)'}
          </button>
        </div>
      </header>

      <div className="flex flex-col lg:flex-row h-[calc(100vh-14rem)]">
        {/* Editor de texto */}
        <div className="flex-1 border-r border-border bg-white/5 dark:bg-white/5">
          <textarea
            ref={textareaRef}
            value={localBody}
            onChange={(event) => setLocalBody(event.target.value)}
            placeholder="Escreva sua nota aqui…"
            className="w-full h-full p-6 bg-transparent border-none text-fg placeholder-subtle focus:ring-0 resize-none"
            spellCheck={false}
            onKeyDown={handleKeyDown}
          />
          {saveError && (
            <div className="p-4 border border-danger/30 bg-danger-soft text-danger text-sm">
              {saveError}
              <button
                type="button"
                onClick={() => setSaveError(null)}
                className="ml-2 underline text-xs font-medium"
              >
                Dispensar
              </button>
            </div>
          )}
        </div>

        {/* Preview do Markdown */}
        <div className="hidden lg:flex flex-1 overflow-y-auto p-6 bg-white/25 dark:bg-white/10">
          <NoteMarkdown body={localBody} notes={[]} />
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
    <div className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <span
          key={tag}
          className="rounded-full border border-tag-bg bg-tag-bg/70 px-2 py-0.5 text-[11px] font-medium text-tag-fg"
        >
          {tag}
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
        className="px-2 py-0.5 rounded border border-border text-xs text-subtle placeholder-subtle focus:ring-0 w-24"
      />
    </div>
  );
}
