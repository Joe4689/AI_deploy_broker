import {
  ArrowCounterClockwiseIcon,
  BedIcon,
  BuildingsIcon,
  CalendarCheckIcon,
  CheckIcon,
  ChecksIcon,
  KeyIcon,
  MapPinIcon,
  MoneyIcon,
  NotePencilIcon,
  PauseIcon,
  PlayIcon,
  RulerIcon,
  SparkleIcon,
  TagIcon,
  ThumbsUpIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, isMockApi } from '@/core/api';
import { parse } from '@/core/logic/dates';
import type { IntentCode, Lead, Match, Message, Project, ReactionKind, Unit } from '@/core/types';
import { invalidate } from '../../hooks/useResource';
import { keys } from '../../data/hooks';
import { pron, useLocale, useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { firstName, intentLabel, slotValueText, type DescribeCtx } from '../../lib/describe';
import { useDescribe } from '../../lib/useDescribe';
import { AIChip, Confidence, type CorrectionOption } from '../ai/AI';
import { Bidi } from '../primitives/Bidi';
import { Icon } from '../primitives/Icon';
import { Text } from '../primitives/Text';
import { Fact, Facts } from '../lead/Lead';
import { Button } from '../ui/Button';
import { MenuItem, Popover } from '../ui/Popover';
import { useToast } from '../ui/Toast';

const INTENTS: IntentCode[] = ['visit_request', 'price_objection', 'payment_plan_question', 'unit_interest', 'budget', 'delivery'];

/* ------------------------------------------------------------------ Status */

export function MessageStatusView({ message, onRetry }: { message: Message; onRetry?: () => void }) {
  const t = useT();
  if (message.status === 'failed') {
    return (
      <button type="button" onClick={onRetry} className="inline-flex items-center gap-25 rounded-4 text-caption4 text-text-error hover:underline">
        <Icon icon={WarningCircleIcon} size={14} tone="error" />
        {t('chat.status.failed')}
      </button>
    );
  }
  const icon = message.status === 'sent' ? CheckIcon : ChecksIcon;
  return <Icon icon={icon} size={14} tone={message.status === 'read' ? 'info' : 'subtle'} label={t(`chat.status.${message.status}`)} />;
}

/* ------------------------------------------------------------------ Bubble shell */

export function Bubble({ direction, children, meta, className }: { direction: 'in' | 'out'; children: ReactNode; meta: ReactNode; className?: string }) {
  return (
    <div className={cn('flex w-full', direction === 'in' ? 'justify-start' : 'justify-end')}>
      <div
        className={cn(
          'flex max-w-[78%] flex-col gap-50 px-200 py-100',
          direction === 'in'
            ? 'rounded-16 rounded-ss-4 border border-border-primary bg-chat-bubble-in'
            : 'rounded-16 rounded-se-4 bg-chat-bubble-out text-chat-text-out',
          className,
        )}
      >
        {children}
        <div className="flex items-center justify-end gap-50">{meta}</div>
      </div>
    </div>
  );
}

export function TimeMeta({ message, onRetry }: { message: Message; onRetry?: () => void }) {
  const { fmt } = useLocale();
  return (
    <>
      <Text variant="caption5" tone="tertiary">
        {fmt.time(parse(message.sentAt))}
      </Text>
      {message.direction === 'out' ? <MessageStatusView message={message} onRetry={onRetry} /> : null}
    </>
  );
}

/** Customer text exactly as written; direction follows the content (Arabic, English, Arabizi). */
export function MessageText({ children, className }: { children: string; className?: string }) {
  return (
    <Text as="p" variant="body3" dir="auto" className={cn('text-start whitespace-pre-line break-words', className)}>
      {children}
    </Text>
  );
}

/* ------------------------------------------------------------------ Intent chips */

export function IntentChips({ message, ctx }: { message: Message; ctx: DescribeCtx }) {
  const t = useT();
  const result = message.intents;
  if (!result || message.direction !== 'in') return null;
  if (result.status === 'pending') return <AIChip label="" pending />;
  if (result.status === 'unavailable') return null;
  const list = result.value ?? [];
  if (list.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-50">
      {list.map((intent) => {
        const low = result.status === 'low_confidence' || intent.confidence < 0.75;
        const corrections: CorrectionOption[] = [
          ...INTENTS.filter((c) => c !== intent.code && c !== 'budget' && c !== 'unit_interest' && c !== 'delivery').map((code) => ({
            label: t('intent.correctTo', { label: t(`intent.${code}`, { value: '' }) }),
            payload: { target: 'intent' as const, messageId: message.id, intent: intent.code, correctTo: code },
          })),
          { label: t('intent.notIntent'), payload: { target: 'intent' as const, messageId: message.id, intent: intent.code, correctTo: null } },
        ];
        return (
          <AIChip
            key={intent.code}
            label={low ? t('ai.check', { value: intentLabel(ctx, intent) }) : intentLabel(ctx, intent)}
            confidence={low ? 'low' : 'high'}
            corrections={corrections}
            onCorrected={() => invalidate(keys.messages(message.leadId))}
          />
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ Voice note */

/** Plays the sound. In the mock, which has none, only the progress moves. */
function useVoicePlayer(message: Message) {
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const duration = message.voice?.durationSec ?? 0;

  useEffect(
    () => () => {
      audio.current?.pause();
      if (audio.current) URL.revokeObjectURL(audio.current.src);
      audio.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!playing || !isMockApi) return;
    const timer = window.setInterval(() => {
      setProgress((p) => {
        const next = p + 0.25 / Math.max(1, duration);
        if (next < 1) return next;
        setPlaying(false);
        return 0;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [playing, duration]);

  const load = async () => {
    const element = new Audio(URL.createObjectURL(await api.messages.voice(message.leadId, message.id)));
    element.onplay = () => setPlaying(true);
    element.onpause = () => setPlaying(false);
    element.onended = () => setProgress(0);
    element.ontimeupdate = () => setProgress(Math.min(1, element.currentTime / Math.max(1, duration)));
    audio.current = element;
    return element;
  };

  const toggle = async () => {
    if (isMockApi) return setPlaying((p) => !p);
    if (playing) return audio.current?.pause();
    setLoading(true);
    setFailed(false);
    try {
      await (audio.current ?? (await load())).play();
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  return { playing, loading, progress, failed, toggle };
}

export function VoiceNote({ message, ctx }: { message: Message; ctx: DescribeCtx }) {
  const t = useT();
  const toast = useToast();
  const { playing, loading, progress, failed: cannotPlay, toggle } = useVoicePlayer(message);
  const duration = message.voice?.durationSec ?? 0;
  const audio = message.voice?.audio ?? 'saved';

  const transcript = message.transcript;
  const failed = transcript?.status === 'unavailable';
  const pending = transcript?.status === 'pending';
  const low = transcript?.status === 'low_confidence' || (transcript?.confidence ?? 1) < 0.75;
  const bars = message.voice?.waveform ?? [];
  const durationLabel = ctx.fmt.clock(duration);

  return (
    <div className="flex w-card max-w-full flex-col gap-100">
      <div className="flex items-center gap-100">
        <button
          type="button"
          aria-label={playing ? t('chat.voice.pause') : t('chat.voice.play')}
          onClick={() => void toggle()}
          disabled={audio !== 'saved' || loading}
          className="inline-flex size-avatar-sm shrink-0 items-center justify-center rounded-full bg-action-primary text-icon-inverted hover:bg-action-primary-hover disabled:bg-action-primary-disabled"
        >
          <Icon icon={playing ? PauseIcon : PlayIcon} size={16} tone="inverted" weight="fill" />
        </button>
        <span aria-hidden="true" className="flex h-300 flex-1 items-center gap-25" dir="ltr">
          {bars.length === 0 ? (
            <span className="h-50 w-full overflow-hidden rounded-full bg-border-primary">
              <span className="block h-full rounded-full bg-action-primary" style={{ width: `${Math.round(progress * 100)}%` }} />
            </span>
          ) : null}
          {bars.map((h, i) => (
            <span key={i} className={cn('w-bar3 rounded-full', i / bars.length < progress ? 'bg-action-primary' : 'bg-icon-subtle')} style={{ height: `${Math.round(h * 100)}%` }} />
          ))}
        </span>
        <Text variant="caption5" tone="secondary" className="tabular">
          {message.voice?.noisy ? t('chat.voice.noisy', { duration: durationLabel }) : durationLabel}
        </Text>
      </div>
      {audio !== 'saved' || cannotPlay ? (
        <Text variant="caption2" tone="secondary" role="status">
          {audio === 'saving' ? t('chat.voice.saving') : audio === 'failed' ? t('chat.voice.notSaved') : t('chat.voice.cannotPlay')}
        </Text>
      ) : null}
      {message.voice?.notTranscribed ? (
        <Text variant="caption2" tone="tertiary">
          {t('chat.voice.notTranscribed')}
        </Text>
      ) : failed ? (
        <div className="flex flex-col items-start gap-75">
          <div className="flex w-full items-center gap-50 rounded-8 bg-surface-warning-subtle px-100 py-75">
            <Icon icon={WarningCircleIcon} size={16} tone="warning" />
            <Text variant="caption2" tone="warning">
              {isMockApi ? t('chat.voice.failed') : t('chat.voice.failedListen')}
            </Text>
          </div>
          {isMockApi ? <Popover
            role="menu"
            label={t('chat.voice.tagManually')}
            trigger={(props) => (
              <Button {...props} size="sm" icon={NotePencilIcon}>
                {t('chat.voice.tagManually')}
              </Button>
            )}
          >
            {(close) =>
              INTENTS.filter((c) => c !== 'unit_interest' && c !== 'budget' && c !== 'delivery').map((code) => (
                <MenuItem
                  key={code}
                  onSelect={() => {
                    close();
                    void api.corrections.submit({ target: 'intent', messageId: message.id, intent: code, correctTo: code }).then(() => {
                      toast({ message: t('common.savedTraining') });
                      invalidate(keys.messages(message.leadId));
                    });
                  }}
                >
                  {t(`intent.${code}`, { value: '' })}
                </MenuItem>
              ))
            }
          </Popover> : null}
        </div>
      ) : pending ? (
        <div role="status" className="flex flex-col gap-50 rounded-8 bg-ai-surface px-100 py-75">
          <span className="inline-flex items-center gap-50">
            <Icon icon={SparkleIcon} size={14} tone="ai" weight="fill" />
            <Text variant="caption3" tone="ai">
              {t('chat.voice.transcribing')}
            </Text>
          </span>
          <span className="shimmer-ai block h-100 w-full rounded-4" />
          <span className="shimmer-ai block h-100 w-2/3 rounded-4" />
        </div>
      ) : transcript?.value ? (
        <div className={cn('flex flex-col gap-50 rounded-8 bg-ai-surface px-100 py-75', low && 'border border-dashed border-ai-primary')}>
          <span className="inline-flex items-center gap-50">
            <Icon icon={SparkleIcon} size={14} tone="ai" weight="fill" />
            <Text variant="caption3" tone="ai">
              {low ? t('chat.voice.low') : t('chat.voice.transcript')}
            </Text>
            {transcript.confidence !== undefined ? <Confidence value={transcript.confidence} /> : null}
          </span>
          <MessageText>{transcript.value}</MessageText>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ AI profile update line */

export function AIUpdateLine({ message, lead, ctx }: { message: Message; lead: Lead; ctx: DescribeCtx }) {
  const t = useT();
  const toast = useToast();
  const update = message.profileUpdate;
  if (!update) return null;
  const p = pron(lead.gender);
  const items: string[] = [];
  for (const key of update.slots) {
    const value = lead.slots[key]?.value;
    if (key === 'budget' && value) items.push(t('chat.aiUpdate.budget', { value: slotValueText(ctx, value) }));
  }
  if (update.intents.includes('visit_request')) items.push(t(`chat.aiUpdate.visit.${p}`));

  const revert = (action: 'undo' | 'wrong') => {
    const run = action === 'undo' ? api.messages.revertProfileUpdate(message.id) : api.corrections.submit({ target: 'profile_update', messageId: message.id, action: 'wrong' }).then(() => api.messages.revertProfileUpdate(message.id));
    void run.then(() => {
      toast({ message: t('chat.aiUpdate.undone') });
      invalidate(keys.messages(lead.id), keys.lead(lead.id), keys.matches(lead.id));
    });
  };

  if (update.reverted) {
    return (
      <div className="anim-fade flex items-center gap-75 rounded-12 border border-border-primary px-200 py-75">
        <Icon icon={SparkleIcon} size={14} tone="subtle" />
        <Text variant="caption2" tone="tertiary">
          {t('chat.aiUpdate.reverted')}
        </Text>
      </div>
    );
  }
  return (
    <div className="anim-chip flex flex-wrap items-center gap-100 rounded-12 border border-ai-border bg-ai-surface px-200 py-100">
      <Icon icon={SparkleIcon} size={16} tone="ai" weight="fill" />
      <Text variant="body6" className="min-w-0 flex-1">
        {t(`chat.aiUpdate.${p}`, { items: items.join(' · ') })}
      </Text>
      <span className="flex items-center gap-50 border-s border-ai-border ps-100">
        <Popover
          role="menu"
          align="end"
          label={t('chat.aiUpdate.wrong')}
          trigger={(props) => (
            <Button {...props} variant="tertiary" size="sm" icon={XIcon}>
              {t('chat.aiUpdate.wrong')}
            </Button>
          )}
        >
          {(close) => (
            <>
              {items.map((item) => (
                <MenuItem
                  key={item}
                  onSelect={() => {
                    close();
                    revert('wrong');
                  }}
                >
                  {t('intent.correctTo', { label: t('intent.notIntent') })} · {item}
                </MenuItem>
              ))}
              <Text as="p" variant="caption5" tone="ai" className="px-100 pt-50 pb-25">
                {t('intent.footer')}
              </Text>
            </>
          )}
        </Popover>
        <Button variant="tertiary" size="sm" icon={ArrowCounterClockwiseIcon} onClick={() => revert('undo')}>
          {t('chat.aiUpdate.undo')}
        </Button>
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ Property card with reactions */

const reactionIcon: Record<ReactionKind, typeof ThumbsUpIcon> = { liked: ThumbsUpIcon, wrong_area: MapPinIcon, wants_visit: CalendarCheckIcon, too_expensive: MoneyIcon };
const REACTIONS: ReactionKind[] = ['liked', 'wrong_area', 'wants_visit', 'too_expensive'];

export function UnitFacts({ unit, size = 'sm', withPrice = true }: { unit: Unit; size?: 'sm' | 'md'; withPrice?: boolean }) {
  const t = useT();
  const { fmt } = useLocale();
  return (
    <Facts>
      <Fact icon={BedIcon} label={t('fact.bedrooms')} size={size}>
        {fmt.number(unit.bedrooms)}
      </Fact>
      <Fact icon={RulerIcon} label={t('fact.area')} size={size}>
        {fmt.area(unit.areaSqm)}
      </Fact>
      <Fact icon={KeyIcon} label={t('fact.delivery')} size={size}>
        {unit.delivery ? fmt.year(unit.delivery) : t('properties.ready')}
      </Fact>
      {withPrice ? (
        <Fact icon={TagIcon} label={t('fact.price')} size={size}>
          <Bidi>{fmt.price(unit.price)}</Bidi>
        </Fact>
      ) : null}
    </Facts>
  );
}

export function PropertyMessage({ unit, project, lead, match }: { unit: Unit; project: Project; lead: Lead; match: Match | undefined }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const setReaction = (kind: ReactionKind) => {
    void api.matches.setReaction(lead.id, unit.id, kind, true).then(() => {
      toast({ message: t('chat.property.saved') });
      invalidate(keys.matches(lead.id));
    });
  };
  const female = lead.gender === 'female';
  const reactionLabel = (kind: ReactionKind) => {
    const base = t(`chat.reaction.${kind}`);
    if (!female || ctx.lang !== 'ar') return base;
    return kind === 'liked' ? 'عجبها' : kind === 'wants_visit' ? 'عايزة تعاين' : base;
  };
  return (
    <div className="flex w-full max-w-modal flex-col gap-100 rounded-12 border border-border-primary bg-surface-secondary p-200">
      <span className="flex items-center gap-75">
        <Icon icon={BuildingsIcon} size={18} tone="default" />
        <Text variant="title4">
          {project.name[ctx.lang]} · {project.location[ctx.lang]}
        </Text>
      </span>
      <UnitFacts unit={unit} />
      <div className="flex flex-col gap-75 border-t border-border-primary pt-100">
        <Text variant="caption4" tone="secondary">
          {t('chat.property.reaction', { name: firstName(ctx, lead) })}
        </Text>
        <div className="flex flex-wrap gap-50">
          {REACTIONS.map((kind) => {
            const confirmed = match?.reaction?.kind === kind;
            const suggested = match?.suggestion?.kind === kind && !confirmed;
            if (suggested) {
              return (
                <button
                  key={kind}
                  type="button"
                  aria-label={t('chat.property.confirm', { label: reactionLabel(kind) })}
                  onClick={() => setReaction(kind)}
                  className="anim-chip inline-flex items-center gap-50 rounded-full border border-dashed border-ai-primary bg-ai-surface px-100 py-50 text-caption4 text-ai-primary hover:bg-ai-surface-strong"
                >
                  <Icon icon={reactionIcon[kind]} size={14} tone="ai" />
                  {t('chat.property.suggested', { label: reactionLabel(kind) })}
                </button>
              );
            }
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={confirmed}
                onClick={() => setReaction(kind)}
                className={cn(
                  'inline-flex items-center gap-50 rounded-full px-100 py-50 text-caption4 transition-colors duration-200',
                  confirmed ? 'bg-surface-primary-selected text-text-info' : 'bg-surface-secondary-subtle text-text-secondary hover:bg-surface-primary-hover',
                )}
              >
                <Icon icon={reactionIcon[kind]} size={14} tone={confirmed ? 'info' : 'secondary'} />
                {reactionLabel(kind)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

