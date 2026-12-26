import { ChevronDown, ChevronRight } from 'lucide-react';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';

interface PanelSectionProps {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  actions?: ReactNode;
}

/**
 * Seção recolhível usada no painel do grafo e nas configurações. Começa
 * fechada por padrão quando `defaultOpen` não é informado.
 */
export function PanelSection({
  title,
  children,
  defaultOpen = false,
  className = '',
  actions,
}: PanelSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();
  return (
    <section className={`rounded-md border border-border bg-panel ${className}`}>
      <div className="flex items-center gap-1 px-2 py-1.5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen((value) => !value)}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-0.5 text-left text-[12px] font-medium text-fg hover:bg-hover"
        >
          {open ? (
            <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
          )}
          <span className="truncate">{title}</span>
        </button>
        {actions}
      </div>
      {open ? (
        <div id={contentId} className="border-t border-border p-2.5">
          {children}
        </div>
      ) : null}
    </section>
  );
}
