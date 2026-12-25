import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import { ArrowCounterClockwiseIcon, CaretRightIcon, WarningCircleIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useInView } from '../../hooks/misc';
import { useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { DirIcon, Icon, type IconTone } from '../primitives/Icon';
import { Text } from '../primitives/Text';
import { Button } from './Button';

/* ------------------------------------------------------------------ Card */

export function Card({ children, className, as: Tag = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article'; 'aria-labelledby'?: string; 'aria-label'?: string }) {
  return (
    <Tag className={cn('rounded-16 border border-border-primary bg-surface-secondary p-300', className)} {...rest}>
      {children}
    </Tag>
  );
}

export function CardHeader({ title, subtitle, action, icon, id }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; icon?: ReactNode; id?: string }) {
  return (
    <div className="flex items-end gap-75">
      {icon}
      <div className="flex min-w-0 flex-1 flex-col gap-25">
        <Text as="h2" id={id} variant="title2">
          {title}
        </Text>
        {subtitle ? <Text variant="caption5" tone="tertiary">{subtitle}</Text> : null}
      </div>
      {action}
    </div>
  );
}

/** Tinted square holding an icon (KPI tiles, card headers). */
export function IconTile({ icon, tone, bg, size = 'md' }: { icon: PhosphorIcon; tone: IconTone; bg: string; size?: 'md' | 'sm' }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center rounded-8', bg, size === 'md' ? 'size-control' : 'size-avatar-sm')}>
      <Icon icon={icon} size={size === 'md' ? 20 : 16} tone={tone} />
    </span>
  );
}

/* ------------------------------------------------------------------ Skeleton */

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('shimmer block rounded-8', className)} />;
}

/** Loading placeholder shaped like a content card. */
export function SkeletonCard({ lines = 3, avatar = true, className }: { lines?: number; avatar?: boolean; className?: string }) {
  const t = useT();
  return (
    <Card className={cn('flex flex-col gap-200', className)} aria-label={t('common.loading')}>
      <span className="sr-only" role="status">
        {t('common.loading')}
      </span>
      {avatar ? <Skeleton className="size-avatar-lg rounded-full" /> : null}
      <div className="flex flex-col gap-100">
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} className={cn('h-100', i === 0 ? 'w-2/3' : i === lines - 1 ? 'w-1/2' : 'w-full')} />
        ))}
      </div>
      <Skeleton className="h-500 w-1/2" />
    </Card>
  );
}

/* ------------------------------------------------------------------ Empty and error states */

interface StateProps {
  icon: PhosphorIcon;
  tone?: IconTone;
  title: ReactNode;
  body?: ReactNode;
  actions?: ReactNode;
  className?: string;
  bare?: boolean;
}

export function EmptyState({ icon, tone = 'success', title, body, actions, className, bare }: StateProps) {
  const content = (
    <div className="flex flex-col items-center gap-100 py-300 text-center">
      <Icon icon={icon} size={22} tone={tone} className="size-500" />
      <Text as="h3" variant="title2">
        {title}
      </Text>
      {body ? (
        <Text variant="body6" tone="secondary" className="max-w-modal">
          {body}
        </Text>
      ) : null}
      {actions ? <div className="mt-50 flex flex-wrap justify-center gap-75">{actions}</div> : null}
    </div>
  );
  if (bare) return <div className={className}>{content}</div>;
  return <Card className={className}>{content}</Card>;
}

/** Error with a retry. Only the failed section shows this; the rest of the page stays. */
export function ErrorState({ title, body, onRetry, extra, className, bare }: { title?: ReactNode; body?: ReactNode; onRetry: () => void; extra?: ReactNode; className?: string; bare?: boolean }) {
  const t = useT();
  const content = (
    <div role="alert" className="flex flex-col items-center gap-100 py-300 text-center">
      <Icon icon={WarningCircleIcon} size={22} tone="error" className="size-500" />
      <Text as="h3" variant="title2">
        {title ?? t('states.sectionError')}
      </Text>
      <Text variant="body6" tone="secondary" className="max-w-modal">
        {body ?? t('states.sectionErrorBody')}
      </Text>
      <div className="mt-50 flex flex-wrap justify-center gap-75">
        <Button variant="primary" size="sm" icon={ArrowCounterClockwiseIcon} onClick={onRetry}>
          {t('common.tryAgain')}
        </Button>
        {extra}
      </div>
    </div>
  );
  if (bare) return <div className={className}>{content}</div>;
  return <Card className={className}>{content}</Card>;
}

/* ------------------------------------------------------------------ Avatar */

const AVATAR_SIZE = { sm: 'size-avatar-sm text-caption3', md: 'size-avatar-md text-title4', lg: 'size-avatar-lg text-title2' } as const;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  // Arabic initials read better with a space, as in the Figma frames ("أ ح").
  return /[؀-ۿ]/.test(name) ? `${first} ${last}`.trim() : `${first}${last}`.toUpperCase();
}

export function Avatar({ name, size = 'md', className }: { name: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-surface-primary-selected text-text-info', AVATAR_SIZE[size], className)}>
      {initials(name)}
    </span>
  );
}

/* ------------------------------------------------------------------ Tag, count badge */

export type TagTone = 'neutral' | 'success' | 'info' | 'warning' | 'error' | 'ai';
const tagTone: Record<TagTone, string> = {
  neutral: 'bg-surface-secondary-subtle text-text-secondary',
  success: 'bg-surface-success-subtle text-text-success',
  info: 'bg-surface-info-subtle text-text-info',
  warning: 'bg-surface-warning-subtle text-text-warning',
  error: 'bg-surface-error-subtle text-text-error',
  ai: 'bg-ai-surface-strong text-ai-primary',
};

export function Tag({ tone = 'neutral', children, className, icon }: { tone?: TagTone; children: ReactNode; className?: string; icon?: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-50 rounded-6 px-75 py-25 text-caption3 whitespace-nowrap', tagTone[tone], className)}>
      {icon}
      {children}
    </span>
  );
}

export function CountBadge({ count, active, label }: { count: string; active?: boolean; label?: string }) {
  return (
    <span aria-label={label} className={cn('inline-flex min-w-500 justify-center rounded-full px-75 py-25 text-caption3', active ? 'bg-action-primary text-text-inverted' : 'bg-surface-secondary-subtle text-text-secondary')}>
      {count}
    </span>
  );
}

/* ------------------------------------------------------------------ Progress */

/** Fills from the start edge on first view (600 ms, plain fade with reduced motion). */
export function ProgressBar({ value, max, label, className, tone = 'action' }: { value: number; max: number; label: string; className?: string; tone?: 'action' | 'success' }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div ref={ref} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className={cn('h-75 w-full overflow-hidden rounded-full bg-surface-secondary-subtle', className)}>
      <div
        className={cn('h-full rounded-full transition-[width] duration-600 ease-brand motion-reduce:transition-none', tone === 'action' ? 'bg-action-primary' : 'bg-surface-success')}
        style={{ width: seen ? `${pct}%` : '0%' }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ Breadcrumbs */

export function Breadcrumbs({ items, label }: { items: { label: ReactNode; to?: string }[]; label: string }) {
  return (
    <nav aria-label={label}>
      <ol className="flex flex-wrap items-center gap-50">
        {items.map((item, i) => (
          <li key={i} className="flex items-center gap-50">
            {i > 0 ? <DirIcon icon={CaretRightIcon} size={14} tone="subtle" /> : null}
            {item.to ? (
              <Link to={item.to} className="text-caption2 text-text-secondary hover:text-text-primary hover:underline">
                {item.label}
              </Link>
            ) : (
              <Text variant="caption1" aria-current="page">
                {item.label}
              </Text>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ------------------------------------------------------------------ Page header */

export function PageHeader({ title, subtitle, actions, className }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <header className={cn('flex flex-wrap items-end gap-200', className)}>
      <div className="flex min-w-0 flex-1 flex-col gap-50">
        <Text as="h1" variant="heading4">
          {title}
        </Text>
        {subtitle ? <Text variant="body6" tone="secondary">{subtitle}</Text> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-100">{actions}</div> : null}
    </header>
  );
}
