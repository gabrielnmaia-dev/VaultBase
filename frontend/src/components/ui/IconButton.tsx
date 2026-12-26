import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Rótulo obrigatório: vira aria-label e tooltip nativo (title). */
  label: string;
  title?: string;
  active?: boolean;
  icon: ReactNode;
  size?: 24 | 28 | 32;
}

/**
 * Botão de ícone padrão (28x28 por padrão), fantasma, com aria-label e tooltip.
 * Toda ação secundária da interface usa este componente para manter foco e
 * alvo de clique consistentes.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    { label, title, active = false, icon, size = 28, className = '', ...rest },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type="button"
        aria-label={label}
        title={title ?? label}
        data-active={active}
        className={`icon-button ${className}`}
        style={{ width: size, height: size, ...(rest.style ?? {}) }}
        {...rest}
      >
        {icon}
      </button>
    );
  },
);
