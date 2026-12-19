import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';

import type { PropertyDefinition, PropertyType } from '../../api/types';
import { CloseIcon, PlusIcon } from '../../components/icons';

const PROPERTY_TYPES: PropertyType[] = [
  'text',
  'number',
  'checkbox',
  'date',
  'select',
  'multi_select',
  'url',
  'relation',
  'list',
];

interface PropertiesEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  properties: Record<string, PropertyDefinition>;
  onSave: (next: Record<string, PropertyDefinition>) => void;
  saving?: boolean;
}

export function PropertiesEditorDialog({
  open,
  onOpenChange,
  properties,
  onSave,
  saving = false,
}: PropertiesEditorDialogProps) {
  const [draft, setDraft] = useState<Array<{ key: string; def: PropertyDefinition }>>(() =>
    Object.entries(properties).map(([key, def]) => ({
      key,
      def: { ...def, options: [...(def.options ?? [])] },
    })),
  );
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<PropertyType>('text');

  const handleAdd = () => {
    const name = newName.trim();
    if (!name || draft.some((item) => item.key === name)) return;
    setDraft([...draft, { key: name, def: { type: newType, options: [] } }]);
    setNewName('');
  };

  const handleSave = () => {
    const next: Record<string, PropertyDefinition> = {};
    for (const item of draft) {
      if (!item.key.trim()) continue;
      next[item.key.trim()] = item.def;
    }
    onSave(next);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,580px)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-panel p-5 shadow-xl">
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="text-base font-semibold text-fg">
              Propriedades da database
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Fechar"
                className="rounded p-1 text-muted hover:bg-hover hover:text-fg"
              >
                <CloseIcon />
              </button>
            </Dialog.Close>
          </div>

          <div className="max-h-[55vh] space-y-2.5 overflow-y-auto pr-1">
            {draft.map((item, idx) => (
              <div
                key={`${item.key}-${idx}`}
                className="space-y-2 rounded-lg border border-border bg-surface p-2.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-[120px] flex-1 font-mono text-xs font-medium text-fg">
                    {item.key}
                  </span>
                  <select
                    aria-label={`Tipo de ${item.key}`}
                    value={item.def.type}
                    onChange={(event) => {
                      const nextType = event.target.value as PropertyType;
                      setDraft(
                        draft.map((entry, i) =>
                          i === idx ? { ...entry, def: { ...entry.def, type: nextType } } : entry,
                        ),
                      );
                    }}
                    className="rounded border border-border bg-panel px-2 py-1 text-xs text-fg"
                  >
                    {PROPERTY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setDraft(draft.filter((_, i) => i !== idx))}
                    className="rounded px-2 py-1 text-xs text-danger hover:bg-danger-soft"
                  >
                    Remover
                  </button>
                </div>

                {item.def.type === 'select' || item.def.type === 'multi_select' ? (
                  <div>
                    <label className="mb-1 block text-[11px] text-subtle">
                      Opções (separadas por vírgula)
                    </label>
                    <input
                      type="text"
                      aria-label={`Opções de ${item.key}`}
                      value={(item.def.options ?? []).join(', ')}
                      onChange={(event) => {
                        const opts = event.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        setDraft(
                          draft.map((entry, i) =>
                            i === idx ? { ...entry, def: { ...entry.def, options: opts } } : entry,
                          ),
                        );
                      }}
                      className="w-full rounded border border-border bg-panel px-2 py-1 text-xs text-fg"
                    />
                  </div>
                ) : null}
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <input
              type="text"
              placeholder="Nova propriedade"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              className="min-w-[160px] flex-1 rounded border border-border bg-surface px-2.5 py-1.5 text-xs text-fg"
            />
            <select
              aria-label="Tipo da nova propriedade"
              value={newType}
              onChange={(event) => setNewType(event.target.value as PropertyType)}
              className="rounded border border-border bg-surface px-2 py-1.5 text-xs text-fg"
            >
              {PROPERTY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAdd}
              className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-hover"
            >
              <PlusIcon className="text-[13px]" />
              Adicionar
            </button>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <Dialog.Close asChild>
              <button
                type="button"
                className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted hover:bg-hover"
              >
                Cancelar
              </button>
            </Dialog.Close>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
            >
              {saving ? 'Salvando…' : 'Salvar propriedades'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
