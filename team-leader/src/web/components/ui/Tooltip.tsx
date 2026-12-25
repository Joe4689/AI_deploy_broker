import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

interface TooltipProps {
  content: ReactNode;
  children: ReactElement<{ 'aria-describedby'?: string }>;
  placement?: 'top' | 'bottom';
  className?: string;
}

/** Web-only tooltip: shows on hover and keyboard focus, hides on Esc. */
export function Tooltip({ content, children, placement = 'top', className }: TooltipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const show = (delay: number) => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(true), delay);
  };
  const hide = () => {
    if (timer.current) window.clearTimeout(timer.current);
    setOpen(false);
  };

  const trigger = isValidElement(children) ? cloneElement(children, { 'aria-describedby': open ? id : undefined }) : children;

  return (
    <span className={cn('relative inline-flex', className)} onMouseEnter={() => show(300)} onMouseLeave={hide} onFocus={() => show(0)} onBlur={hide}>
      {trigger}
      {open ? (
        <span
          id={id}
          role="tooltip"
          className={cn(
            'center-x pointer-events-none absolute z-50 w-max max-w-tooltip rounded-6 bg-surface-inverted px-75 py-50 text-caption4 text-text-inverted anim-fade',
            placement === 'top' ? 'bottom-full mb-50' : 'top-full mt-50',
          )}
        >
          {content}
        </span>
      ) : null}
    </span>
  );
}
