import { Check } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

export interface MenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  onSelect?: () => void;
  disabled?: boolean;
  /** Explicação exibida como tooltip (útil em itens desabilitados por lacuna). */
  hint?: string;
  danger?: boolean;
  checked?: boolean;
  separatorBefore?: boolean;
}

interface MenuProps {
  label: string;
  trigger: ReactNode;
  triggerClassName?: string;
  title?: string;
  items: MenuItem[];
  align?: 'start' | 'end';
  menuClassName?: string;
  wrapperClassName?: string;
  /** Rótulo textual opcional ao lado do gatilho (ex.: item de tab list). */
  children?: ReactNode;
}

/**
 * Menu suspenso acessível sem dependência extra: abre com clique/setas, navega
 * com ArrowUp/ArrowDown/Home/End, fecha com Esc ou clique fora e devolve o foco
 * ao gatilho.
 */
export function Menu({
  label,
  trigger,
  triggerClassName = '',
  title,
  items,
  align = 'start',
  menuClassName = '',
  wrapperClassName = '',
  children,
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const first = menuRef.current?.querySelector<HTMLButtonElement>(
      '[role="menuitem"]:not(:disabled)',
    );
    first?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const enabled = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? [],
    );
    if (enabled.length === 0) {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      }
      return;
    }
    const current = enabled.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown') {
      nextIndex = current < 0 ? 0 : (current + 1) % enabled.length;
    } else if (event.key === 'ArrowUp') {
      nextIndex = current <= 0 ? enabled.length - 1 : current - 1;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = enabled.length - 1;
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    } else if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      enabled[nextIndex]?.focus();
    }
  };

  return (
    <div ref={wrapperRef} className={`relative inline-flex shrink-0 ${wrapperClassName}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        title={title ?? label}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {children}
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKeyDown}
          className={`absolute top-full z-50 mt-1 min-w-48 rounded-md border border-border bg-panel p-1 shadow-[var(--vb-shadow)] ${
            align === 'end' ? 'right-0' : 'left-0'
          } ${menuClassName}`}
        >
          {items.map((item) => (
            <div key={item.id}>
              {item.separatorBefore ? (
                <div role="separator" className="my-1 h-px bg-border" />
              ) : null}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                title={item.hint}
                onClick={(event) => {
                  event.stopPropagation();
                  if (item.disabled) return;
                  close(true);
                  item.onSelect?.();
                }}
                className={`flex w-full items-center gap-2 rounded-[5px] px-2 py-1.5 text-left text-[13px] transition-colors outline-none focus-visible:bg-hover disabled:cursor-not-allowed disabled:opacity-45 ${
                  item.danger
                    ? 'text-danger hover:bg-danger-soft focus-visible:bg-danger-soft'
                    : 'text-fg hover:bg-hover focus-visible:bg-hover'
                }`}
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center text-subtle">
                  {item.checked ? <Check size={14} strokeWidth={1.75} /> : item.icon}
                </span>
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
