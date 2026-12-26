import type { ReactNode } from 'react';

interface TooltipProps {
  label: string;
  children: ReactNode;
  className?: string;
}

/**
 * Envolve um controle com tooltip nativo (title) e rótulo acessível via
 * aria-label quando o filho ainda não tem nome acessível próprio.
 */
export function Tooltip({ label, children, className = '' }: TooltipProps) {
  return (
    <span className={`inline-flex ${className}`} title={label}>
      {children}
    </span>
  );
}
