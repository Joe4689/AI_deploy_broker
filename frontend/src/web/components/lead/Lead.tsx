import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import { ArrowBendUpLeftIcon, CalendarCheckIcon, HourglassMediumIcon, TimerIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { stageKey } from '@/core/logic/leads';
import type { LeadSource, LeadStage } from '@/core/types';
import { sourceIcon, type Turn } from './leadUtils';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { Icon, type IconTone } from '../primitives/Icon';
import { Text, type TextTone } from '../primitives/Text';
import { Tag, type TagTone } from '../ui/Display';
import { Tooltip } from '../ui/Tooltip';

/* ------------------------------------------------------------------ Stage */

const stageTone: Record<LeadStage, TagTone> = { 1: 'neutral', 2: 'neutral', 3: 'neutral', 4: 'success', 5: 'info' };

/** Five dots that fill from the start edge. Always shown next to the stage word. */
export function StageProgress({ step, className }: { step: LeadStage; className?: string }) {
  const t = useT();
  const { fmt } = useLocale();
  return (
    <span role="img" aria-label={t('stage.stepOf', { step: fmt.number(step), total: fmt.number(5) })} className={cn('inline-flex items-center gap-25', className)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={cn('size-dot6 rounded-full', i <= step ? 'bg-icon-default' : 'bg-surface-tertiary')} />
      ))}
    </span>
  );
}

export function StageTag({ stage, withProgress = true }: { stage: LeadStage; withProgress?: boolean }) {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-75">
      <Tag tone={stageTone[stage]}>{t(`stage.${stageKey(stage)}`)}</Tag>
      {withProgress ? <StageProgress step={stage} /> : null}
    </span>
  );
}

/* ------------------------------------------------------------------ Fact */

interface FactProps {
  icon: PhosphorIcon;
  /** Full word shown in the tooltip ("Bedrooms"). */
  label: string;
  children: ReactNode;
  size?: 'sm' | 'md';
  tone?: TextTone;
  iconTone?: IconTone;
  className?: string;
}

/** Icon + value for facts with a universal meaning. Never for explanations. */
export function Fact({ icon, label, children, size = 'md', tone = 'secondary', iconTone = 'subtle', className }: FactProps) {
  return (
    <Tooltip content={label}>
      <button type="button" className={cn('inline-flex cursor-default items-center gap-50 rounded-4 whitespace-nowrap', className)}>
        <Icon icon={icon} size={14} tone={iconTone} />
        <span className="sr-only">{label}: </span>
        <Text variant={size === 'md' ? 'body6' : 'caption5'} tone={tone}>
          {children}
        </Text>
      </button>
    </Tooltip>
  );
}

export function Facts({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-x-100 gap-y-25', className)}>{children}</div>;
}


export function SourceIcon({ source }: { source: LeadSource }) {
  const t = useT();
  return (
    <Tooltip content={t(`source.${source}`)}>
      <button type="button" aria-label={t(`source.${source}`)} className="inline-flex cursor-default rounded-4">
        <Icon icon={sourceIcon[source]} size={14} tone="subtle" />
      </button>
    </Tooltip>
  );
}

/* ------------------------------------------------------------------ Turn icon (whose turn) */


const turnIcon: Record<Turn, { icon: PhosphorIcon; tone: IconTone; key: string }> = {
  yours: { icon: ArrowBendUpLeftIcon, tone: 'info', key: 'leads.legend.yourTurn' },
  yoursLate: { icon: ArrowBendUpLeftIcon, tone: 'warning', key: 'leads.legend.yourTurn' },
  lead: { icon: HourglassMediumIcon, tone: 'subtle', key: 'leads.legend.waitingLead' },
  scheduled: { icon: CalendarCheckIcon, tone: 'success', key: 'leads.legend.scheduled' },
  noFirstReply: { icon: TimerIcon, tone: 'warning', key: 'leads.legend.noFirstReply' },
};

export function TurnIcon({ turn }: { turn: Turn }) {
  const t = useT();
  const def = turnIcon[turn];
  return <Icon icon={def.icon} size={16} tone={def.tone} label={t(def.key)} />;
}

export function TurnLegend() {
  const t = useT();
  const items: Turn[] = ['yours', 'lead', 'scheduled', 'noFirstReply'];
  return (
    <ul aria-label={t('leads.legend.title')} className="flex flex-wrap items-center gap-200">
      {items.map((turn) => (
        <li key={turn} className="inline-flex items-center gap-50">
          <Icon icon={turnIcon[turn].icon} size={14} tone={turnIcon[turn].tone} />
          <Text variant="caption5" tone="secondary">
            {t(turnIcon[turn].key)}
          </Text>
        </li>
      ))}
    </ul>
  );
}

/** Colored dot for a bucket (inbox rows). Always paired with an accessible label. */
export function BucketDot({ bucket, label }: { bucket: 'hot' | 'warm' | 'cold' | null; label: string }) {
  if (!bucket) return null;
  return <span role="img" aria-label={label} className={cn('inline-block size-dot6 rounded-full', bucket === 'hot' ? 'bg-lead-hot' : bucket === 'warm' ? 'bg-lead-warm' : 'bg-lead-cold')} />;
}
