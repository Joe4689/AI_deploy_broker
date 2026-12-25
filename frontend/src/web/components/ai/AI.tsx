import { CheckCircleIcon, FireIcon, PauseCircleIcon, SnowflakeIcon, SparkleIcon, ThermometerIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { confidenceLevel } from '@/core/format';
import { useToast } from '../ui/Toast';
import { api } from '@/core/api';
import type { AIResult, Bucket, CorrectionPayload, LeadScore } from '@/core/types';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { reasonText } from '../../lib/describe';
import { useDescribe } from '../../lib/useDescribe';
import { Icon } from '../primitives/Icon';
import { Text } from '../primitives/Text';
import { MenuItem, Popover } from '../ui/Popover';
import { Tooltip } from '../ui/Tooltip';

/* ------------------------------------------------------------------ Confidence */

/** 3 bars: High ≥ 90 %, Medium 75–89 %, Low < 75 %. Exact percentage in a tooltip. */
export function Confidence({ value, className }: { value: number; className?: string }) {
  const t = useT();
  const { fmt } = useLocale();
  const level = confidenceLevel(value);
  const filled = level === 'high' ? 3 : level === 'medium' ? 2 : 1;
  const label = `${t(`ai.level.${level}`)} · ${t('ai.confidence', { pct: fmt.percent(value) })}`;
  return (
    <Tooltip content={label}>
      <button type="button" aria-label={label} className={cn('inline-flex cursor-default items-end gap-25 rounded-2', className)}>
        {[0, 1, 2].map((i) => (
          <span key={i} className={cn('w-bar3 rounded-2', i === 0 ? 'h-75' : i === 1 ? 'h-100' : 'h-200', i < filled ? 'bg-ai-primary' : 'bg-ai-border')} />
        ))}
      </button>
    </Tooltip>
  );
}

/* ------------------------------------------------------------------ AI chip with correction menu */

export interface CorrectionOption {
  label: string;
  payload: CorrectionPayload;
}

interface AIChipProps {
  label: ReactNode;
  confidence?: 'high' | 'low';
  pending?: boolean;
  /** "Correct to: …" options. "Not an intent" is passed as an option too. */
  corrections?: CorrectionOption[];
  onCorrected?: (option: CorrectionOption) => void;
  menuLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
  animate?: boolean;
}

/** AI-styled chip: sparkle, AI colors. Low confidence = dashed border + "?". Click opens corrections. */
export function AIChip({ label, confidence = 'high', pending, corrections, onCorrected, menuLabel, size = 'sm', className, animate = true }: AIChipProps) {
  const t = useT();
  const toast = useToast();
  const chipClass = cn(
    'inline-flex items-center gap-50 rounded-full border bg-ai-surface text-ai-primary transition-colors duration-200',
    size === 'sm' ? 'px-75 py-25 text-caption4' : 'px-100 py-50 text-caption1',
    confidence === 'low' ? 'border-dashed border-ai-primary' : 'border-ai-border',
    animate && 'anim-chip',
    className,
  );
  if (pending) {
    return <span aria-label={t('intent.detecting')} role="status" className={cn('shimmer-ai inline-block h-300 w-800 rounded-full', className)} />;
  }
  const content = (
    <>
      <Icon icon={SparkleIcon} size={14} tone="ai" weight="fill" />
      <span>{label}</span>
      {confidence === 'low' ? <span aria-hidden="true">?</span> : null}
    </>
  );
  if (!corrections || corrections.length === 0) return <span className={chipClass}>{content}</span>;
  return (
    <Popover
      role="menu"
      label={menuLabel ?? t('intent.menuLabel')}
      panelClassName="w-max"
      trigger={(props) => (
        <button type="button" {...props} className={cn(chipClass, 'hover:bg-ai-surface-strong')}>
          {content}
        </button>
      )}
    >
      {(close) => (
        <>
          {corrections.map((option) => (
            <MenuItem
              key={option.label}
              onSelect={() => {
                close();
                void api.corrections.submit(option.payload).then(() => {
                  toast({ message: t('common.savedTraining') });
                  onCorrected?.(option);
                });
              }}
            >
              {option.label}
            </MenuItem>
          ))}
          <Text as="p" variant="caption5" tone="ai" className="px-100 pt-50 pb-25">
            {t('intent.footer')}
          </Text>
        </>
      )}
    </Popover>
  );
}

/* ------------------------------------------------------------------ Lead score badge */

const bucketIcon = { hot: FireIcon, warm: ThermometerIcon, cold: SnowflakeIcon } as const;
const bucketClass: Record<Bucket, string> = { hot: 'bg-lead-hot-subtle text-lead-hot', warm: 'bg-lead-warm-subtle text-lead-warm', cold: 'bg-lead-cold-subtle text-lead-cold' };

/** Always icon + word + number, never color alone. Hover or click shows the top 3 reasons. */
export function LeadScoreBadge({ score, size = 'sm', hideNumber }: { score: AIResult<LeadScore>; size?: 'sm' | 'md'; hideNumber?: boolean }) {
  const t = useT();
  const ctx = useDescribe();
  if (score.status === 'pending') return <span role="status" aria-label={t('score.pending')} className="shimmer-ai inline-block h-300 w-700 rounded-full" />;
  if (score.status === 'unavailable' || !score.value) {
    return (
      <span className="inline-flex items-center gap-50 rounded-full bg-surface-secondary-subtle px-75 py-25 text-caption3 text-text-secondary">
        <Icon icon={PauseCircleIcon} size={14} tone="secondary" />
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t('score.paused')}</span>
      </span>
    );
  }
  const { bucket, score: value } = score.value;
  const label = hideNumber ? t(`bucket.${bucket}`) : `${ctx.fmt.number(value)} · ${t(`bucket.${bucket}`)}`;
  const reasons = score.reasons ?? [];
  const badgeClass = cn('inline-flex items-center gap-50 rounded-full whitespace-nowrap', size === 'sm' ? 'px-75 py-25 text-caption3' : 'px-100 py-50 text-body4', bucketClass[bucket]);
  const iconEl = <Icon icon={bucketIcon[bucket]} size={14} tone={bucket} />;
  if (reasons.length === 0) {
    return (
      <span className={badgeClass} aria-label={t('score.aria', { score: ctx.fmt.number(value), bucket: t(`bucket.${bucket}`) })}>
        {iconEl}
        <span aria-hidden="true">{label}</span>
      </span>
    );
  }
  return (
    <Popover
      openOnHover
      label={t('score.topReasons')}
      panelClassName="w-max max-w-tooltip p-100"
      trigger={(props) => (
        <button type="button" {...props} aria-label={t('score.aria', { score: ctx.fmt.number(value), bucket: t(`bucket.${bucket}`) })} className={cn(badgeClass, 'hover:brightness-95')}>
          {iconEl}
          <span aria-hidden="true">{label}</span>
        </button>
      )}
    >
      <Text as="p" variant="caption3" tone="secondary" className="mb-50">
        {t('score.topReasons')}
      </Text>
      <ul className="flex flex-col gap-50">
        {reasons.slice(0, 3).map((reason) => (
          <li key={reason.code} className="flex items-start gap-50">
            <Icon icon={CheckCircleIcon} size={14} tone="success" className="mt-25" />
            <Text variant="caption4">{reasonText(ctx, reason)}</Text>
          </li>
        ))}
      </ul>
    </Popover>
  );
}

/** Score unavailable card body (frame 13). */
export function ScorePaused({ compact }: { compact?: boolean }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-100">
      <div className="flex items-center gap-100">
        <Text variant="heading3" tone="tertiary" aria-hidden="true">
          —
        </Text>
        <span className="inline-flex items-center gap-50 rounded-full bg-surface-secondary-subtle px-75 py-25 text-caption3 text-text-secondary">
          <Icon icon={PauseCircleIcon} size={14} tone="secondary" />
          {t('score.paused')}
        </span>
      </div>
      {compact ? null : (
        <Text variant="body6" tone="secondary">
          {t('score.pausedBody')}
        </Text>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Reason chip and suggested step */

export function ReasonChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-50 rounded-full bg-surface-secondary-subtle px-75 py-50 text-caption4 text-text-primary">
      <Icon icon={CheckCircleIcon} size={14} tone="success" />
      {children}
    </span>
  );
}

export function SuggestedStep({ children, label }: { children: ReactNode; label?: ReactNode }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-50 rounded-12 border border-ai-border bg-ai-surface px-200 py-100">
      <span className="inline-flex items-center gap-50">
        <Icon icon={SparkleIcon} size={14} tone="ai" weight="fill" />
        <Text variant="caption3" tone="ai">
          {label ?? t('ai.suggested')}
        </Text>
      </span>
      <Text variant="body2">{children}</Text>
    </div>
  );
}

/** Small "AI paused" banner shown at the top of screens when the ML service is down. */
export function AIUnavailableBanner() {
  const t = useT();
  return (
    <div role="status" className="flex items-center gap-75 rounded-12 border border-border-primary bg-surface-secondary-subtle px-200 py-100">
      <Icon icon={PauseCircleIcon} size={18} tone="secondary" />
      <Text variant="body5" tone="secondary">
        {t('ai.unavailable')}
      </Text>
    </div>
  );
}
