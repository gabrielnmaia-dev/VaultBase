import { useCallback, useEffect, useState } from 'react';

import { ApiError, getNote, updateNote } from '../../api/client';
import type { NoteDetail, NoteUpdate } from '../../api/types';
import { useSettings } from '../../app/useSettings';
import { setSaveStatus } from '../../lib/save-status';
import { NoteMarkdown } from './NoteMarkdown';

/**
 * Editor de notas no estilo bloco de notas (obsidian).
 *
 * A nota abre já editável: textarea à esquerda e prévia Markdown à direita
 * (em telas largas). O salvamento é automático (debounce de 900 ms, Ctrl/Cmd+S
 * força na hora) e envia PUT /notes/{path} com If-Match (concorrência
 * otimista). Em conflito (412), o texto local é preservado: o usuário pode
 * recarregar do disco ou reaplicar o próprio texto sobre a versão mais recente.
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
  const { settings } = useSettings();
  const [localTitle, setLocalTitle] = useState(title);
  const [localBody, setLocalBody] = useState(body);
  const [localTags, setLocalTags] = useState(tags);
  const [baseVersion, setBaseVersion] = useState(version);
  const [saved, setSaved] = useState({ title, body, tags, version });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  const dirty =
    localTitle !== saved.title ||
    localBody !== saved.body ||
    !sameTags(localTags, saved.tags);

  useEffect(() => {
    setSaveStatus(path, saving ? 'saving' : conflict ? 'conflict' : saveError ? 'error' : dirty ? 'dirty' : 'saved');
  }, [path, saving, conflict, saveError, dirty]);

  useEffect(() => () => setSaveStatus(path, 'idle'), [path]);

  const save = useCallback(
    async (overrideVersion?: string) => {
      if (saving) return;
      const isDirty =
        localTitle !== saved.title ||
        localBody !== saved.body ||
        !sameTags(localTags, saved.tags);
      if (!isDirty && overrideVersion === undefined) return;
      setSaving(true);
      setSaveError(null);
      setConflict(false);
      const payload: NoteUpdate = {
        title: localTitle,
        body: localBody,
        tags: localTags,
      };
      try {
        const updated = await updateNote(path, payload, overrideVersion ?? baseVersion);
        setBaseVersion(updated.version);
        setSaved({
          title: localTitle,
          body: localBody,
          tags: localTags,
          version: updated.version,
        });
        onSaved(updated);
      } catch (error: unknown) {
        if (error instanceof ApiError && error.status === 412) {
          setConflict(true);
          setSaveError(
            'A nota foi alterada em outro lugar (conflito de versão). Seu texto continua aqui.',
          );
        } else if (error instanceof Error) {
          setSaveError(error.message);
        } else {
          setSaveError('Erro ao salvar a nota.');
        }
      } finally {
        setSaving(false);
      }
    },
    [path, saved, saving, onSaved, localTitle, localBody, localTags, baseVersion],
  );

  // Autosave: agenda quando há alterações e não há conflito pendente.
  useEffect(() => {
    if (!dirty || saving || conflict) return;
    const timer = window.setTimeout(() => void save(), settings.autosaveDelayMs);
    return () => window.clearTimeout(timer);
  }, [localTitle, localBody, localTags, dirty, saving, conflict, save, settings.autosaveDelayMs]);

  const keepLocalOverDisk = useCallback(async () => {
    setSaveError(null);
    try {
      const disk = await getNote(path);
      setBaseVersion(disk.version);
      setConflict(false);
      // Força o envio com a versão lida do disco, preservando o texto local.
      await updateNote(
        path,
        { title: localTitle, body: localBody, tags: localTags },
        disk.version,
      ).then((updated) => {
        setBaseVersion(updated.version);
        setSaved({
          title: localTitle,
          body: localBody,
          tags: localTags,
          version: updated.version,
        });
        onSaved(updated);
      });
    } catch (error: unknown) {
      setSaveError(
        error instanceof Error
          ? error.message
          : 'Não foi possível ler a versão do disco.',
      );
    }
  }, [path, localTitle, localBody, localTags, onSaved]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      }
    },
    [save],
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
          <span className="text-[11px] text-subtle" aria-live="polite" data-save-status>
            {saving
              ? 'Salvando…'
              : conflict
                ? 'Conflito'
                : saveError
                  ? 'Não salvo'
                  : dirty
                    ? 'Alterações pendentes'
                    : 'Salvo'}
          </span>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !dirty || conflict}
            className="btn"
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
            <>
              <button
                type="button"
                onClick={() => void keepLocalOverDisk()}
                className="ml-2 shrink-0 underline hover:text-fg"
              >
                Manter meu texto
              </button>
              <button
                type="button"
                onClick={onReload}
                className="ml-2 shrink-0 underline hover:text-fg"
              >
                Recarregar do disco
              </button>
            </>
          ) : (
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
          )}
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
            spellCheck={settings.spellcheck}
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
