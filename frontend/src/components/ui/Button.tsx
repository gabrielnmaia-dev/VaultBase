import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
  children: ReactNode;
}

/** Botão textual do design system (primário, secundário, fantasma, perigo). */
export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  children,
  className = '',
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      data-variant={variant === 'secondary' ? undefined : variant}
      data-size={size === 'lg' ? 'lg' : undefined}
      className={`btn ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}
