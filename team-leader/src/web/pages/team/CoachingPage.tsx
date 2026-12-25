import {
  ArrowRightIcon,
  CalendarCheckIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ClockIcon,
  FlagIcon,
  LockSimpleIcon,
  NotePencilIcon,
  PlusIcon,
  SparkleIcon,
  TargetIcon,
  TimerIcon,
  TrophyIcon,
} from '@phosphor-icons/react';
import { Fragment, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '@/core/api';
import { parse } from '@/core/logic/dates';
import type { CoachingReview } from '@/core/types';
import { usePreferences } from '../../app/PreferencesProvider';
import { LeadScoreBadge } from '../../components/ai/AI';
import { Bubble, MessageText, TimeMeta } from '../../components/chat/Bubbles';
import { SourceIcon } from '../../components/lead/Lead';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Chip, Toggle } from '../../components/ui/Controls';
import { Avatar, Card, EmptyState, ErrorState, PageHeader, Skeleton, Tag } from '../../components/ui/Display';
import { TextArea } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { useTeamAllLeads, useTeamBroker, useTeamReviews } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { projectName } from '../../lib/describe';
import { useDescribe } from '../../lib/useDescribe';
import { RoleGate } from '../../features/team/shared';
import { bpron, firstNameOf, useBrokerMap } from '../../features/team/teamUtils';

const reasonIcon = { prices_before_visit: SparkleIcon, slow_first_reply: FlagIcon, won_example: CheckCircleIcon } as const;
const reasonTone = { prices_before_visit: 'ai', slow_first_reply: 'secondary', won_example: 'success' } as const;
const pointIcon = [TargetIcon, CalendarCheckIcon, TimerIcon];

function ReviewList({ reviews, selectedId, onSelect }: { reviews: CoachingReview[]; selectedId: string | undefined; onSelect: (id: string) => void }) {
  const t = useT();
  const ctx = useDescribe();
  const brokers = useBrokerMap();
  const leads = useTeamAllLeads();
  const groups = [
    { key: 'toReview', items: reviews.filter((r) => r.status === 'to_review') },
    { key: 'reviewed', items: reviews.filter((r) => r.status === 'reviewed') },
  ] as const;
  return (
    <section className="rounded-16 border border-border-primary bg-surface-secondary flex flex-col">
      {groups.map((g) =>
        g.items.length ? (
          <section key={g.key} aria-labelledby={`rev-${g.key}`}>
            <div className="flex items-center gap-75 border-b border-border-primary px-200 py-200">
              <Text as="h2" id={`rev-${g.key}`} variant="title3">
                {t(`team.coaching.${g.key}`)}
              </Text>
              <Text variant="caption3" tone="tertiary">
                {ctx.fmt.number(g.items.length)}
              </Text>
            </div>
            <ul>
              {g.items.map((r) => {
                const broker = brokers[r.brokerId]?.broker;
                const lead = leads.data?.find((l) => l.id === r.leadId);
                const selected = r.id === selectedId;
                return (
                  <li key={r.id} className="border-b border-border-primary last:border-0">
                    <button
                      type="button"
                      aria-current={selected ? 'true' : undefined}
                      onClick={() => onSelect(r.id)}
                      className={cn('flex w-full items-start gap-100 px-200 py-200 text-start transition-colors duration-150', selected ? 'bg-surface-primary-selected' : 'hover:bg-surface-primary-hover')}
                    >
                      <Avatar name={broker?.name[ctx.lang] ?? ''} size="sm" />
                      <span className="flex min-w-0 flex-col gap-25">
                        <Text variant="title4">{broker?.name[ctx.lang]}</Text>
                        <Text variant="caption5" tone="tertiary">
                          {lead ? `${lead.name[ctx.lang]} · ${projectName(ctx, lead.projectId)}` : ''}
                        </Text>
                        <Text variant="caption4" tone={reasonTone[r.reason] === 'success' ? 'success' : reasonTone[r.reason] === 'ai' ? 'ai' : 'secondary'} className="inline-flex items-center gap-50">
                          <Icon icon={reasonIcon[r.reason]} size={14} tone={reasonTone[r.reason]} />
                          {t(`team.coaching.reason.${r.reason}`)}
                        </Text>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null,
      )}
    </section>
  );
}

function CommentCard({ author, text }: { author: string; text: string }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-50 rounded-12 border border-border-action-primary bg-surface-warning-subtle px-200 py-100">
      <Text variant="caption3" tone="secondary" className="inline-flex items-center gap-50">
        <Icon icon={NotePencilIcon} size={14} tone="action" />
        {t('team.coaching.commentBy', { name: author })}
      </Text>
      <Text as="p" variant="body5" dir="auto" className="text-start">
        {text}
      </Text>
    </div>
  );
}

function ChatReview({ review }: { review: CoachingReview }) {
  const t = useT();
  const ctx = useDescribe();
  const { user } = usePreferences();
  const brokers = useBrokerMap();
  const leads = useTeamAllLeads();
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const broker = brokers[review.brokerId]?.broker;
  const lead = leads.data?.find((l) => l.id === review.leadId);
  const me = firstNameOf(user.name[ctx.lang]);
  const first = review.messages[0];
  const last = review.messages.at(-1);

  const add = async () => {
    const v = comment.trim();
    if (!v || !last) return;
    setBusy(true);
    try {
      await api.team.addComment(review.id, last.id, v);
      setComment('');
      invalidate('team:reviews');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={lead?.name[ctx.lang]} className="rounded-16 border border-border-primary bg-surface-secondary flex min-w-0 flex-col gap-200">
      <div className="flex items-center gap-100 border-b border-border-primary px-200 py-200">
        <Avatar name={lead?.name[ctx.lang] ?? ''} size="sm" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-50">
            <Text variant="title4">{lead?.name[ctx.lang]}</Text>
            {lead ? <SourceIcon source={lead.source} /> : null}
          </span>
          <Text variant="caption5" tone="tertiary">
            {lead && broker ? `${broker.name[ctx.lang]} · ${projectName(ctx, lead.projectId)} · ${ctx.fmt.price(lead.budget.max)}` : ''}
          </Text>
        </span>
        {lead ? <LeadScoreBadge score={lead.score} /> : null}
      </div>
      <div className="mx-200 flex items-start gap-50 rounded-8 bg-surface-error-subtle px-100 py-75">
        <Icon icon={LockSimpleIcon} size={14} tone="error" className="mt-25" />
        <Text variant="caption3" tone="error">
          {broker ? t(`team.coaching.readOnly.${bpron(broker)}`, { name: firstNameOf(broker.name[ctx.lang]) }) : ''}
        </Text>
      </div>
      <div className="flex flex-col gap-100 px-200">
        {first ? (
          <span className="self-center rounded-full border border-border-primary bg-surface-secondary px-100 py-25">
            <Text variant="caption4" tone="secondary">
              {`${ctx.fmt.weekday(parse(first.sentAt), 'long')} ${ctx.fmt.dayMonth(parse(first.sentAt))}`}
            </Text>
          </span>
        ) : null}
        {review.messages.map((m) => (
          <Fragment key={m.id}>
            <Bubble direction={m.direction === 'in' ? 'in' : 'out'} meta={<TimeMeta message={m} />}>
              <MessageText>{m.body}</MessageText>
            </Bubble>
            {review.comments
              .filter((c) => c.afterMessageId === m.id)
              .map((c) => (
                <CommentCard key={c.id} author={me} text={c.text[ctx.lang]} />
              ))}
            {review.gapAfter?.messageId === m.id ? (
              <span className="self-center rounded-full border border-border-primary bg-surface-secondary px-100 py-25">
                <Text variant="caption4" tone="secondary" className="inline-flex items-center gap-50">
                  <Icon icon={ClockIcon} size={14} tone="secondary" />
                  {t('team.coaching.gap', { days: ctx.fmt.count(review.gapAfter.days, 'day') })}
                </Text>
              </span>
            ) : null}
          </Fragment>
        ))}
      </div>
      <form
        className="flex flex-col gap-75 border-t border-border-primary px-200 py-200"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <TextArea
          label={t('team.coaching.addComment')}
          rows={2}
          dir="auto"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder={broker ? t('team.coaching.commentPlaceholder', { name: firstNameOf(broker.name[ctx.lang]) }) : ''}
        />
        <Button size="sm" type="submit" icon={PlusIcon} loading={busy} disabled={!comment.trim()} className="self-end">
          {t('team.coaching.commentSave')}
        </Button>
      </form>
    </section>
  );
}

function Points({ review, onUse }: { review: CoachingReview; onUse: () => void }) {
  const t = useT();
  const ctx = useDescribe();
  if (!review.points.length) return null;
  return (
    <section aria-labelledby="points-title" className="flex flex-col gap-100 rounded-16 border border-ai-border bg-ai-surface p-200">
      <div className="flex items-center gap-75">
        <Icon icon={SparkleIcon} size={20} tone="ai" weight="duotone" />
        <Text as="h2" id="points-title" variant="title3" className="flex-1">
          {t('team.coaching.points')}
        </Text>
        <Icon icon={ChartBarIcon} size={16} tone="ai" weight="fill" label={t('team.broker.pattern.high')} />
      </div>
      <ul className="flex flex-col gap-100">
        {review.points.map((p, i) => (
          <li key={i} className="flex items-start gap-75">
            <Icon icon={pointIcon[i % pointIcon.length] ?? TargetIcon} size={16} tone="ai" className="mt-25" />
            <Text variant="body6">{p[ctx.lang]}</Text>
          </li>
        ))}
      </ul>
      {review.status === 'to_review' ? (
        <Button size="sm" icon={PlusIcon} className="self-start" onClick={onUse}>
          {t('team.coaching.usePoints')}
        </Button>
      ) : null}
    </section>
  );
}

function Feedback({ review, message, setMessage }: { review: CoachingReview; message: string; setMessage: (v: string) => void }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const brokers = useBrokerMap();
  const detail = useTeamBroker(review.brokerId);
  const broker = brokers[review.brokerId]?.broker;
  const name = broker ? firstNameOf(broker.name[ctx.lang]) : '';
  const [rating, setRating] = useState<'keep' | 'work_on'>(review.feedback?.rating ?? (review.reason === 'won_example' ? 'keep' : 'work_on'));
  const [addToOneOnOne, setAdd] = useState(review.feedback?.addToOneOnOne ?? true);
  const [busy, setBusy] = useState<'draft' | 'send' | null>(null);
  const [tried, setTried] = useState(false);
  const one = detail.data?.oneOnOne;
  const sent = review.feedback?.status === 'sent';

  const save = async (send: boolean) => {
    setTried(true);
    if (!message.trim()) return;
    setBusy(send ? 'send' : 'draft');
    try {
      await api.team.saveFeedback(review.id, { rating, message: message.trim(), addToOneOnOne: addToOneOnOne && Boolean(one) }, send);
      invalidate('team');
      toast({ message: send ? t('team.coaching.sent', { name }) : t('team.coaching.draftSaved') });
    } finally {
      setBusy(null);
    }
  };

  if (sent && review.feedback) {
    return (
      <Card className="flex flex-col gap-100">
        <span className="flex items-center gap-75">
          <Text as="h2" variant="title3" className="flex-1">
            {t('team.coaching.feedbackTo', { name })}
          </Text>
          <Tag tone="success" icon={<Icon icon={CheckCircleIcon} size={14} tone="success" />}>
            {t('team.coaching.reviewed')}
          </Tag>
        </span>
        <Text as="p" variant="body6" dir="auto" className="text-start">
          {review.feedback.message}
        </Text>
      </Card>
    );
  }
  return (
    <Card aria-labelledby="feedback-title" className="flex flex-col gap-200">
      <Text as="h2" id="feedback-title" variant="title3">
        {t('team.coaching.feedbackTo', { name })}
      </Text>
      <div className="flex flex-wrap gap-75" role="group" aria-label={t('team.coaching.feedbackTo', { name })}>
        <Chip variant="option" selected={rating === 'keep'} onClick={() => setRating('keep')} icon={<Icon icon={TrophyIcon} size={14} tone="inherit" />}>
          {t('team.coaching.keep')}
        </Chip>
        <Chip variant="option" selected={rating === 'work_on'} onClick={() => setRating('work_on')} icon={<Icon icon={TargetIcon} size={14} tone="inherit" />}>
          {t('team.coaching.workOn')}
        </Chip>
      </div>
      <TextArea
        label={t('team.coaching.messageLabel')}
        rows={5}
        dir="auto"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        error={tried && !message.trim() ? t('team.coaching.messageError') : undefined}
      />
      {one ? (
        <Toggle checked={addToOneOnOne} onChange={setAdd} label={t('team.coaching.addOneOnOne', { day: ctx.fmt.weekday(parse(one.at), 'long') })} />
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-100">
        <Button variant="tertiary" loading={busy === 'draft'} onClick={() => void save(false)}>
          {t('team.coaching.saveDraft')}
        </Button>
        <Button variant="primary" icon={ArrowRightIcon} iconDirectional loading={busy === 'send'} onClick={() => void save(true)}>
          {t('team.coaching.send', { name })}
        </Button>
      </div>
    </Card>
  );
}

function ReviewPanels({ review }: { review: CoachingReview }) {
  const ctx = useDescribe();
  const [message, setMessage] = useState(review.feedback?.message ?? review.suggestedFeedback?.[ctx.lang] ?? '');
  return (
    <>
      <div className="min-w-0 lg:col-span-2 xl:col-span-1">
        <ChatReview review={review} />
      </div>
      <div className="flex min-w-0 flex-col gap-200 lg:col-span-3 xl:col-span-1">
        <Points review={review} onUse={() => setMessage(review.points.map((p) => p[ctx.lang]).join('. ').concat('.'))} />
        <Feedback review={review} message={message} setMessage={setMessage} />
      </div>
    </>
  );
}

function Coaching() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const reviews = useTeamReviews();
  const list = reviews.data ?? [];
  const selected = list.find((r) => r.id === params.get('review')) ?? list.find((r) => r.status === 'to_review') ?? list[0];
  return (
    <>
      <PageHeader title={t('team.coaching.title')} subtitle={t('team.coaching.subtitle')} />
      {reviews.error ? (
        <ErrorState title={t('team.states.errorTitle')} body={t('team.states.errorBody')} onRetry={reviews.reload} />
      ) : reviews.loading ? (
        <div className="grid grid-cols-1 gap-300 lg:grid-cols-3">
          <Skeleton className="h-chart rounded-16" />
          <Skeleton className="h-chart rounded-16" />
          <Skeleton className="h-chart rounded-16" />
        </div>
      ) : !selected ? (
        <EmptyState icon={CheckCircleIcon} title={t('team.coaching.empty')} body={t('team.coaching.emptyBody')} />
      ) : (
        <div className="grid grid-cols-1 items-start gap-300 lg:grid-cols-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1.2fr)]">
          <ReviewList reviews={list} selectedId={selected.id} onSelect={(id) => setParams({ review: id }, { replace: true })} />
          <ReviewPanels key={selected.id} review={selected} />
        </div>
      )}
    </>
  );
}

export function CoachingPage() {
  return (
    <RoleGate>
      <Coaching />
    </RoleGate>
  );
}
