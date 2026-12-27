import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import { CheckCircleIcon, FireIcon, MinusCircleIcon, PauseCircleIcon, ProhibitIcon, SnowflakeIcon, SparkleIcon, ThermometerIcon, WarningCircleIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { confidenceLevel } from '@/core/format';
import { useToast } from '../ui/Toast';
import { api } from '@/core/api';
import type { CorrectionPayload, LeadScoreResult, Reason } from '@/core/types';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { reasonText, signedPoints } from '../../lib/describe';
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

const pillClass = 'inline-flex items-center gap-50 rounded-full whitespace-nowrap';
const pillSize = { sm: 'px-75 py-25 text-caption3', md: 'px-100 py-50 text-body4' } as const;

const bucketLook = {
  hot: { icon: FireIcon, className: 'bg-lead-hot-subtle text-lead-hot' },
  warm: { icon: ThermometerIcon, className: 'bg-lead-warm-subtle text-lead-warm' },
  cold: { icon: SnowflakeIcon, className: 'bg-lead-cold-subtle text-lead-cold' },
} as const;

const noteLook = {
  not_scored: { icon: MinusCircleIcon, className: 'bg-surface-secondary-subtle text-text-secondary' },
  no_messages: { icon: MinusCircleIcon, className: 'bg-surface-secondary-subtle text-text-secondary' },
  needs_review: { icon: WarningCircleIcon, className: 'bg-surface-warning-subtle text-text-warning' },
  do_not_contact: { icon: ProhibitIcon, className: 'bg-surface-error-subtle text-text-error' },
} as const;

/** Always icon + word + number, never color alone. Hover or click shows the top 3 reasons. */
export function LeadScoreBadge({ score, size = 'sm', hideNumber }: { score: LeadScoreResult; size?: 'sm' | 'md'; hideNumber?: boolean }) {
  const t = useT();
  const ctx = useDescribe();
  if (score.status === 'pending') return <span role="status" aria-label={t('score.pending')} className="shimmer-ai inline-block h-300 w-700 rounded-full" />;
  if (!score.note && !score.value) {
    return (
      <span className={cn(pillClass, pillSize.sm, 'bg-surface-secondary-subtle text-text-secondary')}>
        <Icon icon={PauseCircleIcon} size={14} tone="secondary" />
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t('score.paused')}</span>
      </span>
    );
  }
  let look: { icon: PhosphorIcon; className: string };
  let label: string;
  let ariaLabel: string;
  if (score.note || !score.value) {
    const note = score.note ?? 'not_scored';
    look = noteLook[note];
    label = t(`score.note.${note}.title`);
    ariaLabel = label;
  } else {
    const { bucket, score: value } = score.value;
    look = bucketLook[bucket];
    label = hideNumber ? t(`bucket.${bucket}`) : `${ctx.fmt.number(value)} · ${t(`bucket.${bucket}`)}`;
    ariaLabel = t('score.aria', { score: ctx.fmt.number(value), bucket: t(`bucket.${bucket}`) });
  }
  const badgeClass = cn(pillClass, pillSize[size], look.className);
  const content = (
    <>
      <Icon icon={look.icon} size={14} tone="inherit" />
      <span aria-hidden="true">{label}</span>
    </>
  );
  if (!score.reasons?.length) {
    return (
      <span role="img" className={badgeClass} aria-label={ariaLabel}>
        {content}
      </span>
    );
  }
  return (
    <Popover
      openOnHover
      label={t('score.topReasons')}
      panelClassName="w-max max-w-tooltip p-100"
      trigger={(props) => (
        <button type="button" {...props} aria-label={ariaLabel} className={cn(badgeClass, 'hover:brightness-95')}>
          {content}
        </button>
      )}
    >
      <Text as="p" variant="caption3" tone="secondary" className="mb-50">
        {t('score.topReasons')}
      </Text>
      <ScoreReasons reasons={score.reasons} />
    </Popover>
  );
}

/** Why a lead has no score to show. */
export function ScoreNoteCard({ score }: { score: LeadScoreResult }) {
  const t = useT();
  const text = score.note ? `score.note.${score.note}` : null;
  return (
    <div className="flex flex-col gap-100">
      <span className="w-fit">
        <LeadScoreBadge score={score} size="md" />
      </span>
      <Text variant="body6" tone="secondary">
        {t(text ? `${text}.body` : 'score.pausedBody')}
      </Text>
      {score.reasons?.length ? <ScoreReasons reasons={score.reasons} /> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Reasons and suggested step */

function ReasonContent({ reason }: { reason: Reason }) {
  const ctx = useDescribe();
  const { points } = reason;
  const isGood = points === undefined || points > 0;
  return (
    <>
      <Icon icon={isGood ? CheckCircleIcon : MinusCircleIcon} size={14} tone={isGood ? 'success' : 'warning'} className="mt-25" />
      <span>{reasonText(ctx, reason)}</span>
      {points ? <span className="tabular text-text-secondary">{signedPoints(ctx, points)}</span> : null}
    </>
  );
}

/** The top 3 reasons, with their points when the score rules gave them. */
export function ScoreReasons({ reasons, className = 'text-caption4' }: { reasons: Reason[]; className?: string }) {
  return (
    <ul className={cn('flex flex-col gap-50 text-text-primary', className)}>
      {reasons.slice(0, 3).map((reason, i) => (
        <li key={i} className="flex items-start gap-50">
          <ReasonContent reason={reason} />
        </li>
      ))}
    </ul>
  );
}

export function ReasonChip({ reason }: { reason: Reason }) {
  return (
    <span className="inline-flex items-center gap-50 rounded-full bg-surface-secondary-subtle px-75 py-50 text-caption4 text-text-primary">
      <ReasonContent reason={reason} />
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
