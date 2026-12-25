import { XIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { Text } from '../primitives/Text';
import { IconButton } from './IconButton';

interface DialogBaseProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** Element id of the title, for aria-labelledby. */
  titleId: string;
}

/**
 * Native <dialog>: focus trap, Esc and top layer for free. Focus returns to the element that
 * opened it. Closing plays a short fade before the dialog leaves the top layer.
 */
function useDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement;
      setClosing(false);
      dialog.showModal();
    } else if (!open && dialog.open) {
      setClosing(true);
      const id = window.setTimeout(() => {
        dialog.close();
        setClosing(false);
        if (opener.current instanceof HTMLElement && document.contains(opener.current)) opener.current.focus();
      }, 180);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => dialog.removeEventListener('cancel', onCancel);
  }, [onClose]);

  // Unmounting while open (conditional rendering) still returns focus to the opener.
  useEffect(
    () => () => {
      const el = opener.current;
      if (el instanceof HTMLElement && document.contains(el)) el.focus();
    },
    [],
  );

  const onBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === ref.current) onClose();
  };
  return { ref, closing, onBackdropClick };
}

export function Modal({ open, onClose, title, subtitle, children, footer, className, titleId }: DialogBaseProps) {
  const t = useT();
  const { ref, closing, onBackdropClick } = useDialog(open, onClose);
  return (
    // Backdrop click closes; Esc is handled natively by <dialog> (cancel event).
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClick={onBackdropClick}
      className={cn('modal m-auto w-full max-w-modal rounded-16 border border-border-primary bg-surface-secondary p-0 text-text-primary', closing && 'closing', className)}
    >
      {open || closing ? (
        <div className="flex max-h-[85vh] flex-col">
          <header className="flex items-start gap-100 px-300 pt-300 pb-200">
            <div className="flex min-w-0 flex-1 flex-col gap-25">
              <Text as="h2" id={titleId} variant="title1">
                {title}
              </Text>
              {subtitle ? <Text variant="caption5" tone="tertiary">{subtitle}</Text> : null}
            </div>
            <IconButton icon={XIcon} label={t('common.close')} onClick={onClose} size="sm" />
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-300 pb-300">{children}</div>
          {footer ? <footer className="flex items-center justify-end gap-100 border-t border-border-primary px-300 py-200">{footer}</footer> : null}
        </div>
      ) : null}
    </dialog>
  );
}

/** Side panel that slides in from the end edge (left in Arabic). */
export function Drawer({ open, onClose, title, subtitle, children, footer, className, titleId, width = 'drawer' }: DialogBaseProps & { width?: 'drawer' | 'panel' }) {
  const t = useT();
  const { ref, closing, onBackdropClick } = useDialog(open, onClose);
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClick={onBackdropClick}
      className={cn(
        'drawer fixed inset-y-0 end-0 start-auto m-0 h-full max-h-none w-full border-s border-border-primary bg-surface-secondary p-0 text-text-primary',
        width === 'drawer' ? 'max-w-drawer' : 'max-w-panel',
        closing && 'closing',
        className,
      )}
    >
      {open || closing ? (
        <div className="flex h-full flex-col">
          <header className="flex items-start gap-100 px-300 pt-300 pb-200">
            <div className="flex min-w-0 flex-1 flex-col gap-25">
              <Text as="h2" id={titleId} variant="title1">
                {title}
              </Text>
              {subtitle ? <div>{subtitle}</div> : null}
            </div>
            <IconButton icon={XIcon} label={t('common.close')} onClick={onClose} size="sm" />
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-300 pb-300">{children}</div>
          {footer ? <footer className="flex items-center gap-100 border-t border-border-primary px-300 py-200">{footer}</footer> : null}
        </div>
      ) : null}
    </dialog>
  );
}
