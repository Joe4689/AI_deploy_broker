import { isMockApi } from '@/core/api';
import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import {
  ArrowRightIcon,
  ArrowsClockwiseIcon,
  ArrowsDownUpIcon,
  BellIcon,
  CalendarCheckIcon,
  CaretRightIcon,
  ChatCircleDotsIcon,
  CheckCircleIcon,
  ClockIcon,
  FireIcon,
  FlagIcon,
  InfoIcon,
  LightningIcon,
  LockSimpleIcon,
  SparkleIcon,
  TargetIcon,
  UsersThreeIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '@/core/api';
import { parse } from '@/core/logic/dates';
import type { AttentionItem, BrokerRow, TeamSummary } from '@/core/types';
import { usePreferences } from '../../app/PreferencesProvider';
import { DirIcon, Icon, type IconTone } from '../../components/primitives/Icon';
import { Text, type TextTone } from '../../components/primitives/Text';
import { Button, LinkButton } from '../../components/ui/Button';
import { Avatar, Card, EmptyState, ErrorState, IconTile, ProgressBar, Skeleton } from '../../components/ui/Display';
import { useToast } from '../../components/ui/Toast';
import { useTeamAllLeads, useTeamAttention, useTeamBrokers, useTeamSummary } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { projectName } from '../../lib/describe';
import { useDescribe } from '../../lib/useDescribe';
import { useTeamOverlays } from '../../features/team/TeamOverlays';
import { MiniBar, OfflineBanner, RoleGate, StatusTag, ViewSwitch } from '../../features/team/shared';
import { bpron, firstNameOf, useBrokerLabel, useBrokerMap, useOnline } from '../../features/team/teamUtils';

function Kpi({ to, icon, iconTone, iconBg, value, valueTone = 'primary', label, context }: { to: string; icon: PhosphorIcon; iconTone: IconTone; iconBg: string; value: string; valueTone?: TextTone; label: string; context: string }) {
  const t = useT();
  return (
    <Link
      to={to}
      aria-label={t('today.kpi.open', { label: `${value} ${label}` })}
      className="group flex min-w-0 flex-col gap-100 rounded-16 border border-border-primary bg-surface-secondary p-300 transition-colors duration-200 hover:bg-surface-secondary-selected"
    >
      <span className="flex items-center gap-75">
        <IconTile icon={icon} tone={iconTone} bg={iconBg} />
        <span className="flex-1" />
        <DirIcon icon={CaretRightIcon} size={18} tone="subtle" className="transition-transform duration-200 group-hover:translate-x-25 rtl:group-hover:-translate-x-25" />
      </span>
      <span className="flex flex-col">
        <Text variant="heading3" tone={valueTone}>
          {value}
        </Text>
        <Text variant="title4">{label}</Text>
      </span>
      <Text variant="caption5" tone="tertiary">
        {context}
      </Text>
    </Link>
  );
}

function Kpis({ s, online }: { s: TeamSummary; online: boolean }) {
  const t = useT();
  const ctx = useDescribe();
  const brokers = useBrokerMap();
  const first = (id: string | null | undefined) => (id && brokers[id] ? firstNameOf(brokers[id].broker.name[ctx.lang]) : '');
  const asOf = ctx.fmt.time(parse(s.asOf));
  const stale = (ctx2: string) => (online ? ctx2 : t('team.states.asOf', { time: asOf }));
  const [a, b] = s.stale.topBrokerIds;
  return (
    <div className="grid grid-cols-1 gap-200 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi
        to={isMockApi ? '/team/leads?tab=unreplied&score=hot' : '/team/leads?tab=unreplied'}
        icon={FireIcon}
        iconTone="hot"
        iconBg="bg-surface-error-subtle"
        value={ctx.fmt.number(s.hotWaiting.count)}
        valueTone={s.hotWaiting.count ? 'hot' : 'primary'}
        label={t(isMockApi ? 'team.today.kpi.hot' : 'team.today.kpi.unreplied')}
        context={stale(s.hotWaiting.count ? t('team.today.kpi.hotCtx', { wait: ctx.fmt.minutes(s.hotWaiting.longestMin), name: first(s.hotWaiting.brokerId) }) : t(isMockApi ? 'team.today.kpi.hotNone' : 'team.today.kpi.unrepliedNone'))}
      />
      <Kpi
        to="/team/leads?tab=unreplied"
        icon={ChatCircleDotsIcon}
        iconTone="ai"
        iconBg="bg-ai-surface-strong"
        value={ctx.fmt.minutes(s.firstReply.teamMin)}
        label={t('team.today.kpi.reply')}
        context={t('team.today.kpi.replyCtx', { target: ctx.fmt.number(s.firstReply.targetMin), time: asOf })}
      />
      <Kpi
        to="/team/targets"
        icon={TargetIcon}
        iconTone="action"
        iconBg="bg-surface-primary-selected"
        value={t('team.today.kpi.q4Value', { done: ctx.fmt.number(s.q4.done), total: ctx.fmt.number(s.q4.total) })}
        label={t('team.today.kpi.q4')}
        context={stale(t('team.today.kpi.q4Ctx', { days: ctx.fmt.number(s.q4.workingDaysLeft) }))}
      />
      <Kpi
        to="/team/leads?tab=stale"
        icon={ClockIcon}
        iconTone="warning"
        iconBg="bg-surface-warning-subtle"
        value={ctx.fmt.number(s.stale.count)}
        valueTone={s.stale.count ? 'hot' : 'primary'}
        label={t('team.today.kpi.stale', { days: ctx.fmt.number(s.stale.days) })}
        context={stale(
          !s.stale.count || !a
            ? t('team.today.kpi.staleNone')
            : b
              ? t('team.today.kpi.staleCtx', { count: ctx.fmt.number(s.stale.topCount), a: first(a), b: first(b) })
              : t('team.today.kpi.staleCtxOne', { count: ctx.fmt.number(s.stale.topCount), a: first(a) }),
        )}
      />
    </div>
  );
}

const attentionIcon: Record<AttentionItem['kind'], { icon: PhosphorIcon; tone: IconTone }> = {
  hot_unreplied: { icon: FireIcon, tone: 'hot' },
  at_capacity: { icon: WarningCircleIcon, tone: 'warning' },
  stale_pattern: { icon: ClockIcon, tone: 'secondary' },
  visit_unconfirmed: { icon: CalendarCheckIcon, tone: 'secondary' },
};

function AttentionRow({ item, online, reviewFor }: { item: AttentionItem; online: boolean; reviewFor: (brokerId: string) => string | undefined }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const navigate = useNavigate();
  const { openReassign } = useTeamOverlays();
  const brokers = useBrokerMap();
  const all = useTeamAllLeads();
  const [busy, setBusy] = useState(false);
  const broker = brokers[item.brokerId]?.broker;
  const lead = item.leadId ? all.data?.find((l) => l.id === item.leadId) : undefined;
  if (!broker || (item.leadId && !lead)) return null;
  const g = bpron(broker);
  const bFirst = firstNameOf(broker.name[ctx.lang]);
  const num = (k: string) => Number(item.params[k] ?? 0);

  const nudge = async () => {
    setBusy(true);
    try {
      await api.team.nudge(item.brokerId, item.leadId ? [item.leadId] : []);
      invalidate('team');
      toast({ message: t('team.states.nudged', { name: broker.name[ctx.lang] }), tone: 'success' });
    } finally {
      setBusy(false);
    }
  };
  const nudgeButton = (label: string) =>
    item.nudgedAt ? (
      <Text variant="caption4" tone="tertiary" className="inline-flex items-center gap-50">
        <Icon icon={CheckCircleIcon} size={14} tone="success" />
        {t('team.today.attention.nudged', { ago: ctx.fmt.relative(parse(item.nudgedAt), ctx.now) })}
      </Text>
    ) : (
      <Button size="sm" icon={BellIcon} loading={busy} disabled={!online} onClick={() => void nudge()}>
        {label}
      </Button>
    );

  let title = '';
  let sub = '';
  let actions: React.ReactNode = null;
  switch (item.kind) {
    case 'hot_unreplied':
      if (!lead) return null;
      title = t(`team.today.attention.hot.${lead.gender === 'female' ? 'her' : 'him'}`, { name: lead.name[ctx.lang], wait: ctx.fmt.minutes(num('minutes')) });
      sub = t('team.today.attention.hotSub', { broker: broker.name[ctx.lang], project: projectName(ctx, lead.projectId), budget: ctx.fmt.priceRange(lead.budget.min, lead.budget.max) });
      actions = (
        <>
          {nudgeButton(t('team.today.attention.nudge', { name: bFirst }))}
          <Button size="sm" variant="primary" icon={ArrowsClockwiseIcon} disabled={!online} onClick={() => openReassign([lead.id])}>
            {online ? t('team.today.attention.reassign') : t('team.reassign.offline')}
          </Button>
        </>
      );
      break;
    case 'at_capacity':
      title = t(`team.today.attention.capacity.${g}`, { name: broker.name[ctx.lang], count: ctx.fmt.number(num('active')) });
      sub = t(`team.today.attention.capacitySub.${g}`, { capacity: ctx.fmt.number(num('capacity')) });
      actions = (
        <Button size="sm" onClick={() => navigate(`/team/brokers/${broker.id}`)}>
          {t(`team.today.attention.viewLoad.${g}`)}
        </Button>
      );
      break;
    case 'stale_pattern': {
      const review = reviewFor(broker.id);
      title = t(`team.today.attention.stale.${g}`, { name: broker.name[ctx.lang], count: ctx.fmt.number(num('stale')), days: ctx.fmt.number(4) });
      sub = t('team.today.attention.staleSub');
      actions = (
        <>
          <LinkButton to={`/team/leads?tab=stale&broker=${broker.id}`} size="sm" variant="tertiary" icon={ArrowRightIcon} iconDirectional>
            {t(`team.today.attention.openLeads.${g}`)}
          </LinkButton>
          <LinkButton to={review ? `/team/coaching?review=${review}` : '/team/coaching'} size="sm" icon={ChatCircleDotsIcon}>
            {t('team.today.attention.reviewChat')}
          </LinkButton>
        </>
      );
      break;
    }
    case 'visit_unconfirmed': {
      if (!lead) return null;
      const at = parse(String(item.params.at));
      title = t('team.today.attention.visit');
      sub = t('team.today.attention.visitSub', { lead: lead.name[ctx.lang], broker: broker.name[ctx.lang], when: `${ctx.fmt.weekdayDayMonth(at)}${ctx.lang === 'ar' ? '، ' : ', '}${ctx.fmt.time(at)}` });
      actions = nudgeButton(t('team.today.attention.remind', { name: bFirst }));
      break;
    }
  }
  const { icon, tone } = attentionIcon[item.kind];
  return (
    <li className="flex flex-wrap items-center gap-x-200 gap-y-100 border-t border-border-primary py-200 first:border-0">
      <span className="flex min-w-0 flex-1 items-start gap-100">
        <Icon icon={icon} size={20} tone={tone} className="mt-25" />
        <span className="flex min-w-0 flex-col gap-25">
          <Text variant="title4">{title}</Text>
          <Text variant="caption5" tone="tertiary">
            {sub}
          </Text>
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-75">{actions}</span>
    </li>
  );
}

function Attention({ online }: { online: boolean }) {
  const t = useT();
  const ctx = useDescribe();
  const attention = useTeamAttention();
  const summary = useTeamSummary();
  const items = attention.data ?? [];
  const reviewFor = (brokerId: string) => summary.data?.coachingQueue.find((c) => c.brokerId === brokerId)?.reviewId ?? undefined;
  if (attention.error) return <ErrorState onRetry={attention.reload} />;
  if (!attention.loading && items.length === 0) {
    return (
      <EmptyState
        icon={CheckCircleIcon}
        title={t('team.states.emptyTitle')}
        body={t('team.states.emptyBody')}
        actions={
          <LinkButton to="/team/leads" icon={UsersThreeIcon}>
            {t('team.states.openLeads')}
          </LinkButton>
        }
      />
    );
  }
  return (
    <Card aria-labelledby="attention-title" className="flex flex-col gap-100">
      <div className="flex flex-wrap items-center gap-75 border-b border-border-primary pb-200">
        <Icon icon={FlagIcon} size={20} tone="action" />
        <Text as="h2" id="attention-title" variant="title2">
          {t('team.today.attention.title')}
        </Text>
        <Text variant="caption3" tone="tertiary">
          {ctx.fmt.number(items.length)}
        </Text>
        <span className="flex-1" />
        <Text variant="caption5" tone="tertiary" className="inline-flex items-center gap-50">
          <Icon icon={InfoIcon} size={14} tone="subtle" />
          {t('team.today.attention.rules', { count: ctx.fmt.number(summary.data?.rules ?? 4) })}
        </Text>
      </div>
      {attention.loading ? (
        <div className="flex flex-col gap-100 py-100">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-600" />
          ))}
        </div>
      ) : (
        <ul className="flex flex-col">
          {items.map((item) => (
            <AttentionRow key={item.id} item={item} online={online} reviewFor={reviewFor} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function TargetCard({ s }: { s: TeamSummary }) {
  const t = useT();
  const ctx = useDescribe();
  const pct = s.q4.total ? s.q4.done / s.q4.total : 0;
  return (
    <Card aria-labelledby="target-title" className="flex flex-col gap-200">
      <div className="flex items-start gap-100">
        <IconTile icon={TargetIcon} tone="action" bg="bg-surface-primary-selected" size="sm" />
        <span className="flex min-w-0 flex-1 flex-col gap-25">
          <Text as="h2" id="target-title" variant="title2">
            {t('team.today.target.title')}
          </Text>
          <Text variant="caption5" tone="tertiary">
            {t('team.today.target.subtitle', { date: ctx.fmt.dayMonthLong(parse(s.q4.endsAt)) })}
          </Text>
        </span>
        <LinkButton to="/team/targets" size="sm" variant="tertiary">
          {t('team.today.target.edit')}
        </LinkButton>
      </div>
      <span className="flex items-baseline gap-75">
        <Text variant="heading3">{ctx.fmt.number(s.q4.done)}</Text>
        <Text variant="body4" tone="secondary">
          {t('team.today.target.of', { total: ctx.fmt.number(s.q4.total), pct: ctx.fmt.percent(pct) })}
        </Text>
      </span>
      <ProgressBar value={s.q4.done} max={s.q4.total} label={t('team.today.target.progress', { done: ctx.fmt.number(s.q4.done), total: ctx.fmt.number(s.q4.total) })} />
      <Text variant="body6" tone="secondary">
        {t('team.today.target.pace', { count: ctx.fmt.number(s.q4.weeklyNeeded) })}
      </Text>
    </Card>
  );
}

function CoachingQueue({ s }: { s: TeamSummary }) {
  const t = useT();
  const ctx = useDescribe();
  const brokers = useBrokerMap();
  const { openPlan } = useTeamOverlays();
  return (
    <Card aria-labelledby="coaching-title" className="flex flex-col gap-200">
      <div className="flex items-center gap-100">
        <IconTile icon={LightningIcon} tone="action" bg="bg-surface-primary-selected" size="sm" />
        <Text as="h2" id="coaching-title" variant="title2">
          {t('team.today.coaching.title')}
        </Text>
      </div>
      {s.coachingQueue.length === 0 ? (
        <Text variant="body6" tone="secondary">
          {t('team.today.coaching.empty')}
        </Text>
      ) : (
        <ul className="flex flex-col gap-200">
          {s.coachingQueue.map((c) => {
            const row = brokers[c.brokerId];
            if (!row) return null;
            const { broker, stats } = row;
            const what =
              c.kind === 'prices_before_visit'
                ? t(`team.today.coaching.prices_before_visit.${bpron(broker)}`)
                : stats.firstReplyMin >= s.firstReply.teamMin * 2
                  ? t('team.today.coaching.slow_first_reply', { minutes: ctx.fmt.minutes(stats.firstReplyMin) })
                  : t('team.today.coaching.slowGeneric', { minutes: ctx.fmt.minutes(stats.firstReplyMin), team: ctx.fmt.minutes(s.firstReply.teamMin) });
            const one = c.oneOnOneAt ? parse(c.oneOnOneAt) : null;
            return (
              <li key={c.brokerId} className="flex items-start gap-100">
                <Avatar name={broker.name[ctx.lang]} size="sm" />
                <span className="flex min-w-0 flex-1 flex-col gap-25">
                  <Link to={`/team/brokers/${broker.id}`} className="text-title4 text-text-primary hover:underline">
                    {broker.name[ctx.lang]}
                  </Link>
                  <Text variant="caption5" tone="tertiary">
                    {one ? `${what} · ${t('team.today.coaching.oneOnOne', { when: `${ctx.fmt.weekday(one, 'short')} ${ctx.fmt.time(one)}` })}` : what}
                  </Text>
                </span>
                {one && c.reviewId ? (
                  <LinkButton to={`/team/coaching?review=${c.reviewId}`} size="sm">
                    {t('team.today.coaching.reviewChat')}
                  </LinkButton>
                ) : (
                  <Button size="sm" onClick={() => openPlan(broker.id)}>
                    {t('team.today.coaching.plan')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Text variant="caption5" tone="tertiary" className="flex items-start gap-50">
        <Icon icon={LockSimpleIcon} size={14} tone="subtle" />
        {t('team.today.coaching.privacy', { days: ctx.fmt.number(7) })}
      </Text>
    </Card>
  );
}

function Distribution({ s }: { s: TeamSummary }) {
  const t = useT();
  const ctx = useDescribe();
  const brokers = useBrokerMap();
  return (
    <Card aria-labelledby="dist-title" className="flex flex-col gap-200">
      <Text as="h2" id="dist-title" variant="title2">
        {t('team.today.distribution.title')}
      </Text>
      <ul className="flex flex-col gap-100">
        <li className="flex items-center gap-75">
          <Icon icon={SparkleIcon} size={18} tone="ai" />
          <Text variant="body6">{t('team.today.distribution.auto', { n: ctx.fmt.number(s.distribution.auto) })}</Text>
        </li>
        <li className="flex items-center gap-75">
          <Icon icon={ArrowsClockwiseIcon} size={18} tone="secondary" />
          <Text variant="body6">{t('team.today.distribution.manual', { count: s.distribution.manual, n: ctx.fmt.number(s.distribution.manual) })}</Text>
        </li>
        {s.distribution.skippedBrokerIds.map((id) => {
          const b = brokers[id]?.broker;
          if (!b) return null;
          return (
            <li key={id} className="flex items-center gap-75">
              <Icon icon={WarningCircleIcon} size={18} tone="warning" />
              <Text variant="body6">{t(`team.today.distribution.skipped.${bpron(b)}`, { name: firstNameOf(b.name[ctx.lang]) })}</Text>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function BrokersTable({ teamFirstReply }: { teamFirstReply: number }) {
  const t = useT();
  const ctx = useDescribe();
  const navigate = useNavigate();
  const label = useBrokerLabel();
  const rows = useTeamBrokers();
  const [compare, setCompare] = useState(false);
  const list: BrokerRow[] = [...(rows.data ?? [])];
  if (compare) list.sort((a, b) => a.stats.firstReplyMin - b.stats.firstReplyMin);
  const cols = ['broker', 'active', 'firstReply', 'stale', 'q4', 'status'] as const;
  return (
    <section aria-labelledby="brokers-title" className="overflow-hidden rounded-16 border border-border-primary bg-surface-secondary">
      <div className="flex items-center gap-100 px-300 py-200">
        <Text as="h2" id="brokers-title" variant="title2" className="flex-1">
          {t('team.today.brokers.title')}
        </Text>
        <Button size="sm" variant="tertiary" icon={ArrowsDownUpIcon} aria-pressed={compare} onClick={() => setCompare((c) => !c)}>
          {compare ? t('team.today.brokers.compareOn') : t('team.today.brokers.compare')}
        </Button>
      </div>
      {rows.error ? (
        <ErrorState bare title={t('team.states.errorTitle')} body={t('team.states.errorBody')} onRetry={rows.reload} />
      ) : rows.loading ? (
        <div className="flex flex-col gap-200 px-300 pb-300" aria-label={t('common.loading')}>
          {Array.from({ length: 4 }, (_, i) => (
            <span key={i} className="flex items-center gap-100">
              <Skeleton className="size-avatar-md rounded-full" />
              <span className="flex flex-1 flex-col gap-50">
                <Skeleton className="h-100 w-1/3" />
                <Skeleton className="h-100 w-1/5" />
              </span>
              <Skeleton className="h-100 w-1/5" />
            </span>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-table border-collapse">
            <thead>
              <tr className="border-y border-border-primary bg-surface-secondary-subtle">
                {cols.map((c, i) => (
                  <th key={c} scope="col" className={cn('py-100 text-start text-caption4 text-text-secondary', i === 0 ? 'ps-300 pe-100' : 'px-100')}>
                    {t(`team.today.brokers.col.${c}`)}
                  </th>
                ))}
                <th scope="col" className="w-500">
                  <span className="sr-only">{t('common.details')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map(({ broker, stats }) => {
                const over = stats.active > broker.capacity;
                const slow = stats.firstReplyMin > teamFirstReply * 1.5;
                const name = label(broker);
                return (
                  <tr
                    key={broker.id}
                    className="cursor-pointer border-b border-border-primary transition-colors duration-150 last:border-0 hover:bg-surface-secondary-selected"
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('a,button')) return;
                      navigate(`/team/brokers/${broker.id}`);
                    }}
                  >
                    <td className="py-100 ps-300 pe-100">
                      <span className="flex items-center gap-100">
                        <Avatar name={broker.name[ctx.lang]} />
                        <span className="flex min-w-0 flex-col">
                          <Text variant="title4">{name}</Text>
                          <Text variant="caption5" tone="tertiary">
                            {t(`team.level.${broker.level}`)}
                          </Text>
                        </span>
                      </span>
                    </td>
                    <td className="px-100 py-100">
                      <span className="flex items-center gap-75" title={t('team.today.brokers.load', { active: ctx.fmt.number(stats.active), capacity: ctx.fmt.number(broker.capacity) })}>
                        <Text variant="title4" className="w-300 tabular">
                          {ctx.fmt.number(stats.active)}
                        </Text>
                        <MiniBar value={stats.active} max={broker.capacity} fill={over ? 'bg-action-error' : 'bg-surface-success'} className="w-900" />
                      </span>
                    </td>
                    <td className="px-100 py-100">
                      <span className="inline-flex items-center gap-50">
                        <Icon icon={ClockIcon} size={16} tone={slow ? 'warning' : 'subtle'} />
                        <Text variant="body6" tone={slow ? 'warning' : 'secondary'}>
                          {ctx.fmt.minutes(stats.firstReplyMin)}
                        </Text>
                      </span>
                    </td>
                    <td className="px-100 py-100">
                      <Text variant="title4">{ctx.fmt.number(stats.stale)}</Text>
                    </td>
                    <td className="px-100 py-100">
                      <span className="flex flex-col gap-50">
                        <Text variant="body6">{t('team.today.brokers.q4', { done: ctx.fmt.number(stats.q4Done), total: ctx.fmt.number(stats.q4Target) })}</Text>
                        <MiniBar value={stats.q4Done} max={stats.q4Target} fill="bg-action-primary" className="w-900" />
                      </span>
                    </td>
                    <td className="px-100 py-100">
                      <StatusTag status={stats.status} />
                    </td>
                    <td className="py-100 pe-200">
                      <Link to={`/team/brokers/${broker.id}`} aria-label={t('team.today.brokers.open', { name: broker.name[ctx.lang] })} className="inline-flex rounded-full p-25 hover:bg-surface-primary-hover">
                        <DirIcon icon={CaretRightIcon} size={18} tone="subtle" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function TeamToday() {
  const t = useT();
  const ctx = useDescribe();
  const { user } = usePreferences();
  const online = useOnline();
  const summary = useTeamSummary();
  const s = summary.data;
  const hour = ctx.now.getHours();
  const greeting = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';

  return (
    <>
      <header className="flex flex-wrap items-end gap-200">
        <div className="flex min-w-0 flex-1 flex-col gap-50">
          <Text as="h1" variant="heading4">
            {t(`today.greeting.${greeting}`, { name: user.name[ctx.lang].split(' ')[0] })}
          </Text>
          <Text variant="body6" tone="secondary">
            {s
              ? t('team.today.subtitle', { date: ctx.fmt.longDate(ctx.now), team: s.team[ctx.lang], brokers: ctx.fmt.number(s.brokerCount), leads: ctx.fmt.number(s.activeLeads) })
              : ctx.fmt.longDate(ctx.now)}
          </Text>
        </div>
        <ViewSwitch />
      </header>
      {!online && s ? <OfflineBanner asOf={ctx.fmt.time(parse(s.asOf))} /> : null}
      {summary.error ? (
        <ErrorState title={t('team.states.errorTitle')} body={t('team.states.errorBody')} onRetry={() => invalidate('team')} />
      ) : !s ? (
        <div className="grid grid-cols-1 gap-200 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-900 rounded-16" />
          ))}
        </div>
      ) : (
        <>
          <Kpis s={s} online={online} />
          <div className="grid grid-cols-1 items-start gap-300 xl:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-300 xl:col-span-2">
              <Attention online={online} />
            </div>
            <div className="flex min-w-0 flex-col gap-300">
              <TargetCard s={s} />
              <CoachingQueue s={s} />
              <Distribution s={s} />
            </div>
          </div>
          <BrokersTable teamFirstReply={s.firstReply.teamMin} />
        </>
      )}
    </>
  );
}

export function TeamTodayPage() {
  return (
    <RoleGate>
      <TeamToday />
    </RoleGate>
  );
}
