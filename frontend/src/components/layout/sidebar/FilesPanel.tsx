import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Plus,
  Star,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';

import { getApiErrorMessage } from '../../../api/errors';
import { notesQueryOptions } from '../../../api/queryKeys';
import { useVaultState } from '../../../app/useVaultState';
import { copyText, wikilinkForPath } from '../../../lib/clipboard';
import {
  buildFileTree,
  collectFolderPaths,
  type TreeFolder,
  type TreeNode,
} from '../../../lib/file-tree';
import { useTabs } from '../../../tabs/useTabs';
import { Menu } from '../../ui/Menu';
import { useToast } from '../../ui/useToast';
import { NewNoteDialog } from '../NewNoteDialog';

const PENDING_BACKEND_HINT =
  'Ainda não disponível: depende de um endpoint de mover/renomear no backend.';
const PENDING_TRASH_HINT =
  'Ainda não disponível: depende de um endpoint de lixeira no backend.';

interface NoteRowProps {
  path: string;
  title: string;
  active: boolean;
  depth?: number;
  leadingIcon?: ReactNode;
  onNavigate: () => void;
}

function NoteRow({
  path,
  title,
  active,
  depth = 0,
  leadingIcon,
  onNavigate,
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
    <div
      className={`tree-row group flex items-center gap-0.5 rounded-[5px] pr-1 ${
        active ? 'bg-active' : 'hover:bg-hover'
      }`}
      style={{ paddingLeft: `${6 + depth * 12}px` }}
    >
      <button
        type="button"
        aria-current={active ? 'page' : undefined}
        title={path}
        onClick={onClick}
        onAuxClick={onAuxClick}
        className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-[5px] px-1.5 py-1 text-left text-[13px] transition-colors ${
          active ? 'text-fg' : 'text-muted hover:text-fg'
        }`}
      >
        <span className="flex h-4 w-4 shrink-0 items-center justify-center text-subtle">
          {leadingIcon ?? <FileText size={14} strokeWidth={1.75} aria-hidden="true" />}
        </span>
        <span className="truncate">{title}</span>
      </button>
      <div className="sidebar-row-actions flex items-center">
        <Menu
          label={`Ações de ${title}`}
          align="end"
          trigger={<MoreHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />}
          triggerClassName="inline-flex h-6 w-6 items-center justify-center rounded text-muted transition-colors hover:bg-active hover:text-fg"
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
              id: 'copy-wikilink',
              label: 'Copiar wikilink',
              separatorBefore: true,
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
              id: 'rename',
              label: 'Mover ou renomear…',
              disabled: true,
              hint: PENDING_BACKEND_HINT,
              separatorBefore: true,
            },
            {
              id: 'trash',
              label: 'Mover para a lixeira',
              disabled: true,
              hint: PENDING_TRASH_HINT,
              danger: true,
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
}

function TreeBranch({
  nodes,
  depth,
  activePath,
  collapsedFolders,
  toggleFolder,
  onCreateNote,
  onNavigate,
}: TreeBranchProps) {
  return (
    <ul role={depth === 0 ? 'tree' : 'group'} aria-label={depth === 0 ? 'Árvore de arquivos' : undefined}>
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
          />
        ) : (
          <li key={node.path} role="treeitem">
            <NoteRow
              path={node.path}
              title={node.title}
              active={activePath === node.path}
              depth={depth}
              onNavigate={onNavigate}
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
}

function FolderBranch({
  folder,
  depth,
  activePath,
  collapsedFolders,
  toggleFolder,
  onCreateNote,
  onNavigate,
}: FolderBranchProps) {
  const expanded = !collapsedFolders.has(folder.path);

  return (
    <li role="treeitem" aria-expanded={expanded}>
      <div
        className="tree-row flex items-center gap-0.5 rounded-[5px] pr-1 hover:bg-hover"
        style={{ paddingLeft: `${6 + depth * 12}px` }}
      >
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => toggleFolder(folder.path)}
          className="flex min-w-0 flex-1 items-center gap-1 rounded-[5px] px-1.5 py-1 text-left text-[13px] text-muted transition-colors hover:text-fg"
        >
          <span className="flex h-4 w-4 shrink-0 items-center justify-center text-subtle">
            {expanded ? (
              <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
            )}
          </span>
          <span className="flex h-4 w-4 shrink-0 items-center justify-center text-subtle">
            {expanded ? (
              <FolderOpen size={14} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Folder size={14} strokeWidth={1.75} aria-hidden="true" />
            )}
          </span>
          <span className="truncate">{folder.name}</span>
        </button>
        <div className="sidebar-row-actions flex items-center gap-0.5">
          <button
            type="button"
            aria-label={`Nova nota em ${folder.name}`}
            title={`Nova nota em ${folder.name}`}
            onClick={() => onCreateNote(folder.path)}
            className="inline-flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-active hover:text-fg"
          >
            <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <Menu
            label={`Ações da pasta ${folder.name}`}
            align="end"
            trigger={<MoreHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />}
            triggerClassName="inline-flex h-6 w-6 items-center justify-center rounded text-muted transition-colors hover:bg-active hover:text-fg"
            items={[
              {
                id: 'new-note-folder',
                label: 'Nova nota nesta pasta',
                onSelect: () => onCreateNote(folder.path),
              },
              {
                id: 'new-folder',
                label: 'Nova pasta…',
                disabled: true,
                hint: 'Ainda não disponível: o backend não cria pastas vazias (ver BACKEND_GAPS).',
                separatorBefore: true,
              },
              {
                id: 'rename-folder',
                label: 'Renomear pasta…',
                disabled: true,
                hint: PENDING_BACKEND_HINT,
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
        />
      ) : null}
    </li>
  );
}

interface FilesPanelProps {
  activePath: string | null;
  onNavigate: () => void;
}

/** Aba Arquivos: ações em linha, Favoritos/Recentes locais e árvore de notas. */
export function FilesPanel({ activePath, onNavigate }: FilesPanelProps) {
  const notesQuery = useQuery(notesQueryOptions());
  const { state: vaultState } = useVaultState();
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(() => new Set());
  const [newNoteFolder, setNewNoteFolder] = useState<string | null | undefined>(undefined);

  const notes = useMemo(() => notesQuery.data ?? [], [notesQuery.data]);
  const tree = useMemo(() => buildFileTree(notes), [notes]);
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
  const allCollapsed =
    folderPaths.length > 0 && folderPaths.every((path) => collapsedFolders.has(path));

  const toggleFolder = (path: string) => {
    setCollapsedFolders((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleAllFolders = () => {
    setCollapsedFolders(allCollapsed ? new Set() : new Set(folderPaths));
  };

  const openNewNote = (folder?: string) => setNewNoteFolder(folder ?? null);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 border-b border-border px-2 py-1.5">
        <button
          type="button"
          onClick={() => openNewNote()}
          title="Nova nota"
          className="inline-flex h-7 min-w-0 items-center gap-1.5 rounded-md px-2 text-xs text-muted transition-colors hover:bg-hover hover:text-fg"
        >
          <FilePlus size={16} strokeWidth={1.75} aria-hidden="true" />
          <span className="truncate">Nova nota</span>
        </button>
        <span className="flex-1" />
        <button
          type="button"
          disabled
          aria-label="Nova pasta (indisponível)"
          title="Nova pasta: requer endpoint de pastas no backend"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-40"
        >
          <FolderPlus size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
        {folderPaths.length > 0 ? (
          <button
            type="button"
            onClick={toggleAllFolders}
            aria-label={allCollapsed ? 'Expandir pastas' : 'Recolher pastas'}
            title={allCollapsed ? 'Expandir pastas' : 'Recolher pastas'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            {allCollapsed ? (
              <ChevronsDownUp size={16} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ChevronsUpDown size={16} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3 pt-1">
        {favorites.length > 0 ? (
          <section aria-label="Favoritos" className="mb-2">
            <h2 className="px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wider text-subtle">
              Favoritos
            </h2>
            <ul>
              {favorites.map((path) => (
                <li key={path}>
                  <NoteRow
                    path={path}
                    title={titleByPath.get(path) ?? path}
                    active={activePath === path}
                    leadingIcon={
                      <Star
                        size={13}
                        strokeWidth={1.75}
                        className="text-accent"
                        aria-hidden="true"
                      />
                    }
                    onNavigate={onNavigate}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {recents.length > 0 ? (
          <section aria-label="Recentes" className="mb-2">
            <h2 className="px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wider text-subtle">
              Recentes
            </h2>
            <ul>
              {recents.map((path) => (
                <li key={path}>
                  <NoteRow
                    path={path}
                    title={titleByPath.get(path) ?? path}
                    active={activePath === path}
                    leadingIcon={
                      <Clock size={13} strokeWidth={1.75} aria-hidden="true" />
                    }
                    onNavigate={onNavigate}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-label="Notas">
          <div className="flex items-center justify-between px-2 pb-1 pt-1">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-subtle">
              Notas
            </h2>
            {notesQuery.data ? (
              <span className="text-[11px] tabular-nums text-subtle">
                {notesQuery.data.length}
              </span>
            ) : null}
          </div>

          {notesQuery.isPending ? (
            <div className="space-y-2 p-1" aria-label="Carregando notas">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="animate-pulse rounded-md bg-hover p-1.5">
                  <div className="h-3 w-2/3 rounded bg-border" />
                </div>
              ))}
            </div>
          ) : notesQuery.isError ? (
            <div className="rounded-md border border-danger/30 bg-danger-soft p-2.5 text-xs text-danger">
              <p>
                {getApiErrorMessage(
                  notesQuery.error,
                  'Não foi possível carregar as notas.',
                )}
              </p>
              <button
                type="button"
                onClick={() => void notesQuery.refetch()}
                className="mt-2 rounded-md border border-danger/40 px-2 py-1 font-medium hover:bg-danger/10"
              >
                Tentar novamente
              </button>
            </div>
          ) : notes.length === 0 ? (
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
              <button
                type="button"
                onClick={() => openNewNote()}
                className="mt-3 inline-flex h-7 items-center gap-1.5 rounded-md bg-accent px-2.5 text-xs font-medium text-accent-fg hover:bg-accent-strong"
              >
                <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
                Nova nota
              </button>
            </div>
          ) : (
            <TreeBranch
              nodes={tree}
              depth={0}
              activePath={activePath}
              collapsedFolders={collapsedFolders}
              toggleFolder={toggleFolder}
              onCreateNote={openNewNote}
              onNavigate={onNavigate}
            />
          )}
        </section>
      </div>

      {newNoteFolder !== undefined ? (
        <NewNoteDialog
          folder={newNoteFolder ?? undefined}
          onClose={() => setNewNoteFolder(undefined)}
        />
      ) : null}
    </div>
  );
}
