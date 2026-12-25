import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

interface PopoverProps {
  /** Renders the trigger. Spread `props` onto the element that opens the popover. */
  trigger: (props: { onClick: () => void; 'aria-expanded': boolean; 'aria-controls': string; 'aria-haspopup': 'dialog' | 'menu' | 'listbox' }) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: 'start' | 'end';
  role?: 'dialog' | 'menu' | 'listbox';
  label?: string;
  className?: string;
  panelClassName?: string;
  openOnHover?: boolean;
  placement?: 'bottom' | 'top';
}

/** Anchored panel. Closes on outside click and Esc, and returns focus to the trigger. */
export function Popover({ trigger, children, align = 'start', role = 'dialog', label, className, panelClassName, openOnHover, placement = 'bottom' }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrapper = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | null>(null);

  const focusBack = useRef(false);
  const close = useCallback(() => setOpen(false), []);

  // Return focus to the trigger when the popover closes from inside (item, Esc), not on outside click.
  useEffect(() => {
    if (open) {
      focusBack.current = !openOnHover;
      return;
    }
    if (focusBack.current) wrapper.current?.querySelector<HTMLElement>('[aria-haspopup]')?.focus({ preventScroll: true });
    focusBack.current = false;
  }, [open, openOnHover]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) {
        focusBack.current = false;
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    const first = panel.current?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"], [role="option"], button, [href], input, textarea, select');
    if (role !== 'dialog' || !openOnHover) first?.focus();
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, role, openOnHover]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      close();
    }
  };

  const hoverProps = openOnHover
    ? {
        onMouseEnter: () => {
          if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
          hoverTimer.current = window.setTimeout(() => setOpen(true), 250);
        },
        onMouseLeave: () => {
          if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
          hoverTimer.current = window.setTimeout(() => {
            focusBack.current = false;
            setOpen(false);
          }, 150);
        },
      }
    : {};

  return (
    // Esc and hover handling for the whole widget; the trigger and items are real buttons.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <span ref={wrapper} className={cn('relative inline-flex', className)} onKeyDown={onKeyDown} {...hoverProps}>
      {trigger({ onClick: () => setOpen((o) => !o), 'aria-expanded': open, 'aria-controls': id, 'aria-haspopup': role })}
      {open ? (
        <div
          ref={panel}
          id={id}
          role={role}
          aria-label={label}
          className={cn(
            'absolute z-40 min-w-menu rounded-12 border border-border-primary bg-surface-secondary p-50 shadow-lg anim-fade',
            placement === 'bottom' ? 'top-full mt-50' : 'bottom-full mb-50',
            align === 'start' ? 'start-0' : 'end-0',
            panelClassName,
          )}
        >
          {typeof children === 'function' ? children(() => close()) : children}
        </div>
      ) : null}
    </span>
  );
}

interface MenuItemProps {
  onSelect: () => void;
  children: ReactNode;
  selected?: boolean;
  tone?: 'default' | 'ai' | 'error';
  icon?: ReactNode;
  disabled?: boolean;
}

/** Item for role="menu" popovers, with arrow-key navigation. */
export function MenuItem({ onSelect, children, selected, tone = 'default', icon, disabled }: MenuItemProps) {
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const items = Array.from(e.currentTarget.closest('[role="menu"],[role="listbox"]')?.querySelectorAll<HTMLButtonElement>('[role="menuitem"],[role="menuitemradio"],[role="option"]') ?? []);
    const index = items.indexOf(e.currentTarget);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  };
  return (
    <button
      type="button"
      role={selected === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      className={cn(
        'flex w-full items-center gap-75 rounded-8 px-100 py-75 text-start text-body6 transition-colors duration-150 hover:bg-surface-primary-hover focus-visible:bg-surface-primary-hover disabled:opacity-50',
        tone === 'ai' && 'text-ai-primary',
        tone === 'error' && 'text-text-error',
        tone === 'default' && 'text-text-primary',
        selected && 'bg-surface-secondary-selected',
      )}
    >
      {icon}
      <span className="flex-1">{children}</span>
    </button>
  );
}
