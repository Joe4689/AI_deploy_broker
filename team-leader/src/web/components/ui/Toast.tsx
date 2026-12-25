import { CheckCircleIcon, FireIcon, InfoIcon, WarningCircleIcon, XIcon } from '@phosphor-icons/react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion } from '@/core/theme/scale';
import { useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { Icon } from '../primitives/Icon';
import { Text } from '../primitives/Text';

type ToastTone = 'success' | 'info' | 'error' | 'hot';

interface ToastInput {
  message: ReactNode;
  body?: ReactNode;
  tone?: ToastTone;
  action?: { label: string; onClick: () => void; icon?: ReactNode };
}

interface ToastItem extends ToastInput {
  id: number;
}

const ToastContext = createContext<((toast: ToastInput) => void) | null>(null);

const toneIcon = { success: CheckCircleIcon, info: InfoIcon, error: WarningCircleIcon, hot: FireIcon } as const;
const toneColor = { success: 'success', info: 'inverted', error: 'error', hot: 'hot' } as const;

function ToastView({ toast, onDismiss }: { toast: ToastItem; onDismiss: () => void }) {
  const t = useT();
  const [paused, setPaused] = useState(false);
  const remaining = useRef(motion.toastAutoDismissMs);
  const started = useRef(0);

  useEffect(() => {
    if (paused) return;
    started.current = Date.now();
    const id = window.setTimeout(onDismiss, remaining.current);
    return () => {
      window.clearTimeout(id);
      remaining.current -= Date.now() - started.current;
    };
  }, [paused, onDismiss]);

  const tone = toast.tone ?? 'success';
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="toast-enter pointer-events-auto flex w-full max-w-modal items-center gap-100 rounded-12 bg-surface-inverted px-200 py-100 text-text-inverted shadow-lg"
    >
      <Icon icon={toneIcon[tone]} size={20} tone={tone === 'info' ? 'inverted' : toneColor[tone]} weight={tone === 'hot' ? 'fill' : 'regular'} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Text variant="body5" tone="inverted">
          {toast.message}
        </Text>
        {toast.body ? (
          <Text variant="caption5" tone="inverted" className="opacity-80">
            {toast.body}
          </Text>
        ) : null}
      </div>
      {toast.action ? (
        <button
          type="button"
          onClick={() => {
            toast.action?.onClick();
            onDismiss();
          }}
          className="inline-flex items-center gap-50 rounded-8 bg-action-primary px-100 py-50 text-button-sm text-text-inverted hover:bg-action-primary-hover"
        >
          {toast.action.icon}
          {toast.action.label}
        </button>
      ) : null}
      <button type="button" aria-label={t('common.close')} onClick={onDismiss} className="rounded-6 p-25 opacity-80 hover:opacity-100">
        <Icon icon={XIcon} size={16} tone="inverted" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const next = useRef(1);
  const push = useCallback((toast: ToastInput) => {
    const id = next.current++;
    setToasts((list) => [...list.slice(-2), { ...toast, id }]);
  }, []);
  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const value = useMemo(() => push, [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className={cn('pointer-events-none fixed inset-x-0 top-0 z-60 flex flex-col items-center gap-75 p-200')}>
        {toasts.map((toast) => (
          <ToastView key={toast.id} toast={toast} onDismiss={() => dismiss(toast.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast must be used inside ToastProvider');
  return value;
}
