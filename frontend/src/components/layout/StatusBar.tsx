import { useQuery } from '@tanstack/react-query';

import { getHealth } from '../../api/client';
import { noteQueryOptions } from '../../api/queryKeys';
import type { Route } from '../../app/router';
import { useUpdateCheck } from '../../features/notes/useUpdateCheck';
import { useSaveStatus } from '../../lib/save-status';
import { countText } from '../../lib/text-stats';

interface StatusBarProps {
  route: Route;
}

/** Rodapé discreto: palavras/caracteres, salvamento, backend e atualização. */
export function StatusBar({ route }: StatusBarProps) {
  const notePath = route.name === 'note' ? route.path : null;
  const noteQuery = useQuery({
    ...noteQueryOptions(notePath ?? ''),
    enabled: notePath !== null,
  });
  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: getHealth,
    retry: false,
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
  const update = useUpdateCheck();

  const stats = noteQuery.data ? countText(noteQuery.data.body) : null;

  const backendOnline = healthQuery.data?.status === 'ok';
  const backendLabel = healthQuery.isError
    ? 'Backend offline'
    : backendOnline
      ? 'Backend online'
      : 'Backend…';
  const backendTitle = healthQuery.isError
    ? 'Não foi possível falar com a API local.'
    : backendOnline
      ? 'API local respondendo.'
      : 'Verificando a API local…';

  const editorStatus = useSaveStatus(notePath);
  let saveLabel: string | null = null;
  if (notePath) {
    if (noteQuery.isError) saveLabel = 'Não salvo';
    else if (noteQuery.isPending) saveLabel = 'Carregando…';
    else
      saveLabel =
        editorStatus === 'saving'
          ? 'Salvando…'
          : editorStatus === 'dirty'
            ? 'Alterações pendentes'
            : editorStatus === 'conflict'
              ? 'Conflito de versão'
              : editorStatus === 'error'
                ? 'Não salvo'
                : 'Salvo';
  }

  return (
    <footer className="statusbar" aria-label="Barra de status">
      <div className="flex min-w-0 items-center gap-3">
        {stats ? (
          <span className="truncate tabular-nums">
            {stats.words.toLocaleString('pt-BR')}{' '}
            {stats.words === 1 ? 'palavra' : 'palavras'} ·{' '}
            {stats.characters.toLocaleString('pt-BR')}{' '}
            {stats.characters === 1 ? 'caractere' : 'caracteres'}
          </span>
        ) : null}
        {saveLabel ? (
          <span
            aria-live="polite"
            className={noteQuery.isError ? 'text-danger' : 'text-subtle'}
          >
            {saveLabel}
          </span>
        ) : null}
        <span
          className="inline-flex items-center gap-1.5"
          title={backendTitle}
        >
          <span
            className={`inline-block h-1.5 w-1.5 rounded-full ${
              healthQuery.isError
                ? 'bg-danger'
                : backendOnline
                  ? 'bg-success'
                  : 'bg-subtle'
            }`}
            aria-hidden="true"
          />
          {backendLabel}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {update ? (
          <button
            type="button"
            title={`v${update.current} → v${update.latest}`}
            onClick={() => {
              window.open(update.url, '_blank', 'noopener,noreferrer');
            }}
            className="rounded px-1 text-accent hover:underline"
          >
            Atualização v{update.latest}
          </button>
        ) : null}
      </div>
    </footer>
  );
}
