import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  MoreHorizontal,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { databasesQueryOptions, notesQueryOptions } from '../../api/queryKeys';
import type { Route } from '../../app/router';
import { useLayout } from '../../app/useLayout';
import { copyText, wikilinkForPath } from '../../lib/clipboard';
import { baseName, notePathSegments } from '../../lib/file-tree';
import { useTabs } from '../../tabs/useTabs';
import { Menu, type MenuItem } from '../ui/Menu';
import { useToast } from '../ui/useToast';

const PENDING_RENAME_HINT =
  'Ainda não disponível: o backend não tem endpoint de mover/renomear arquivos.';
const PENDING_TRASH_HINT =
  'Ainda não disponível: o backend não tem endpoint de lixeira.';
const PENDING_FILES_HINT =
  'Ainda não disponível: requer um comando Tauri para abrir o gerenciador de arquivos.';

interface Crumb {
  label: string;
  muted?: boolean;
}

interface NavBarProps {
  route: Route;
}

/** Barra de navegação: voltar/avançar, caminho (pastas/título) e menu ⋯. */
export function NavBar({ route }: NavBarProps) {
  const { canGoBack, goBack, canGoForward, goForward } = useTabs();
  const { layout, updateLayout } = useLayout();
  const { notify } = useToast();
  const notesQuery = useQuery(notesQueryOptions());
  const databasesQuery = useQuery(databasesQueryOptions());

  const crumbs: Crumb[] = [];
  let fullPath: string | null = null;

  if (route.name === 'note') {
    const segments = notePathSegments(route.path);
    for (const folder of segments.folders) crumbs.push({ label: folder, muted: true });
    const title =
      notesQuery.data?.find((note) => note.path === route.path)?.title ??
      baseName(route.path);
    crumbs.push({ label: title });
    fullPath = route.path;
  } else if (route.name === 'database') {
    const segments = notePathSegments(route.path);
    for (const folder of segments.folders) crumbs.push({ label: folder, muted: true });
    const name =
      databasesQuery.data?.find((database) => database.path === route.path)?.name ??
      baseName(route.path);
    crumbs.push({ label: name });
    fullPath = route.path;
  } else if (route.name === 'graph') {
    crumbs.push({ label: 'Grafo' });
  } else if (route.name === 'settings') {
    crumbs.push({ label: 'Configurações' });
  } else {
    crumbs.push({ label: 'Início' });
  }

  const items: MenuItem[] = [
    {
      id: 'width-default',
      label: 'Largura padrão',
      checked: layout.pageWidth === 'default',
      onSelect: () => updateLayout({ pageWidth: 'default' }),
    },
    {
      id: 'width-full',
      label: 'Largura total',
      checked: layout.pageWidth === 'full',
      onSelect: () => updateLayout({ pageWidth: 'full' }),
    },
    {
      id: 'properties',
      label: 'Propriedades',
      disabled: route.name !== 'note',
      hint:
        route.name === 'note'
          ? 'Mostrar propriedades no painel direito'
          : 'Disponível apenas para notas.',
      separatorBefore: true,
      onSelect: () => updateLayout({ rightPanelOpen: true, rightPanelTab: 'props' }),
    },
    {
      id: 'copy-wikilink',
      label: 'Copiar wikilink',
      disabled: route.name !== 'note',
      hint:
        route.name === 'note'
          ? 'Copiar [[caminho/da/nota]]'
          : 'Disponível apenas para notas.',
      onSelect: () => {
        if (!fullPath) return;
        void copyText(wikilinkForPath(fullPath)).then((ok) => {
          notify(
            ok ? 'Wikilink copiado.' : 'Não foi possível copiar o wikilink.',
            ok ? 'success' : 'error',
          );
        });
      },
    },
    {
      id: 'reveal',
      label: 'Mostrar no gerenciador de arquivos',
      disabled: true,
      hint: PENDING_FILES_HINT,
      separatorBefore: true,
    },
    {
      id: 'rename',
      label: 'Mover ou renomear…',
      disabled: true,
      hint: PENDING_RENAME_HINT,
    },
    {
      id: 'trash',
      label: 'Mover para a lixeira',
      disabled: true,
      hint: PENDING_TRASH_HINT,
      danger: true,
    },
  ];

  const crumbNodes: ReactNode[] = [];
  crumbs.forEach((crumb, index) => {
    if (index > 0) {
      crumbNodes.push(
        <ChevronRight
          key={`sep-${index}`}
          size={13}
          strokeWidth={1.75}
          className="shrink-0 text-subtle"
          aria-hidden="true"
        />,
      );
    }
    crumbNodes.push(
      <span
        key={`${crumb.label}-${index}`}
        className={`truncate ${
          index === crumbs.length - 1 ? 'text-fg' : 'text-muted'
        }`}
        aria-current={index === crumbs.length - 1 ? 'page' : undefined}
      >
        {crumb.label}
      </span>,
    );
  });

  return (
    <nav className="navbar" aria-label="Navegação da página">
      <button
        type="button"
        aria-label="Voltar"
        title="Voltar"
        disabled={!canGoBack}
        onClick={goBack}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-35 disabled:hover:bg-transparent"
      >
        <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Avançar"
        title="Avançar"
        disabled={!canGoForward}
        onClick={goForward}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-35 disabled:hover:bg-transparent"
      >
        <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>

      <div
        className="mx-1 flex min-w-0 flex-1 items-center gap-1 text-xs"
        title={
          route.name === 'note' || route.name === 'database' ? route.path : undefined
        }
      >
        {crumbNodes}
      </div>

      <Menu
        label="Mais ações da página"
        title="Mais ações"
        align="end"
        trigger={<MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />}
        triggerClassName="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg"
        items={items}
        menuClassName="min-w-56"
      />
    </nav>
  );
}
