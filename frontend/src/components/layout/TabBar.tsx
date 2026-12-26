import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  Database,
  FileText,
  List,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent, MouseEvent } from 'react';

import { databasesQueryOptions, notesQueryOptions } from '../../api/queryKeys';
import { useLayout } from '../../app/useLayout';
import { navigateToGraph, navigateToSettings } from '../../app/router';
import { CreateDatabaseDialog } from '../../features/databases/CreateDatabaseDialog';
import { baseName } from '../../lib/file-tree';
import { useTabs } from '../../tabs/useTabs';
import type { Tab } from '../../tabs/tabsState';
import { Menu, type MenuItem } from '../ui/Menu';
import { NewNoteDialog } from './NewNoteDialog';

interface TabBarProps {
  onOpenSidebarMobile: () => void;
  onToggleSidebarDesktop: () => void;
  onToggleRightPanel: () => void;
}

function tabIcon(tab: Tab) {
  const props = { size: 14, strokeWidth: 1.75, 'aria-hidden': true as const };
  switch (tab.target.kind) {
    case 'note':
      return <FileText {...props} />;
    case 'database':
      return <Database {...props} />;
    case 'graph':
      return <Network {...props} />;
    case 'settings':
      return <Settings {...props} />;
  }
}

/** Barra de abas: reordenar arrastando, fechar, nova aba, lista e painel direito. */
export function TabBar({
  onOpenSidebarMobile,
  onToggleSidebarDesktop,
  onToggleRightPanel,
}: TabBarProps) {
  const { layout } = useLayout();
  const {
    state,
    activateTab,
    closeTab,
    reorderTabs,
  } = useTabs();
  const [newNoteOpen, setNewNoteOpen] = useState(false);
  const [createDatabaseOpen, setCreateDatabaseOpen] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const draggingRef = useRef<string | null>(null);

  const notesQuery = useQuery(notesQueryOptions());
  const databasesQuery = useQuery(databasesQueryOptions());

  const titleByPath = new Map<string, string>();
  for (const note of notesQuery.data ?? []) titleByPath.set(note.path, note.title);
  for (const database of databasesQuery.data ?? []) {
    titleByPath.set(`database:${database.path}`, database.name);
  }

  const titleFor = (tab: Tab): string => {
    switch (tab.target.kind) {
      case 'note':
        return titleByPath.get(tab.target.path) ?? baseName(tab.target.path);
      case 'database':
        return (
          titleByPath.get(`database:${tab.target.path}`) ?? baseName(tab.target.path)
        );
      case 'graph':
        return 'Grafo';
      case 'settings':
        return 'Configurações';
    }
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>, tab: Tab) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activateTab(tab.id);
      return;
    }
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const index = state.tabs.findIndex((item) => item.id === tab.id);
      if (index === -1) return;
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      const next = state.tabs[(index + delta + state.tabs.length) % state.tabs.length];
      if (!next) return;
      activateTab(next.id);
      window.document.getElementById(`tab-${next.id}`)?.focus();
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>, targetId: string) => {
    event.preventDefault();
    const sourceId = draggingRef.current;
    draggingRef.current = null;
    setDraggingId(null);
    if (!sourceId || sourceId === targetId) return;
    const fromIndex = state.tabs.findIndex((tab) => tab.id === sourceId);
    const toIndex = state.tabs.findIndex((tab) => tab.id === targetId);
    if (fromIndex === -1 || toIndex === -1) return;
    reorderTabs(fromIndex, toIndex);
  };

  const plusItems: MenuItem[] = [
    {
      id: 'new-note',
      label: 'Nova nota',
      icon: <FileText size={14} strokeWidth={1.75} />,
      onSelect: () => setNewNoteOpen(true),
    },
    {
      id: 'new-database',
      label: 'Novo database',
      icon: <Database size={14} strokeWidth={1.75} />,
      onSelect: () => setCreateDatabaseOpen(true),
    },
    {
      id: 'graph',
      label: 'Abrir grafo',
      icon: <Network size={14} strokeWidth={1.75} />,
      onSelect: () => navigateToGraph(),
    },
    {
      id: 'settings',
      label: 'Configurações',
      icon: <Settings size={14} strokeWidth={1.75} />,
      separatorBefore: true,
      onSelect: () => navigateToSettings(),
    },
  ];

  const tabListItems: MenuItem[] =
    state.tabs.length === 0
      ? [{ id: 'empty', label: 'Nenhuma aba aberta', disabled: true }]
      : state.tabs.map((tab) => ({
          id: tab.id,
          label: titleFor(tab),
          checked: tab.id === state.activeId,
          onSelect: () => activateTab(tab.id),
        }));

  return (
    <header className="tabbar">
      <div className="flex shrink-0 items-center gap-0.5 border-r border-border px-1">
        <button
          type="button"
          aria-label="Abrir barra lateral"
          title="Abrir barra lateral"
          onClick={onOpenSidebarMobile}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg min-[901px]:hidden"
        >
          <List size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={
            layout.sidebarCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'
          }
          title={
            layout.sidebarCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'
          }
          onClick={() => {
            onToggleSidebarDesktop();
          }}
          className="hidden h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg min-[901px]:inline-flex"
        >
          {layout.sidebarCollapsed ? (
            <PanelLeftOpen size={16} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={16} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      </div>

      <div role="tablist" aria-label="Abas abertas" className="tabbar-tabs">
        {state.tabs.length === 0 ? (
          <span className="flex items-center px-3 text-xs text-subtle">
            Nenhuma aba aberta
          </span>
        ) : (
          state.tabs.map((tab) => {
            const title = titleFor(tab);
            const active = tab.id === state.activeId;
            return (
              <div
                key={tab.id}
                id={`tab-${tab.id}`}
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                draggable
                data-active={active}
                data-dragging={draggingId === tab.id}
                title={title}
                onClick={() => activateTab(tab.id)}
                onAuxClick={(event: MouseEvent<HTMLDivElement>) => {
                  if (event.button === 1) {
                    event.preventDefault();
                    closeTab(tab.id);
                  }
                }}
                onKeyDown={(event) => onTabKeyDown(event, tab)}
                onDragStart={(event) => {
                  draggingRef.current = tab.id;
                  setDraggingId(tab.id);
                  event.dataTransfer?.setData('text/plain', tab.id);
                  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(event) => onDrop(event, tab.id)}
                onDragEnd={() => {
                  draggingRef.current = null;
                  setDraggingId(null);
                }}
                className="tab"
              >
                <span className="shrink-0 text-subtle">{tabIcon(tab)}</span>
                <span className="min-w-0 flex-1 truncate">{title}</span>
                <button
                  type="button"
                  draggable={false}
                  aria-label={`Fechar ${title}`}
                  title={`Fechar ${title}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    closeTab(tab.id);
                  }}
                  onMouseDown={(event) => event.stopPropagation()}
                  className="tab-close"
                >
                  <X size={13} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="flex shrink-0 items-center gap-0.5 border-l border-border px-1">
        <Menu
          label="Nova aba"
          title="Nova aba"
          trigger={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
          triggerClassName="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg"
          items={plusItems}
        />
        <Menu
          label="Abas abertas"
          title="Abas abertas"
          align="end"
          trigger={<ChevronDown size={15} strokeWidth={1.75} aria-hidden="true" />}
          triggerClassName="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg"
          items={tabListItems}
          menuClassName="max-h-80 overflow-y-auto min-w-52"
        />
        <button
          type="button"
          aria-label="Alternar painel direito"
          title="Alternar painel direito"
          aria-pressed={layout.rightPanelOpen}
          onClick={onToggleRightPanel}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-hover hover:text-fg ${
            layout.rightPanelOpen ? 'bg-active text-fg' : 'text-muted'
          }`}
        >
          <PanelRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {newNoteOpen ? <NewNoteDialog onClose={() => setNewNoteOpen(false)} /> : null}
      {createDatabaseOpen ? (
        <CreateDatabaseDialog open onOpenChange={setCreateDatabaseOpen} />
      ) : null}
    </header>
  );
}
