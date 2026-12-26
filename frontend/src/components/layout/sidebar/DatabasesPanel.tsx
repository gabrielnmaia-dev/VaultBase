import { useQuery } from '@tanstack/react-query';
import { Database, MoreHorizontal, Plus, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { MouseEvent } from 'react';

import { getApiErrorMessage } from '../../../api/errors';
import { databasesQueryOptions } from '../../../api/queryKeys';
import { copyText } from '../../../lib/clipboard';
import { useTabs } from '../../../tabs/useTabs';
import { CreateDatabaseDialog } from '../../../features/databases/CreateDatabaseDialog';
import { Menu } from '../../ui/Menu';
import { useToast } from '../../ui/useToast';

interface DatabasesPanelProps {
  activePath: string | null;
  onNavigate: () => void;
}

/** Aba Databases: lista com ícone/nome e criação; contagem entra na etapa 6. */
export function DatabasesPanel({ activePath, onNavigate }: DatabasesPanelProps) {
  const databasesQuery = useQuery(databasesQueryOptions());
  const { openTarget } = useTabs();
  const { notify } = useToast();
  const [createOpen, setCreateOpen] = useState(false);

  const openDatabase = (path: string, newTab: boolean) => {
    openTarget({ kind: 'database', path }, newTab ? { newTab: true } : undefined);
    onNavigate();
  };

  const onRowClick = (path: string) => (event: MouseEvent<HTMLButtonElement>) => {
    if (event.metaKey || event.ctrlKey) {
      event.preventDefault();
      openDatabase(path, true);
      return;
    }
    openDatabase(path, false);
  };

  const onRowAux = (path: string) => (event: MouseEvent<HTMLButtonElement>) => {
    if (event.button === 1) {
      event.preventDefault();
      openDatabase(path, true);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-1 border-b border-border px-2 py-1.5">
        <span className="text-xs text-muted">Databases</span>
        <div className="flex items-center gap-0.5">
          {databasesQuery.data ? (
            <span className="px-1 text-[11px] tabular-nums text-subtle">
              {databasesQuery.data.length}
            </span>
          ) : null}
          <button
            type="button"
            aria-label="Criar database"
            title="Criar database"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {databasesQuery.isPending ? (
          <div className="space-y-2 p-1" aria-label="Carregando databases">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="h-7 animate-pulse rounded-md bg-hover" />
            ))}
          </div>
        ) : databasesQuery.isError ? (
          <div className="rounded-md border border-danger/30 bg-danger-soft p-2.5 text-xs text-danger">
            <p>
              {getApiErrorMessage(
                databasesQuery.error,
                'Não foi possível carregar as databases.',
              )}
            </p>
            <button
              type="button"
              onClick={() => void databasesQuery.refetch()}
              className="mt-2 rounded-md border border-danger/40 px-2 py-1 font-medium hover:bg-danger/10"
            >
              Tentar novamente
            </button>
          </div>
        ) : (databasesQuery.data ?? []).length === 0 ? (
          <div className="px-3 py-8 text-center">
            <Database
              size={20}
              strokeWidth={1.5}
              className="mx-auto mb-2 text-subtle"
              aria-hidden="true"
            />
            <p className="text-[13px] text-muted">Nenhuma database ainda</p>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="mt-3 inline-flex h-7 items-center gap-1.5 rounded-md bg-accent px-2.5 text-xs font-medium text-accent-fg hover:bg-accent-strong"
            >
              <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
              Criar database
            </button>
          </div>
        ) : (
          <ul aria-label="Lista de databases" className="space-y-0.5">
            {(databasesQuery.data ?? []).map((database) => {
              const active = activePath === database.path;
              return (
                <li key={database.path} className="sidebar-item">
                  <div
                    className={`group flex items-center gap-0.5 rounded-[5px] pr-1 ${
                      active ? 'bg-active' : 'hover:bg-hover'
                    }`}
                  >
                    <button
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      title={database.path}
                      onClick={onRowClick(database.path)}
                      onAuxClick={onRowAux(database.path)}
                      className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-[5px] px-2 py-1 text-left text-[13px] transition-colors ${
                        active ? 'text-fg' : 'text-muted hover:text-fg'
                      }`}
                    >
                      <Database
                        size={14}
                        strokeWidth={1.75}
                        className="shrink-0 text-subtle"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {database.name}
                      </span>
                      {database.has_errors ? (
                        <TriangleAlert
                          size={14}
                          strokeWidth={1.75}
                          className="shrink-0 text-danger"
                          aria-label="Database com problemas"
                        />
                      ) : null}
                    </button>
                    <div className="sidebar-row-actions flex items-center">
                      <Menu
                        label={`Ações de ${database.name}`}
                        align="end"
                        trigger={
                          <MoreHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />
                        }
                        triggerClassName="inline-flex h-6 w-6 items-center justify-center rounded text-muted transition-colors hover:bg-active hover:text-fg"
                        items={[
                          {
                            id: 'open-new-tab',
                            label: 'Abrir em nova aba',
                            onSelect: () => openDatabase(database.path, true),
                          },
                          {
                            id: 'copy-path',
                            label: 'Copiar caminho',
                            separatorBefore: true,
                            onSelect: () => {
                              void copyText(database.path).then((ok) => {
                                notify(
                                  ok
                                    ? 'Caminho copiado.'
                                    : 'Não foi possível copiar o caminho.',
                                  ok ? 'success' : 'error',
                                );
                              });
                            },
                          },
                          {
                            id: 'rename',
                            label: 'Renomear database…',
                            disabled: true,
                            hint: 'Ainda não disponível: o backend não expõe mover/renomear arquivos.',
                            separatorBefore: true,
                          },
                        ]}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {createOpen ? (
        <CreateDatabaseDialog open onOpenChange={setCreateOpen} />
      ) : null}
    </div>
  );
}
