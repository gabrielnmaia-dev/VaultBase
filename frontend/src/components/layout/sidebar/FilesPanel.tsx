import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Folder,
  FolderOpen,
  MoreHorizontal,
  Plus,
  Star,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Dispatch, KeyboardEvent, MouseEvent, ReactNode, SetStateAction } from 'react';

import { listFolders } from '../../../api/client';
import { getApiErrorMessage } from '../../../api/errors';
import { notesQueryOptions } from '../../../api/queryKeys';
import { useVaultState } from '../../../app/useVaultState';
import { copyText, wikilinkForPath } from '../../../lib/clipboard';
import {
  buildFileTree,
  collectFolderPaths,
  type SortOrder,
  type TreeFolder,
  type TreeNode,
} from '../../../lib/file-tree';
import { useTabs } from '../../../tabs/useTabs';
import { IconButton } from '../../ui/IconButton';
import { Menu } from '../../ui/Menu';
import { useToast } from '../../ui/useToast';
import { RenameNoteDialog } from '../RenameNoteDialog';
import { TrashNoteDialog } from '../TrashNoteDialog';

export type FilesSortOrder = SortOrder;

const PENDING_BACKEND_HINT =
  'Ainda não disponível: depende de um endpoint de mover/renomear no backend.';

interface NoteRowProps {
  path: string;
  title: string;
  active: boolean;
  depth?: number;
  leadingIcon?: ReactNode;
  onNavigate: () => void;
  onRename: (path: string) => void;
  onTrash: (path: string, title: string) => void;
}

function NoteRow({
  path,
  title,
  active,
  depth = 0,
  leadingIcon,
  onNavigate,
  onRename,
  onTrash,
}: NoteRowProps) {
  const { openTarget } = useTabs();
  const { isFavorite, toggleFavorite } = useVaultState();
  const { notify } = useToast();
  const favorite = isFavorite(path);

  const open = (newTab: boolean) => {
    openTarget({ kind: 'note', path }, newTab ? { newTab: true } : undefined);
    onNavigate();
  };

  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.metaKey || event.ctrlKey) {
      event.preventDefault();
      open(true);
      return;
    }
    open(false);
  };

  const onAuxClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.button === 1) {
      event.preventDefault();
      open(true);
    }
  };

  return (
    <div className="tree-row" data-active={active}>
      <button
        type="button"
        data-tree-row
        data-note-path={path}
        data-tree-title={title}
        aria-current={active ? 'page' : undefined}
        title={`${title} — ${path}`}
        onClick={onClick}
        onAuxClick={onAuxClick}
        style={{ paddingLeft: depth * 12 }}
        className="tree-row-main"
      >
        <span className="tree-chevron" aria-hidden="true" />
        <span className="tree-icon" aria-hidden="true">
          {leadingIcon ?? <FileText size={15} strokeWidth={1.75} />}
        </span>
        <span className="tree-label">{title}</span>
      </button>
      <div className="sidebar-row-actions">
        <IconButton
          label={`Ações de ${title}`}
          icon={<MoreHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />}
          size={24}
          onClick={(event) => event.stopPropagation()}
        />
        <Menu
          label={`Ações de ${title}`}
          align="end"
          trigger={<MoreHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />}
          triggerClassName="icon-button"
          items={[
            {
              id: 'open-new-tab',
              label: 'Abrir em nova aba',
              onSelect: () => open(true),
            },
            {
              id: 'favorite',
              label: favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos',
              icon: <Star size={14} strokeWidth={1.75} />,
              onSelect: () => toggleFavorite(path),
            },
            {
              id: 'rename',
              label: 'Mover ou renomear…',
              onSelect: () => onRename(path),
              separatorBefore: true,
            },
            {
              id: 'copy-wikilink',
              label: 'Copiar wikilink',
              onSelect: () => {
                void copyText(wikilinkForPath(path)).then((ok) => {
                  notify(
                    ok ? 'Wikilink copiado.' : 'Não foi possível copiar o wikilink.',
                    ok ? 'success' : 'error',
                  );
                });
              },
            },
            {
              id: 'trash',
              label: 'Mover para a lixeira',
              separatorBefore: true,
              danger: true,
              onSelect: () => onTrash(path, title),
            },
          ]}
        />
      </div>
    </div>
  );
}

interface TreeBranchProps {
  nodes: TreeNode[];
  depth: number;
  activePath: string | null;
  collapsedFolders: Set<string>;
  toggleFolder: (path: string) => void;
  onCreateNote: (folder?: string) => void;
  onNavigate: () => void;
  onRename: (path: string) => void;
  onTrash: (path: string, title: string) => void;
}

function TreeBranch({
  nodes,
  depth,
  activePath,
  collapsedFolders,
  toggleFolder,
  onCreateNote,
  onNavigate,
  onRename,
  onTrash,
}: TreeBranchProps) {
  return (
    <ul
      role={depth === 0 ? 'tree' : 'group'}
      aria-label={depth === 0 ? 'Árvore de arquivos' : undefined}
      className={depth === 0 ? 'tree-list' : 'tree-group'}
    >
      {nodes.map((node) =>
        node.kind === 'folder' ? (
          <FolderBranch
            key={node.path}
            folder={node}
            depth={depth}
            activePath={activePath}
            collapsedFolders={collapsedFolders}
            toggleFolder={toggleFolder}
            onCreateNote={onCreateNote}
            onNavigate={onNavigate}
            onRename={onRename}
            onTrash={onTrash}
          />
        ) : (
          <li key={node.path} role="treeitem" className="tree-item">
            <NoteRow
              path={node.path}
              title={node.title}
              active={activePath === node.path}
              depth={depth}
              onNavigate={onNavigate}
              onRename={onRename}
              onTrash={onTrash}
            />
          </li>
        ),
      )}
    </ul>
  );
}

interface FolderBranchProps {
  folder: TreeFolder;
  depth: number;
  activePath: string | null;
  collapsedFolders: Set<string>;
  toggleFolder: (path: string) => void;
  onCreateNote: (folder?: string) => void;
  onNavigate: () => void;
  onRename: (path: string) => void;
  onTrash: (path: string, title: string) => void;
}

function FolderBranch({
  folder,
  depth,
  activePath,
  collapsedFolders,
  toggleFolder,
  onCreateNote,
  onNavigate,
  onRename,
  onTrash,
}: FolderBranchProps) {
  const expanded = !collapsedFolders.has('*') && !collapsedFolders.has(folder.path);

  return (
    <li role="treeitem" aria-expanded={expanded} className="tree-item">
      <div className="tree-row">
        <button
          type="button"
          data-tree-row
          data-folder-path={folder.path}
          data-expanded={expanded}
          aria-expanded={expanded}
          onClick={() => toggleFolder(folder.path)}
          style={{ paddingLeft: depth * 12 }}
          className="tree-row-main"
          title={folder.path}
        >
          <span className="tree-chevron" aria-hidden="true">
            {expanded ? (
              <ChevronDown size={13} strokeWidth={1.75} />
            ) : (
              <ChevronRight size={13} strokeWidth={1.75} />
            )}
          </span>
          <span className="tree-icon" aria-hidden="true">
            {expanded ? (
              <FolderOpen size={15} strokeWidth={1.75} />
            ) : (
              <Folder size={15} strokeWidth={1.75} />
            )}
          </span>
          <span className="tree-label">{folder.name}</span>
        </button>
        <div className="sidebar-row-actions">
          <IconButton
            label={`Nova nota em ${folder.name}`}
            icon={<Plus size={14} strokeWidth={1.75} aria-hidden="true" />}
            size={24}
            onClick={() => onCreateNote(folder.path)}
          />
          <Menu
            label={`Ações da pasta ${folder.name}`}
            align="end"
            trigger={<MoreHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />}
            triggerClassName="icon-button"
            items={[
              {
                id: 'new-note-folder',
                label: 'Nova nota nesta pasta',
                onSelect: () => onCreateNote(folder.path),
              },
              {
                id: 'new-folder',
                label: 'Nova subpasta…',
                onSelect: () => onCreateNote(folder.path),
              },
              {
                id: 'rename-folder',
                label: 'Renomear pasta…',
                disabled: true,
                hint: PENDING_BACKEND_HINT,
                separatorBefore: true,
              },
            ]}
          />
        </div>
      </div>
      {expanded ? (
        <TreeBranch
          nodes={folder.children}
          depth={depth + 1}
          activePath={activePath}
          collapsedFolders={collapsedFolders}
          toggleFolder={toggleFolder}
          onCreateNote={onCreateNote}
          onNavigate={onNavigate}
          onRename={onRename}
          onTrash={onTrash}
        />
      ) : null}
    </li>
  );
}

interface FilesPanelProps {
  activePath: string | null;
  onNavigate: () => void;
  sortOrder: FilesSortOrder;
  collapsedFolders: Set<string>;
  onCollapsedFoldersChange: Dispatch<SetStateAction<Set<string>>>;
  onCreateNote: (folder?: string) => void;
}

/** Aba Arquivos: Favoritos/Recentes locais e árvore de notas em linhas de 28px. */
export function FilesPanel({
  activePath,
  onNavigate,
  sortOrder,
  collapsedFolders,
  onCollapsedFoldersChange,
  onCreateNote,
}: FilesPanelProps) {
  const notesQuery = useQuery(notesQueryOptions());
  const foldersQuery = useQuery({
    queryKey: ['folders'],
    queryFn: listFolders,
  });
  const { state: vaultState } = useVaultState();
  const [renamePath, setRenamePath] = useState<string | null>(null);
  const [trashTarget, setTrashTarget] = useState<{ path: string; title: string } | null>(
    null,
  );

  const notes = useMemo(() => notesQuery.data ?? [], [notesQuery.data]);
  const tree = useMemo(
    () => buildFileTree(notes, sortOrder, foldersQuery.data ?? []),
    [notes, sortOrder, foldersQuery.data],
  );
  const folderPaths = useMemo(() => collectFolderPaths(tree), [tree]);
  const titleByPath = useMemo(() => {
    const map = new Map<string, string>();
    for (const note of notes) map.set(note.path, note.title);
    return map;
  }, [notes]);

  const favorites = vaultState.favorites.filter((path) => titleByPath.has(path));
  const recents = vaultState.recents
    .filter((path) => titleByPath.has(path))
    .slice(0, 5);

  const toggleFolder = (path: string) => {
    onCollapsedFoldersChange((previous) => {
      if (previous.has('*')) {
        const all = new Set<string>();
        for (const item of previous) if (item !== '*') all.add(item);
        all.add(path);
        return all;
      }
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const onTreeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    const row = target?.closest<HTMLElement>('[data-tree-row]');
    if (!row) return;
    const container = event.currentTarget;
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-tree-row]'));
    const index = rows.indexOf(row);
    if (index === -1) return;

    const focusRow = (next: HTMLElement | undefined) => {
      if (!next) return;
      event.preventDefault();
      next.focus();
      next.scrollIntoView?.({ block: 'nearest' });
    };

    const notePath = row.dataset.notePath;
    const folderPath = row.dataset.folderPath;
    const expanded = row.dataset.expanded === 'true';

    if (event.key === 'ArrowDown') {
      focusRow(rows[index + 1]);
    } else if (event.key === 'ArrowUp') {
      focusRow(rows[index - 1]);
    } else if (event.key === 'Home') {
      focusRow(rows[0]);
    } else if (event.key === 'End') {
      focusRow(rows[rows.length - 1]);
    } else if (event.key === 'ArrowRight') {
      if (folderPath) {
        if (!expanded) toggleFolder(folderPath);
        else focusRow(rows[index + 1]);
      }
    } else if (event.key === 'ArrowLeft') {
      if (folderPath && expanded) {
        toggleFolder(folderPath);
      } else {
        const item = row.closest('li.tree-item');
        const parentItem = item?.parentElement?.closest('li.tree-item');
        const parentRow = parentItem?.querySelector<HTMLElement>('[data-tree-row]');
        focusRow(parentRow ?? undefined);
      }
    } else if (event.key === 'F2' && notePath) {
      event.preventDefault();
      setRenamePath(notePath);
    } else if (event.key === 'Delete' && notePath) {
      event.preventDefault();
      setTrashTarget({
        path: notePath,
        title: row.dataset.treeTitle ?? notePath,
      });
    }
  };

  return (
    <div className="sidebar-panel">
      <div className="sidebar-scroll" onKeyDown={onTreeKeyDown}>
        {favorites.length > 0 ? (
          <section aria-label="Favoritos" className="mb-1">
            <h2 className="sidebar-section-label">Favoritos</h2>
            <div>
              {favorites.map((path) => (
                <NoteRow
                  key={path}
                  path={path}
                  title={titleByPath.get(path) ?? path}
                  active={activePath === path}
                  leadingIcon={
                    <Star size={14} strokeWidth={1.75} className="text-accent" />
                  }
                  onNavigate={onNavigate}
                  onRename={setRenamePath}
                  onTrash={(notePath, title) => setTrashTarget({ path: notePath, title })}
                />
              ))}
            </div>
          </section>
        ) : null}

        {recents.length > 0 ? (
          <section aria-label="Recentes" className="mb-1">
            <h2 className="sidebar-section-label">Recentes</h2>
            <div>
              {recents.map((path) => (
                <NoteRow
                  key={path}
                  path={path}
                  title={titleByPath.get(path) ?? path}
                  active={activePath === path}
                  leadingIcon={<Clock size={14} strokeWidth={1.75} />}
                  onNavigate={onNavigate}
                  onRename={setRenamePath}
                  onTrash={(notePath, title) => setTrashTarget({ path: notePath, title })}
                />
              ))}
            </div>
          </section>
        ) : null}

        {notesQuery.isPending ? (
          <div className="space-y-1 p-1" aria-label="Carregando notas">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="h-7 animate-pulse rounded bg-hover" />
            ))}
          </div>
        ) : notesQuery.isError ? (
          <div className="m-1 rounded-md border border-danger/30 bg-danger-soft p-2.5 text-xs text-danger">
            <p>
              {getApiErrorMessage(notesQuery.error, 'Não foi possível carregar as notas.')}
            </p>
            <button
              type="button"
              onClick={() => void notesQuery.refetch()}
              className="mt-2 rounded-md border border-danger/40 px-2 py-1 font-medium hover:bg-danger/10"
            >
              Tentar novamente
            </button>
          </div>
        ) : notes.length === 0 && folderPaths.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <FileText
              size={20}
              strokeWidth={1.5}
              className="mx-auto mb-2 text-subtle"
              aria-hidden="true"
            />
            <p className="text-[13px] text-muted">Nenhuma nota ainda</p>
            <p className="mt-1 text-xs leading-relaxed text-subtle">
              Crie a primeira nota desta vault para começar.
            </p>
          </div>
        ) : (
          <TreeBranch
            nodes={tree}
            depth={0}
            activePath={activePath}
            collapsedFolders={collapsedFolders}
            toggleFolder={toggleFolder}
            onCreateNote={onCreateNote}
            onNavigate={onNavigate}
            onRename={setRenamePath}
            onTrash={(notePath, title) => setTrashTarget({ path: notePath, title })}
          />
        )}
      </div>

      {renamePath ? (
        <RenameNoteDialog path={renamePath} onClose={() => setRenamePath(null)} />
      ) : null}
      {trashTarget ? (
        <TrashNoteDialog
          path={trashTarget.path}
          title={trashTarget.title}
          onClose={() => setTrashTarget(null)}
        />
      ) : null}
    </div>
  );
}
