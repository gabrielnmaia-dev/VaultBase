import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  actions?: ReactNode;
  hint?: ReactNode;
  className?: string;
}

/** Estado vazio curto e silencioso: ícone, explicação e ações principais. */
export function EmptyState({
  icon,
  title,
  description,
  actions,
  hint,
  className = '',
}: EmptyStateProps) {
  return (
    <section
      className={`mx-auto flex w-full max-w-md flex-col items-center px-6 py-12 text-center ${className}`}
    >
      {icon ? (
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-surface text-muted">
          {icon}
        </div>
      ) : null}
      <h2 className="text-lg font-semibold tracking-tight text-fg">{title}</h2>
      {description ? (
        <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-muted">
          {description}
        </p>
      ) : null}
      {actions ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {actions}
        </div>
      ) : null}
      {hint ? <div className="mt-6 text-xs leading-relaxed text-subtle">{hint}</div> : null}
    </section>
  );
}
