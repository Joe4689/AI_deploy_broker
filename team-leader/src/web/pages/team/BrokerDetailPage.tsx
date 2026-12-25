import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CalendarCheckIcon,
  CalendarPlusIcon,
  ChartBarIcon,
  ChatCircleIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  HandshakeIcon,
  NotePencilIcon,
  PhoneIcon,
  PlusIcon,
  SparkleIcon,
  TargetIcon,
  UsersThreeIcon,
  WarningCircleIcon,
  WhatsappLogoIcon,
} from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api } from '@/core/api';
import { translate } from '@/core/i18n';
import { parse } from '@/core/logic/dates';
import { stageKey } from '@/core/logic/leads';
import { STAGES, type BrokerDetail, type Lead } from '@/core/types';
import { LeadScoreBadge } from '../../components/ai/AI';
import { StageTag } from '../../components/lead/Lead';
import { DirIcon, Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button, LinkButton } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Controls';
import { Avatar, Card, EmptyState, ErrorState, Skeleton, Tag } from '../../components/ui/Display';
import { Tabs } from '../../components/ui/Tabs';
import { useToast } from '../../components/ui/Toast';
import { useTeamBroker, useTeamLeads, useTeamReviews } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { projectName } from '../../lib/describe';
import { useDescribe } from '../../lib/useDescribe';
import { useTeamOverlays } from '../../features/team/TeamOverlays';
import { MiniBar, RoleGate, StatusTag } from '../../features/team/shared';
import { bpron, firstNameOf } from '../../features/team/teamUtils';

type Tab = 'overview' | 'leads' | 'chats' | 'notes';
const TABS: Tab[] = ['overview', 'leads', 'chats', 'notes'];

function Metric({ icon, value, label, compare, good }: { icon: PhosphorIcon; value: string; label: string; compare: string; good: boolean | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-100 rounded-16 border border-border-primary bg-surface-secondary p-200">
      <Icon icon={icon} size={20} tone="action" />
      <span className="flex flex-col">
        <Text variant="heading5">{value}</Text>
        <Text variant="title5">{label}</Text>
      </span>
      <Text variant="caption5" tone={good === false ? 'warning' : 'tertiary'} className="inline-flex items-center gap-50">
        <Icon icon={good ? CheckIcon : ArrowRightIcon} size={14} tone={good === false ? 'warning' : 'subtle'} className={good ? '' : 'rtl:-scale-x-100'} />
        {compare}
      </Text>
    </div>
  );
}

function Metrics({ d }: { d: BrokerDetail }) {
  const t = useT();
  const ctx = useDescribe();
  const { stats, team } = d;
  const ratio = (v: { deals: number; visits: number }) => (v.visits ? v.deals / v.visits : 0);
  return (
    <div className="grid grid-cols-1 gap-200 sm:grid-cols-2 lg:grid-cols-5">
      <Metric
        icon={ClockIcon}
        value={ctx.fmt.minutes(stats.firstReplyMin)}
        label={t('team.broker.metric.firstReply')}
        compare={t('team.broker.metric.firstReplyCmp', { value: ctx.fmt.minutes(team.firstReplyMin) })}
        good={stats.firstReplyMin <= team.firstReplyMin}
      />
      <Metric icon={UsersThreeIcon} value={ctx.fmt.number(stats.active)} label={t('team.broker.metric.active')} compare={t('team.broker.metric.teamAvg', { value: ctx.fmt.number(team.activeAvg) })} good={null} />
      <Metric
        icon={WarningCircleIcon}
        value={ctx.fmt.number(stats.stale)}
        label={t('team.broker.metric.stale', { days: ctx.fmt.number(4) })}
        compare={t('team.broker.metric.teamAvg', { value: ctx.fmt.number(team.staleAvg) })}
        good={stats.stale <= team.staleAvg}
      />
      <Metric
        icon={CalendarCheckIcon}
        value={t('team.broker.metric.visitsValue', { deals: ctx.fmt.number(stats.visitsToDeals.deals), visits: ctx.fmt.number(stats.visitsToDeals.visits) })}
        label={t('team.broker.metric.visits')}
        compare={t('team.broker.metric.visitsCmp', { deals: ctx.fmt.number(team.visitsToDeals.deals), visits: ctx.fmt.number(team.visitsToDeals.visits) })}
        good={ratio(stats.visitsToDeals) >= ratio(team.visitsToDeals)}
      />
      <Metric
        icon={TargetIcon}
        value={t('team.today.brokers.q4', { done: ctx.fmt.number(stats.q4Done), total: ctx.fmt.number(stats.q4Target) })}
        label={t('team.broker.metric.q4')}
        compare={t('team.broker.metric.q4Cmp', { value: stats.projected.min === stats.projected.max ? ctx.fmt.number(stats.projected.max) : t('team.targets.range', { min: ctx.fmt.number(stats.projected.min), max: ctx.fmt.number(stats.projected.max) }) })}
        good={stats.projected.max >= stats.q4Target}
      />
    </div>
  );
}

function PatternCard({ d, reviewId }: { d: BrokerDetail; reviewId?: string }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const g = bpron(d.broker);
  const p = d.pattern;
  const agendaText = { en: translate('en', 'team.broker.pattern.agendaText'), ar: translate('ar', 'team.broker.pattern.agendaText') };
  const added = Boolean(d.oneOnOne?.agenda.some((a) => a.text.en === agendaText.en));
  const add = async () => {
    await api.team.addAgendaItem(d.broker.id, agendaText);
    invalidate('team');
    toast({ message: t('team.broker.pattern.added') });
  };
  if (!p) {
    return (
      <Card className="flex items-center gap-100">
        <Icon icon={SparkleIcon} size={20} tone="subtle" />
        <Text variant="body6" tone="secondary">
          {t('team.broker.pattern.none')}
        </Text>
      </Card>
    );
  }
  return (
    <section aria-labelledby="pattern-title" className="flex flex-col gap-200 rounded-16 border border-ai-border bg-ai-surface p-300">
      <div className="flex flex-wrap items-center gap-75">
        <Icon icon={SparkleIcon} size={20} tone="ai" weight="duotone" />
        <Text as="h2" id="pattern-title" variant="title2" className="flex-1">
          {t(`team.broker.pattern.title.${g}`)}
        </Text>
        {p.confidence >= 0.8 ? (
          <Text variant="caption3" tone="ai" className="inline-flex items-center gap-50">
            <Icon icon={ChartBarIcon} size={16} tone="ai" weight="fill" />
            {t('team.broker.pattern.high')}
          </Text>
        ) : null}
      </div>
      <Text as="p" variant="body4">
        {p.text[ctx.lang]}
      </Text>
      <ul className="flex flex-wrap gap-75">
        {p.evidence.map((e) => (
          <li key={e.leadId}>
            <Link to={`/leads/${e.leadId}`} className="inline-flex items-center gap-50 rounded-full border border-border-primary bg-surface-secondary px-100 py-25 text-caption3 text-text-primary hover:bg-surface-primary-hover">
              <Icon icon={ChatCircleIcon} size={14} tone="secondary" />
              {e.name[ctx.lang]} · {projectName(ctx, e.projectId)}
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-100">
        <Button size="sm" variant="primary" icon={added ? CheckIcon : PlusIcon} disabled={added || !d.oneOnOne} onClick={() => void add()}>
          {added ? t('team.broker.pattern.added') : t('team.broker.pattern.addAgenda')}
        </Button>
        <LinkButton size="sm" to={reviewId ? `/team/coaching?review=${reviewId}` : '/team/coaching'} icon={ChatCircleIcon}>
          {t('team.broker.pattern.openChat')}
        </LinkButton>
        <span className="flex-1" />
        <Text variant="caption5" tone="tertiary" className="inline-flex items-center gap-50">
          <Icon icon={p.reviewedAt ? CheckCircleIcon : ClockIcon} size={14} tone={p.reviewedAt ? 'success' : 'subtle'} />
          {p.reviewedAt ? t(`team.broker.pattern.reviewed.${g}`, { name: firstNameOf(d.broker.name[ctx.lang]), date: ctx.fmt.dayMonth(parse(p.reviewedAt)) }) : t('team.broker.pattern.notReviewed')}
        </Text>
      </div>
    </section>
  );
}

function Pipeline({ d, leads }: { d: BrokerDetail; leads: Lead[] }) {
  const t = useT();
  const ctx = useDescribe();
  const counts = STAGES.map((s) => ({ stage: s, count: d.stats.pipeline[s] }));
  const max = Math.max(1, ...counts.map((c) => c.count));
  const stuck = counts.reduce((a, b) => (b.count > a.count ? b : a), counts[0] ?? { stage: STAGES[0], count: 0 });
  const prices = leads.filter((l) => stageKey(l.stage) === stuck.stage && l.waiting.kind === 'quiet_after_prices').length;
  return (
    <Card aria-labelledby="pipeline-title" className="flex flex-col gap-200">
      <div className="flex flex-wrap items-baseline gap-100">
        <Text as="h2" id="pipeline-title" variant="title2" className="flex-1">
          {t(`team.broker.pipeline.title.${bpron(d.broker)}`)}
        </Text>
        <Text variant="body6" tone="secondary">
          {t('team.broker.pipeline.summary', { count: ctx.fmt.number(d.stats.active), value: ctx.fmt.price(d.stats.potential) })}
        </Text>
      </div>
      <dl className="flex flex-col gap-100">
        {counts.map((c) => (
          <div key={c.stage} className="flex items-center gap-200">
            <dt className="w-label-col shrink-0">
              <Text variant="body6" tone="secondary">
                {t(`stage.${c.stage}`)}
              </Text>
            </dt>
            <dd className="flex flex-1 items-center gap-200">
              <MiniBar value={c.count} max={max} fill={c.stage === stuck.stage && prices > 0 ? 'bg-action-warning' : 'bg-action-primary'} className="h-100" />
              <Text variant="title4" className="w-200 text-end tabular">
                {ctx.fmt.number(c.count)}
              </Text>
            </dd>
          </div>
        ))}
      </dl>
      {prices > 0 ? (
        <Text variant="caption4" tone="warning" className="inline-flex items-center gap-50">
          <Icon icon={WarningCircleIcon} size={14} tone="warning" />
          {t('team.broker.pipeline.note', { stuck: ctx.fmt.number(stuck.count), stage: t(`stage.${stuck.stage}`), prices: ctx.fmt.number(prices) })}
        </Text>
      ) : null}
    </Card>
  );
}

function ThisWeek({ d }: { d: BrokerDetail }) {
  const t = useT();
  const ctx = useDescribe();
  const rows: { icon: PhosphorIcon; key: keyof BrokerDetail['stats']['week'] }[] = [
    { icon: PhoneIcon, key: 'calls' },
    { icon: WhatsappLogoIcon, key: 'replies' },
    { icon: CalendarCheckIcon, key: 'visits' },
    { icon: NotePencilIcon, key: 'notes' },
  ];
  return (
    <Card aria-labelledby="week-title" className="flex flex-col gap-200">
      <Text as="h2" id="week-title" variant="title2">
        {t('team.broker.week.title')}
      </Text>
      <dl className="flex flex-col gap-100">
        {rows.map((r) => (
          <div key={r.key} className="flex items-center gap-75">
            <Icon icon={r.icon} size={18} tone="secondary" />
            <dt className="flex-1">
              <Text variant="body6" tone="secondary">
                {t(`team.broker.week.${r.key}`)}
              </Text>
            </dt>
            <dd>
              <Text variant="title4">{ctx.fmt.number(d.stats.week[r.key])}</Text>
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function OneOnOneCard({ d }: { d: BrokerDetail }) {
  const t = useT();
  const ctx = useDescribe();
  const { openPlan } = useTeamOverlays();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (adding) inputRef.current?.focus();
  }, [adding]);
  const one = d.oneOnOne;
  const toggle = async (id: string) => {
    await api.team.toggleAgendaItem(d.broker.id, id);
    invalidate('team');
  };
  const add = async () => {
    const v = text.trim();
    if (!v) return;
    await api.team.addAgendaItem(d.broker.id, { en: v, ar: v });
    setText('');
    setAdding(false);
    invalidate('team');
  };
  const at = one ? parse(one.at) : null;
  return (
    <Card aria-labelledby="one-title" className="flex flex-col gap-200">
      <div className="flex items-start gap-100">
        <span className="inline-flex size-avatar-sm shrink-0 items-center justify-center rounded-8 bg-surface-primary-selected">
          <Icon icon={HandshakeIcon} size={16} tone="action" />
        </span>
        <span className="flex flex-col gap-25">
          <Text as="h2" id="one-title" variant="title2">
            {t('team.broker.oneOnOne.title')}
          </Text>
          <Text variant="caption5" tone="tertiary">
            {at && one ? t('team.broker.oneOnOne.when', { date: ctx.fmt.weekdayDayMonth(at), time: ctx.fmt.time(at), duration: ctx.fmt.minutes(one.durationMin) }) : t('team.broker.oneOnOne.none')}
          </Text>
        </span>
      </div>
      {one ? (
        <>
          <ul className="flex flex-col gap-100">
            {one.agenda.map((a) => (
              <li key={a.id}>
                <Checkbox checked={a.done} onChange={() => void toggle(a.id)} label={<span className={cn(a.done && 'text-text-tertiary line-through')}>{a.text[ctx.lang]}</span>} />
              </li>
            ))}
          </ul>
          {adding ? (
            <form
              className="flex items-center gap-75"
              onSubmit={(e) => {
                e.preventDefault();
                void add();
              }}
            >
              <label className="sr-only" htmlFor="agenda-new">
                {t('team.broker.oneOnOne.add')}
              </label>
              <input
                id="agenda-new"
                ref={inputRef}
                dir="auto"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t('team.broker.oneOnOne.addPlaceholder')}
                className="min-w-0 flex-1 rounded-8 border border-border-primary bg-surface-primary px-100 py-75 text-body6 text-text-primary placeholder:text-text-tertiary focus:outline-2 focus:outline-surface-inverted"
              />
              <Button size="sm" variant="primary" type="submit" disabled={!text.trim()}>
                {t('team.broker.oneOnOne.save')}
              </Button>
            </form>
          ) : (
            <Button size="sm" variant="tertiary" icon={PlusIcon} className="self-start" onClick={() => setAdding(true)}>
              {t('team.broker.oneOnOne.add')}
            </Button>
          )}
        </>
      ) : (
        <Button size="sm" icon={CalendarPlusIcon} className="self-start" onClick={() => openPlan(d.broker.id)}>
          {t('team.broker.plan')}
        </Button>
      )}
    </Card>
  );
}

function LeadsList({ leads }: { leads: Lead[] }) {
  const t = useT();
  const ctx = useDescribe();
  if (leads.length === 0) return <EmptyState icon={UsersThreeIcon} tone="subtle" title={t('leads.emptyFilter.title')} />;
  return (
    <section className="rounded-16 border border-border-primary bg-surface-secondary">
      <ul className="flex flex-col">
        {leads.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-100 border-b border-border-primary px-200 py-100 last:border-0">
            <span className="flex min-w-0 flex-1 flex-col">
              <Link to={`/leads/${l.id}`} className="text-title4 text-text-primary hover:underline">
                {l.name[ctx.lang]}
              </Link>
              <Text variant="caption5" tone="tertiary">
                {projectName(ctx, l.projectId)} · {ctx.fmt.priceRange(l.budget.min, l.budget.max)}
              </Text>
            </span>
            <LeadScoreBadge score={l.score} />
            <StageTag stage={l.stage} withProgress={false} />
            <Text variant="caption5" tone="tertiary" className="w-900 text-end">
              {ctx.fmt.relative(parse(l.lastActivityAt), ctx.now)}
            </Text>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Chats({ brokerId, leads }: { brokerId: string; leads: Lead[] }) {
  const t = useT();
  const ctx = useDescribe();
  const reviews = useTeamReviews();
  const mine = (reviews.data ?? []).filter((r) => r.brokerId === brokerId);
  const reviewed = new Set(mine.map((r) => r.leadId));
  const rows = [...mine.map((r) => leads.find((l) => l.id === r.leadId)).filter((l): l is Lead => Boolean(l)), ...leads.filter((l) => !reviewed.has(l.id)).slice(0, 8)];
  if (rows.length === 0) return <EmptyState icon={ChatCircleIcon} tone="subtle" title={t('team.broker.chats.empty')} />;
  return (
    <section className="rounded-16 border border-border-primary bg-surface-secondary">
      <ul className="flex flex-col">
        {rows.map((l) => {
          const review = mine.find((r) => r.leadId === l.id);
          return (
            <li key={l.id} className="flex items-center gap-100 border-b border-border-primary px-200 py-100 last:border-0">
              <Avatar name={l.name[ctx.lang]} size="sm" />
              <span className="flex min-w-0 flex-1 flex-col">
                <Text variant="title4">{l.name[ctx.lang]}</Text>
                <Text variant="caption5" tone="tertiary">
                  {t('team.broker.chats.lastMessage', { ago: ctx.fmt.relative(parse(l.lastActivityAt), ctx.now) })}
                </Text>
              </span>
              {review ? <Tag tone={review.status === 'to_review' ? 'warning' : 'success'}>{t(`team.coaching.reason.${review.reason}`)}</Tag> : null}
              <LinkButton size="sm" to={review ? `/team/coaching?review=${review.id}` : `/leads/${l.id}`}>
                {review ? t('team.broker.chats.review') : t('team.broker.chats.open')}
              </LinkButton>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Notes({ d }: { d: BrokerDetail }) {
  const t = useT();
  const ctx = useDescribe();
  if (d.notes.length === 0) return <EmptyState icon={NotePencilIcon} tone="subtle" title={t('team.broker.notesEmpty')} />;
  return (
    <section className="rounded-16 border border-border-primary bg-surface-secondary">
      <ul className="flex flex-col">
        {d.notes.map((n) => (
          <li key={n.id} className="flex flex-col gap-25 border-b border-border-primary px-200 py-200 last:border-0">
            <Text variant="caption4" tone="tertiary">
              {ctx.fmt.longDate(parse(n.at))}
            </Text>
            <Text as="p" variant="body5" dir="auto" className="text-start">
              {n.text[ctx.lang]}
            </Text>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BrokerDetailView() {
  const t = useT();
  const ctx = useDescribe();
  const { brokerId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { openPlan } = useTeamOverlays();
  const detail = useTeamBroker(brokerId);
  const leads = useTeamLeads({ tab: 'all', brokerId });
  const reviews = useTeamReviews();
  const tab = (TABS.includes(params.get('tab') as Tab) ? params.get('tab') : 'overview') as Tab;
  const d = detail.data;
  const brokerLeads = leads.data?.rows ?? [];

  if (detail.error) {
    return <ErrorState title={t('team.states.errorTitle')} body={t('team.states.errorBody')} onRetry={detail.reload} extra={<LinkButton to="/team" size="sm">{t('team.broker.crumb')}</LinkButton>} />;
  }
  if (!d) {
    return (
      <div className="flex flex-col gap-300">
        <Skeleton className="h-700 w-1/2" />
        <div className="grid grid-cols-1 gap-200 sm:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-900 rounded-16" />
          ))}
        </div>
      </div>
    );
  }
  const g = bpron(d.broker);
  const reviewId = reviews.data?.find((r) => r.brokerId === d.broker.id && r.status === 'to_review')?.id;
  return (
    <>
      <nav aria-label={t('team.broker.crumb')} className="flex items-center gap-50">
        <Link to="/team" className="inline-flex items-center gap-50 text-caption1 text-text-link hover:underline">
          <DirIcon icon={ArrowLeftIcon} size={14} tone="link" />
          {t('team.broker.crumb')}
        </Link>
        <Text variant="caption2" tone="tertiary">
          /
        </Text>
        <Text variant="caption2" tone="secondary" aria-current="page">
          {d.broker.name[ctx.lang]}
        </Text>
      </nav>
      <header className="flex flex-wrap items-center gap-200">
        <Avatar name={d.broker.name[ctx.lang]} size="lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-50">
          <span className="flex flex-wrap items-center gap-100">
            <Text as="h1" variant="heading4">
              {d.broker.name[ctx.lang]}
            </Text>
            <StatusTag status={d.stats.status} />
          </span>
          <Text variant="body6" tone="secondary">
            {t(`team.broker.meta.${g}`, {
              level: t(`team.level.${d.broker.level}`),
              date: ctx.fmt.monthYear(parse(d.broker.joinedAt)),
              languages: d.broker.languages[ctx.lang],
              areas: d.broker.areas[ctx.lang],
            })}
          </Text>
        </div>
        <div className="flex flex-wrap gap-100">
          <a
            href={`https://wa.me/${d.broker.phone.replace(/\D/g, '')}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-75 rounded-8 border border-border-primary bg-action-secondary px-100 py-75 text-button-md text-text-primary transition-colors duration-200 hover:bg-action-secondary-hover"
          >
            <Icon icon={WhatsappLogoIcon} size={20} tone="inherit" />
            {t(`team.broker.message.${g}`)}
          </a>
          <Button variant="primary" icon={CalendarPlusIcon} onClick={() => openPlan(d.broker.id)}>
            {t('team.broker.plan')}
          </Button>
        </div>
      </header>
      <Tabs
        idPrefix="broker"
        label={t('team.broker.tabs.label')}
        value={tab}
        onChange={(v) => {
          const next = new URLSearchParams(params);
          if (v === 'overview') next.delete('tab');
          else next.set('tab', v);
          setParams(next, { replace: true });
        }}
        tabs={TABS.map((k) => ({ value: k, label: t(`team.broker.tabs.${k}`, { count: ctx.fmt.number(k === 'leads' ? d.stats.active : d.notes.length) }) }))}
      />
      <div role="tabpanel" id={`broker-panel-${tab}`} aria-labelledby={`broker-tab-${tab}`} className="flex flex-col gap-300">
        {tab === 'overview' ? (
          <>
            <Metrics d={d} />
            <div className="grid grid-cols-1 items-start gap-300 xl:grid-cols-3">
              <div className="flex min-w-0 flex-col gap-300 xl:col-span-2">
                <PatternCard d={d} reviewId={reviewId} />
                <Pipeline d={d} leads={brokerLeads} />
              </div>
              <div className="flex min-w-0 flex-col gap-300">
                <ThisWeek d={d} />
                <OneOnOneCard d={d} />
              </div>
            </div>
          </>
        ) : tab === 'leads' ? (
          <LeadsList leads={brokerLeads} />
        ) : tab === 'chats' ? (
          <Chats brokerId={d.broker.id} leads={brokerLeads} />
        ) : (
          <Notes d={d} />
        )}
      </div>
    </>
  );
}

export function BrokerDetailPage() {
  return (
    <RoleGate>
      <BrokerDetailView />
    </RoleGate>
  );
}
