import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { moveNote } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { noteQueryOptions } from '../../api/queryKeys';
import type { NoteMoveResponse } from '../../api/types';
import { useSettings } from '../../app/useSettings';
import { useTabs } from '../../tabs/useTabs';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface RenameNoteDialogProps {
  path: string;
  onClose: () => void;
}

/**
 * Renomear/mover nota em duas etapas: primeiro um dry-run mostra quais notas
 * terão wikilinks atualizados; só depois de confirmar o arquivo é movido.
 */
export function RenameNoteDialog({ path, onClose }: RenameNoteDialogProps) {
  const queryClient = useQueryClient();
  const { renamePath } = useTabs();
  const { settings } = useSettings();
  const noteQuery = useQuery(noteQueryOptions(path));
  const [newPath, setNewPath] = useState(path);
  const [newTitle, setNewTitle] = useState<string | null>(null);
  const titleValue = newTitle ?? noteQuery.data?.title ?? '';
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<NoteMoveResponse | null>(null);

  const move = useMutation({
    mutationFn: (dryRun: boolean) => {
      const version = noteQuery.data?.version;
      if (!version) throw new Error('Nota ainda não carregada.');
      const normalized = newPath.trim().replace(/^\/+/, '');
      const target = normalized.toLowerCase().endsWith('.md')
        ? normalized
        : `${normalized}.md`;
      return moveNote(
        path,
        {
          new_path: target,
          dry_run: dryRun,
          update_links: settings.updateLinksOnRename,
          new_title:
            titleValue.trim() && titleValue.trim() !== noteQuery.data?.title
              ? titleValue.trim()
              : null,
        },
        version,
      );
    },
    onSuccess: async (result) => {
      if (result.dry_run) {
        setPreview(result);
        setError(null);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ['notes'] });
      await queryClient.invalidateQueries({ queryKey: ['tags'] });
      await queryClient.invalidateQueries({ queryKey: ['graph'] });
      await queryClient.invalidateQueries({ queryKey: ['search'] });
      if (result.note) {
        queryClient.setQueryData(noteQueryOptions(result.note.path).queryKey, result.note);
      }
      renamePath(path, result.to_path);
      onClose();
    },
    onError: (cause) => {
      setPreview(null);
      setError(
        getApiErrorMessage(
          cause,
          cause instanceof Error && cause.message
            ? cause.message
            : 'Não foi possível mover a nota.',
        ),
      );
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const normalized = newPath.trim().replace(/^\/+/, '');
    const target = normalized.toLowerCase().endsWith('.md')
      ? normalized
      : `${normalized}.md`;
    if (!normalized) {
      setError('Informe o novo caminho.');
      return;
    }
    if (target === path) {
      setError('Informe um caminho diferente do atual.');
      return;
    }
    setError(null);
    move.mutate(true);
  };

  const applyMove = () => {
    move.mutate(false);
  };

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Mover ou renomear nota"
      description="Os wikilinks que apontam para esta nota serão atualizados após a confirmação."
    >
      <form onSubmit={onSubmit} className="space-y-3">
        <div>
          <label
            htmlFor="rename-note-path"
            className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle"
          >
            Novo caminho
          </label>
          <input
            id="rename-note-path"
            type="text"
            autoFocus
            value={newPath}
            onChange={(event) => {
              setNewPath(event.target.value);
              setPreview(null);
            }}
            aria-label="Novo caminho"
            className="h-9 w-full rounded-md border border-border bg-surface px-2.5 font-mono text-xs text-fg outline-none focus-visible:border-accent"
          />
        </div>
        <div>
          <label
            htmlFor="rename-note-title"
            className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-subtle"
          >
            Título
          </label>
          <input
            id="rename-note-title"
            type="text"
            value={titleValue}
            onChange={(event) => {
              setNewTitle(event.target.value);
              setPreview(null);
            }}
            aria-label="Título"
            className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-[13px] text-fg outline-none focus-visible:border-accent"
          />
        </div>

        {preview ? (
          <div
            role="status"
            className="rounded-md border border-border bg-surface p-2.5 text-xs text-muted"
          >
            <p className="font-medium text-fg">
              Pré-visualização: {preview.from_path} → {preview.to_path}
            </p>
            {preview.updated_links.length === 0 ? (
              <p className="mt-1">Nenhum wikilink precisa ser atualizado.</p>
            ) : (
              <>
                <p className="mt-1">
                  {preview.updated_links.reduce((sum, item) => sum + item.replacements, 0)}{' '}
                  wikilink(s) em {preview.updated_links.length} nota(s) serão atualizados:
                </p>
                <ul className="mt-1.5 space-y-0.5">
                  {preview.updated_links.map((item) => (
                    <li key={item.path} className="truncate font-mono text-[11px]">
                      {item.path} ({item.replacements})
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          {preview ? (
            <Button
              type="button"
              variant="primary"
              disabled={move.isPending}
              onClick={applyMove}
            >
              {move.isPending ? 'Movendo…' : 'Confirmar e mover'}
            </Button>
          ) : (
            <Button
              type="submit"
              variant="primary"
              disabled={move.isPending || !noteQuery.data}
            >
              {move.isPending ? 'Calculando…' : 'Pré-visualizar alterações'}
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
