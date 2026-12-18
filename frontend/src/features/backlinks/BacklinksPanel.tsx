import { useQuery } from '@tanstack/react-query';

import { getBacklinks } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { noteHashPath } from '../../api/paths';
import { queryKeys } from '../../api/queryKeys';

export function BacklinksPanel({ path }: { path: string }) {
  const backlinksQuery = useQuery({
    queryKey: queryKeys.backlinks(path),
    queryFn: () => getBacklinks(path),
  });

  if (backlinksQuery.isPending) {
    return <p className="text-xs text-muted">Carregando backlinks…</p>;
  }

  if (backlinksQuery.isError) {
    return (
      <div className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger">
        <p>
          {getApiErrorMessage(
            backlinksQuery.error,
            'Não foi possível carregar os backlinks.',
          )}
        </p>
        <button
          type="button"
          onClick={() => void backlinksQuery.refetch()}
          className="mt-2 rounded-md border border-danger/40 px-2 py-1 font-medium hover:bg-danger/10"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (backlinksQuery.data.length === 0) {
    return <p className="text-xs text-muted">Nenhuma nota aponta para esta nota.</p>;
  }

  return (
    <ul className="space-y-1" aria-label="Backlinks">
      {backlinksQuery.data.map((backlink) => (
        <li key={backlink.path}>
          <a
            href={noteHashPath(backlink.path)}
            className="block rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-hover"
          >
            <span className="block truncate text-[13px] font-medium text-fg">
              {backlink.title}
            </span>
            <span className="mt-0.5 block truncate font-mono text-[11px] text-subtle">
              {backlink.path}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
