import * as Tabs from '@radix-ui/react-tabs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import {
  createDatabaseRow,
  patchNoteProperties,
  updateDatabase,
} from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { navigateToNote } from '../../app/router';
import {
  databaseQueryOptions,
  databaseRowsQueryOptions,
  notesQueryOptions,
  queryKeys,
} from '../../api/queryKeys';
import type {
  DatabaseDefinition,
  DatabaseRow,
  DatabaseRowsResponse,
  PropertyDefinition,
  SortRule,
  ViewDefinition,
} from '../../api/types';
import { PlusIcon, WarningIcon } from '../../components/icons';
import { DatabaseBoardView, EMPTY_GROUP_KEY } from './DatabaseBoardView';
import { DatabaseCalendarView } from './DatabaseCalendarView';
import { DatabaseRowPeek } from './DatabaseRowPeek';
import { DatabaseTableView } from './DatabaseTableView';
import { FilterBuilder } from './FilterBuilder';
import { filterNodeToDraft, rowsToFilterNode } from './filterUtils';
import type { FilterRowDraft } from './filterUtils';
import { PropertiesEditorDialog } from './PropertiesEditorDialog';

interface DatabasePageProps {
  path: string;
}

export function DatabasePage({ path }: DatabasePageProps) {
  const queryClient = useQueryClient();
  const dbQuery = useQuery(databaseQueryOptions(path));
  const notesQuery = useQuery(notesQueryOptions());

  const definition = dbQuery.data?.definition ?? null;
  const views = useMemo<ViewDefinition[]>(() => {
    if (!definition) return [];
    if (definition.views.length > 0) return definition.views;
    return [{ id: 'tabela', name: 'Tabela', type: 'table' }];
  }, [definition]);

  const [activeViewId, setActiveViewId] = useState<string>('');
  const currentView =
    views.find((v) => v.id === activeViewId) ?? views[0] ?? null;

  const viewStateKey = `${path}:${currentView?.id ?? ''}`;
  const [filterDrafts, setFilterDrafts] = useState<
    Record<string, { combinator: 'and' | 'or'; rows: FilterRowDraft[] }>
  >({});
  const [sortDrafts, setSortDrafts] = useState<Record<string, SortRule[]>>({});

  const defaultFilterDraft = useMemo(
    () => filterNodeToDraft(currentView?.filter),
    [currentView?.filter],
  );
  const currentFilterDraft = filterDrafts[viewStateKey] ?? defaultFilterDraft;
  const filterCombinator = currentFilterDraft.combinator;
  const filterRows = currentFilterDraft.rows;
  const tempSort = useMemo(
    () => sortDrafts[viewStateKey] ?? currentView?.sort ?? [],
    [sortDrafts, viewStateKey, currentView?.sort],
  );

  const setFilterCombinator = (next: 'and' | 'or') => {
    setFilterDrafts((prev) => ({
      ...prev,
      [viewStateKey]: { combinator: next, rows: currentFilterDraft.rows },
    }));
  };
  const setFilterRows = (next: FilterRowDraft[]) => {
    setFilterDrafts((prev) => ({
      ...prev,
      [viewStateKey]: { combinator: currentFilterDraft.combinator, rows: next },
    }));
  };
  const setTempSort = (next: SortRule[]) => {
    setSortDrafts((prev) => ({ ...prev, [viewStateKey]: next }));
  };

  const [showFilters, setShowFilters] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'info' | 'error';
    text: string;
  } | null>(null);
  const [newRowTitle, setNewRowTitle] = useState('');
  const [creatingRow, setCreatingRow] = useState(false);
  const [peekPath, setPeekPath] = useState<string | null>(null);

  const activeFilter = useMemo(
    () =>
      definition
        ? rowsToFilterNode(filterRows, filterCombinator, definition.properties)
        : null,
    [definition, filterCombinator, filterRows],
  );

  const rowsParams = useMemo(
    () => ({
      path,
      view: currentView?.id,
      limit: currentView?.type === 'board' || currentView?.type === 'calendar' ? 500 : 200,
      offset: 0,
      filter: activeFilter,
      sort: tempSort,
    }),
    [path, currentView?.id, currentView?.type, activeFilter, tempSort],
  );

  const rowsQuery = useQuery({
    ...databaseRowsQueryOptions(rowsParams),
    enabled: Boolean(definition && currentView),
  });

  const rowsQueryKey = queryKeys.databaseRows(rowsParams);

  // Mutação otimista de célula / drag de cartão com reversão em erro (inclusive 412).
  const editCellMutation = useMutation({
    mutationFn: ({
      row,
      prop,
      value,
      unset,
    }: {
      row: DatabaseRow;
      prop: string;
      value: unknown;
      unset?: boolean;
    }) =>
      patchNoteProperties(
        row.path,
        unset ? { unset: [prop] } : { set: { [prop]: value } },
        row.version,
      ),
    onMutate: async ({ row, prop, value, unset }) => {
      setFeedback(null);
      await queryClient.cancelQueries({ queryKey: rowsQueryKey });
      const previous = queryClient.getQueryData<DatabaseRowsResponse>(rowsQueryKey);
      if (previous) {
        const nextRows = previous.rows.map((item) => {
          if (item.path !== row.path) return item;
          const prevCell = item.props[prop] ?? { value: null, type: 'text', valid: true };
          return {
            ...item,
            title: prop === 'title' && typeof value === 'string' ? value : item.title,
            props: {
              ...item.props,
              [prop]: {
                ...prevCell,
                value: unset ? null : value,
                valid: true,
              },
            },
          };
        });
        let nextGroups = previous.groups;
        if (previous.groups && currentView?.type === 'board' && currentView.group_by === prop) {
          const targetKey = !unset && typeof value === 'string' && value ? value : EMPTY_GROUP_KEY;
          const movedRow = nextRows.find((r) => r.path === row.path);
          nextGroups = previous.groups.map((group) => {
            const filtered = group.rows.filter((r) => r.path !== row.path);
            const items =
              group.key === targetKey && movedRow ? [...filtered, movedRow] : filtered;
            return { ...group, rows: items, count: items.length };
          });
        }
        queryClient.setQueryData<DatabaseRowsResponse>(rowsQueryKey, {
          ...previous,
          rows: nextRows,
          groups: nextGroups,
        });
      }
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(rowsQueryKey, context.previous);
      }
      const message = getApiErrorMessage(err, 'Erro ao salvar alteração.');
      setFeedback({ kind: 'error', text: message });
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.databaseRowsPrefix(path),
      });
    },
  });

  const saveDefinitionMutation = useMutation({
    mutationFn: (nextDef: DatabaseDefinition) =>
      updateDatabase(path, nextDef, dbQuery.data?.version ?? ''),
    onSuccess: async (detail) => {
      queryClient.setQueryData(queryKeys.database(path), detail);
      await queryClient.invalidateQueries({ queryKey: queryKeys.databases });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.databaseRowsPrefix(path),
      });
      setPropsOpen(false);
      setFeedback({ kind: 'info', text: 'Definição salva com sucesso.' });
    },
    onError: (err) => {
      setFeedback({
        kind: 'error',
        text: getApiErrorMessage(err, 'Falha ao salvar definição.'),
      });
    },
  });

  const createRowMutation = useMutation({
    mutationFn: (payload: { title: string; props?: Record<string, unknown> }) =>
      createDatabaseRow(path, {
        title: payload.title,
        props: payload.props ?? {},
        view: currentView?.id,
      }),
    onSuccess: async () => {
      setNewRowTitle('');
      setCreatingRow(false);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.databaseRowsPrefix(path),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.notes() });
    },
    onError: (err) => {
      setFeedback({
        kind: 'error',
        text: getApiErrorMessage(err, 'Não foi possível criar a linha.'),
      });
    },
  });

  const columns = useMemo(() => {
    if (!definition) return [];
    if (currentView?.columns && currentView.columns.length > 0) {
      return currentView.columns;
    }
    return ['title', ...Object.keys(definition.properties)];
  }, [currentView, definition]);

  const handleToggleSort = (prop: string) => {
    const existing = tempSort.find((rule) => rule.prop === prop);
    if (!existing) {
      setTempSort([{ prop, dir: 'asc' }]);
    } else if (existing.dir === 'asc') {
      setTempSort([{ prop, dir: 'desc' }]);
    } else {
      setTempSort([]);
    }
  };

  const handleSaveView = () => {
    if (!definition || !currentView) return;
    const nextViews = views.map((view) =>
      view.id === currentView.id
        ? {
            ...view,
            columns,
            sort: tempSort,
            filter: activeFilter,
          }
        : view,
    );
    saveDefinitionMutation.mutate({ ...definition, views: nextViews });
  };

  const handleSaveProperties = (nextProps: Record<string, PropertyDefinition>) => {
    if (!definition) return;
    saveDefinitionMutation.mutate({ ...definition, properties: nextProps });
  };

  const handleAddSelectOption = (prop: string, option: string) => {
    if (!definition) return;
    const existing = definition.properties[prop];
    if (!existing) return;
    const options = Array.from(new Set([...(existing.options ?? []), option]));
    saveDefinitionMutation.mutate({
      ...definition,
      properties: {
        ...definition.properties,
        [prop]: { ...existing, options },
      },
    });
  };

  if (dbQuery.isPending) {
    return <div className="p-6 text-sm text-muted">Carregando database…</div>;
  }

  if (dbQuery.isError) {
    return (
      <div className="p-6">
        <div className="rounded-lg border border-danger/30 bg-danger-soft p-4 text-sm text-danger">
          {getApiErrorMessage(dbQuery.error, 'Não foi possível carregar a database.')}
        </div>
      </div>
    );
  }

  const db = dbQuery.data;

  if (!definition || db.errors.length > 0) {
    return (
      <div className="mx-auto max-w-2xl space-y-3 p-6">
        <div className="flex items-center gap-2 text-danger">
          <WarningIcon className="text-lg" />
          <h2 className="text-lg font-semibold">
            {db.name} — database com problemas
          </h2>
        </div>
        <p className="text-sm text-muted">
          Corrija o arquivo <code className="font-mono">{db.path}</code> para voltar a
          consultar as linhas.
        </p>
        <ul className="list-disc space-y-1 rounded-lg border border-danger/30 bg-danger-soft p-4 pl-8 text-xs text-danger">
          {db.errors.map((err, i) => (
            <li key={i}>{err}</li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3 p-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-fg">{db.name}</h2>
          <p className="font-mono text-[11px] text-subtle">
            {db.path} · {rowsQuery.data?.total ?? 0} linhas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-hover"
          >
            Filtros{filterRows.length > 0 ? ` (${filterRows.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setPropsOpen(true)}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-hover"
          >
            Propriedades
          </button>
          <button
            type="button"
            disabled={saveDefinitionMutation.isPending}
            onClick={handleSaveView}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-hover disabled:opacity-60"
          >
            Salvar view
          </button>
          <button
            type="button"
            onClick={() => setCreatingRow(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:opacity-95"
          >
            <PlusIcon className="text-[13px]" />
            Nova linha
          </button>
        </div>
      </header>

      {feedback ? (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
            feedback.kind === 'error'
              ? 'border-danger/30 bg-danger-soft text-danger'
              : 'border-border bg-surface text-fg'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="ml-3 underline"
          >
            Fechar
          </button>
        </div>
      ) : null}

      {creatingRow ? (
        <form
          className="flex items-center gap-2 rounded-lg border border-border bg-surface p-2.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!newRowTitle.trim()) return;
            createRowMutation.mutate({ title: newRowTitle.trim() });
          }}
        >
          <input
            type="text"
            autoFocus
            placeholder="Título da nova linha"
            value={newRowTitle}
            onChange={(event) => setNewRowTitle(event.target.value)}
            className="flex-1 rounded border border-border bg-panel px-2.5 py-1 text-sm text-fg outline-none focus-visible:border-accent"
          />
          <button
            type="submit"
            disabled={createRowMutation.isPending}
            className="rounded bg-accent px-3 py-1 text-xs font-medium text-white"
          >
            Criar
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatingRow(false);
              setNewRowTitle('');
            }}
            className="rounded px-2 py-1 text-xs text-muted hover:bg-hover"
          >
            Cancelar
          </button>
        </form>
      ) : null}

      {showFilters ? (
        <FilterBuilder
          properties={definition.properties}
          combinator={filterCombinator}
          rows={filterRows}
          onChangeCombinator={setFilterCombinator}
          onChangeRows={setFilterRows}
        />
      ) : null}

      {currentView ? (
        <Tabs.Root
          value={currentView.id}
          onValueChange={(value) => setActiveViewId(value)}
          className="flex min-h-0 flex-1 flex-col gap-3"
        >
          <Tabs.List
            aria-label="Views da database"
            className="flex items-center gap-1 border-b border-border"
          >
            {views.map((view) => (
              <Tabs.Trigger
                key={view.id}
                value={view.id}
                className="border-b-2 border-transparent px-3 py-2 text-xs font-medium text-muted hover:text-fg data-[state=active]:border-accent data-[state=active]:text-fg"
              >
                {view.name}
              </Tabs.Trigger>
            ))}
          </Tabs.List>

          {rowsQuery.isPending ? (
            <div className="p-4 text-sm text-muted">Carregando linhas…</div>
          ) : rowsQuery.isError ? (
            <div className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger">
              {getApiErrorMessage(rowsQuery.error, 'Erro ao carregar linhas.')}
            </div>
          ) : (
            <Tabs.Content value={currentView.id} className="min-h-0 flex-1">
              {currentView.type === 'table' ? (
                <DatabaseTableView
                  definition={definition}
                  columns={columns}
                  rows={rowsQuery.data.rows}
                  sort={tempSort}
                  notes={notesQuery.data ?? []}
                  onToggleSort={handleToggleSort}
                  onEditCell={(row, prop, value, unset) =>
                    editCellMutation.mutate({ row, prop, value, unset })
                  }
                  onAddSelectOption={handleAddSelectOption}
                  onOpenRow={(row) => setPeekPath(row.path)}
                />
              ) : currentView.type === 'board' && currentView.group_by ? (
                <DatabaseBoardView
                  groups={rowsQuery.data.groups ?? []}
                  groupBy={currentView.group_by}
                  onMoveCard={(row, targetGroupKey) => {
                    const groupBy = currentView.group_by!;
                    editCellMutation.mutate({
                      row,
                      prop: groupBy,
                      value: targetGroupKey === EMPTY_GROUP_KEY ? null : targetGroupKey,
                      unset: targetGroupKey === EMPTY_GROUP_KEY,
                    });
                  }}
                  onCreateInGroup={(groupKey, title) => {
                    const groupBy = currentView.group_by!;
                    const props =
                      groupKey === EMPTY_GROUP_KEY ? {} : { [groupBy]: groupKey };
                    createRowMutation.mutate({ title, props });
                  }}
                />
              ) : currentView.type === 'calendar' && currentView.date_prop ? (
                <DatabaseCalendarView
                  rows={rowsQuery.data.rows}
                  dateProp={currentView.date_prop}
                  onCreateOnDate={(isoDate) => {
                    const dateProp = currentView.date_prop!;
                    createRowMutation.mutate({
                      title: `Novo item ${isoDate}`,
                      props: { [dateProp]: isoDate },
                    });
                  }}
                />
              ) : (
                <p className="text-xs text-muted">Configuração de view incompleta.</p>
              )}
            </Tabs.Content>
          )}
        </Tabs.Root>
      ) : null}

      {peekPath ? (
        <DatabaseRowPeek
          path={peekPath}
          onClose={() => setPeekPath(null)}
          onOpenFull={(nextPath) => {
            setPeekPath(null);
            navigateToNote(nextPath);
          }}
        />
      ) : null}

      {propsOpen ? (
        <PropertiesEditorDialog
          open
          onOpenChange={setPropsOpen}
          properties={definition.properties}
          onSave={handleSaveProperties}
          saving={saveDefinitionMutation.isPending}
        />
      ) : null}
    </div>
  );
}
