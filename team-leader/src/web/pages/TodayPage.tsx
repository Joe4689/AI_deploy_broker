import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import { ArrowRightIcon, CalendarCheckIcon, CaretRightIcon, ChatsCircleIcon, HourglassMediumIcon, LightningIcon, LockSimpleIcon, PhoneIcon, TargetIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { STAGES, type AgendaItem } from '@/core/types';
import { parse } from '@/core/logic/dates';
import { useOverlays } from '../app/OverlayProvider';
import { usePreferences } from '../app/PreferencesProvider';
import { ChartCard, HBarChart } from '../components/charts/Charts';
import { DirIcon, Icon, type IconTone } from '../components/primitives/Icon';
import { Text } from '../components/primitives/Text';
import { Button, LinkButton } from '../components/ui/Button';
import { Card, ErrorState, IconTile, ProgressBar, Skeleton } from '../components/ui/Display';
import { NextUpSection } from '../features/today/NextUp';
import { useAgendaDay, useLeads, useToday } from '../data/hooks';
import { useLocale, useT } from '../i18n/LocaleProvider';
import { cn } from '../lib/cn';
import { useDescribe } from '../lib/useDescribe';
import { agendaTitle } from '../lib/describe';
import { ViewSwitch } from '../features/team/shared';

function Kpi({ to, icon, iconTone, iconBg, value, label, context }: { to: string; icon: PhosphorIcon; iconTone: IconTone; iconBg: string; value: string; label: string; context: string }) {
  const t = useT();
  return (
    <Link
      to={to}
      aria-label={t('today.kpi.open', { label: `${value} ${label}` })}
      className="group flex min-w-0 flex-1 flex-col gap-100 rounded-16 border border-border-primary bg-surface-secondary p-300 transition-colors duration-200 hover:bg-surface-secondary-selected"
    >
      <span className="flex items-center gap-75">
        <IconTile icon={icon} tone={iconTone} bg={iconBg} />
        <span className="flex-1" />
        <DirIcon icon={CaretRightIcon} size={18} tone="subtle" className="transition-transform duration-200 group-hover:translate-x-25 rtl:group-hover:-translate-x-25" />
      </span>
      <span className="flex flex-col">
        <Text variant="heading3">{value}</Text>
        <Text variant="title4">{label}</Text>
      </span>
      <Text variant="caption5" tone="tertiary">
        {context}
      </Text>
    </Link>
  );
}

const railTone: Record<AgendaItem['channel'], string> = { phone: 'bg-surface-info', whatsapp: 'bg-surface-warning', visit: 'bg-surface-success', task: 'bg-border-tertiary' };


function AgendaToday() {
  const t = useT();
  const ctx = useDescribe();
  const leads = useLeads();
  const today = useAgendaDay(ctx.now);
  const items = (today.data ?? []).filter((i) => !i.done);
  const nameOf = (id: string | null) => leads.data?.find((l) => l.id === id)?.name[ctx.lang];
  return (
    <Card aria-labelledby="agenda-today" className="flex flex-col gap-200">
      <div className="flex items-center gap-75">
        <Text as="h2" id="agenda-today" variant="title2" className="flex-1">
          {t('today.agenda.title')}
        </Text>
        <LinkButton to="/agenda" variant="tertiary" size="sm">
          {t('today.agenda.open')}
        </LinkButton>
      </div>
      {today.error ? (
        <ErrorState bare onRetry={today.reload} />
      ) : today.loading ? (
        <div className="flex flex-col gap-100">
          <Skeleton className="h-500" />
          <Skeleton className="h-500" />
        </div>
      ) : items.length === 0 ? (
        <Text variant="body6" tone="secondary">
          {t('today.agenda.empty')}
        </Text>
      ) : (
        <ul className="flex flex-col gap-200">
          {items.map((item) => (
            <li key={item.id} className="flex items-start gap-100">
              <Text variant="caption4" tone="secondary" className="w-time-col shrink-0 tabular">
                {ctx.fmt.time(parse(item.dueAt))}
              </Text>
              <span aria-hidden="true" className={cn('h-500 w-bar3 shrink-0 rounded-2', railTone[item.channel])} />
              <span className="flex min-w-0 flex-col gap-25">
                <Text variant="title4">{agendaTitle(ctx, item, nameOf(item.leadId))}</Text>
                <Text variant="caption5" tone="tertiary">
                  {item.context[ctx.lang]}
                </Text>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function TodayPage() {
  const t = useT();
  const { fmt, lang } = useLocale();
  const ctx = useDescribe();
  const { user } = usePreferences();
  const { openLogCall } = useOverlays();
  const summary = useToday();
  const leads = useLeads();
  const s = summary.data;
  const hour = ctx.now.getHours();
  const greeting = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const asOf = s ? fmt.time(parse(s.asOf)) : '';
  const nextVisitLead = s?.visitsThisWeek.next ? leads.data?.find((l) => l.id === s.visitsThisWeek.next?.leadId) : undefined;

  return (
    <>
      <header className="flex flex-wrap items-end gap-200">
        <div className="flex min-w-0 flex-1 flex-col gap-50">
          <Text as="h1" variant="heading4">
            {t(`today.greeting.${greeting}`, { name: user.name[lang].split(' ')[0] })}
          </Text>
          <Text variant="body6" tone="secondary">
            {s ? t('today.subtitle', { date: fmt.longDate(ctx.now), count: s.needsYou, n: fmt.number(s.needsYou) }) : fmt.longDate(ctx.now)}
          </Text>
        </div>
        <Button icon={PhoneIcon} onClick={() => openLogCall(null)}>
          {t('today.logCall')}
        </Button>
        {user.role === 'team_leader' ? <ViewSwitch /> : null}
      </header>

      {summary.error ? (
        <ErrorState onRetry={summary.reload} />
      ) : (
        <section aria-label={t('nav.today')} className="grid grid-cols-1 gap-200 sm:grid-cols-2 xl:grid-cols-4">
          {s ? (
            <>
              <Kpi
                to="/leads?quick=waiting"
                icon={PhoneIcon}
                iconTone="info"
                iconBg="bg-surface-info-subtle"
                value={fmt.number(s.callsWaiting.count)}
                label={t('today.kpi.calls')}
                context={t('today.kpi.callsContext', { hot: fmt.number(s.callsWaiting.hot), wait: fmt.duration(s.callsWaiting.oldestWaitMin * 60_000) })}
              />
              <Kpi
                to="/performance"
                icon={ChatsCircleIcon}
                iconTone="ai"
                iconBg="bg-ai-surface-strong"
                value={fmt.duration(s.firstReply.youMin * 60_000, 'minute')}
                label={t('today.kpi.reply')}
                context={t('today.kpi.replyContext', { team: fmt.duration(s.firstReply.teamMin * 60_000, 'minute'), time: asOf })}
              />
              <Kpi
                to="/agenda"
                icon={CalendarCheckIcon}
                iconTone="success"
                iconBg="bg-surface-success-subtle"
                value={fmt.number(s.visitsThisWeek.count)}
                label={t('today.kpi.visits')}
                context={
                  s.visitsThisWeek.next && nextVisitLead
                    ? t('today.kpi.visitsContext', { when: fmt.dayTime(parse(s.visitsThisWeek.next.at)), name: nextVisitLead.name[lang] })
                    : t('today.kpi.visitsNone')
                }
              />
              <Kpi
                to="/leads?stale=1"
                icon={HourglassMediumIcon}
                iconTone="warning"
                iconBg="bg-surface-warning-subtle"
                value={fmt.number(s.goingCold.count)}
                label={t('today.kpi.cold')}
                context={t('today.kpi.coldContext', { days: fmt.number(s.goingCold.days) })}
              />
            </>
          ) : (
            [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-chart rounded-16" />)
          )}
        </section>
      )}

      <div className="grid grid-cols-1 gap-300 xl:grid-cols-[minmax(0,1fr)_var(--spacing-panel)]">
        <div className="flex min-w-0 flex-col gap-300">
          <NextUpSection />
          {s ? (
            <ChartCard
              id="pipeline-title"
              title={t('today.pipeline.title', { count: fmt.number(leads.data?.length ?? 0) })}
              subtitle={t('today.pipeline.subtitle', { time: asOf })}
              table={{ columns: [t('today.pipeline.stage'), t('today.pipeline.count')], rows: STAGES.map((k) => [t(`stage.${k}`), fmt.number(s.pipeline[k])]) }}
            >
              <HBarChart ariaLabel={t('today.pipeline.title', { count: fmt.number(leads.data?.length ?? 0) })} data={STAGES.map((k) => ({ label: t(`stage.${k}`), value: s.pipeline[k], display: fmt.number(s.pipeline[k]) }))} />
            </ChartCard>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-300">
          <AgendaToday />
          {s ? (
            <Card aria-labelledby="q4-title" className="flex flex-col gap-200">
              <div className="flex items-center gap-75">
                <IconTile icon={TargetIcon} tone="info" bg="bg-surface-info-subtle" size="sm" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <Text as="h2" id="q4-title" variant="title2">
                    {t('today.target.title')}
                  </Text>
                  <Text variant="caption5" tone="tertiary">
                    {t('today.target.subtitle', { date: fmt.dayMonthLong(parse(s.target.endsAt)) })}
                  </Text>
                </div>
              </div>
              <span className="flex items-end gap-75">
                <Text variant="heading3">{fmt.number(s.target.done)}</Text>
                <Text variant="body3" tone="secondary" className="pb-75">
                  {t('today.target.of', { total: fmt.number(s.target.total) })}
                </Text>
              </span>
              <ProgressBar value={s.target.done} max={s.target.total} label={t('today.target.progress', { done: fmt.number(s.target.done), total: fmt.number(s.target.total) })} />
              <Text variant="body6" tone="secondary">
                {t('today.target.remaining', { left: fmt.number(s.target.total - s.target.done), days: fmt.number(s.target.workingDaysLeft) })}
              </Text>
              <hr className="border-border-primary" />
              <span className="flex items-center gap-75">
                <Icon icon={UsersThreeIcon} size={18} tone="secondary" />
                <Text variant="body6" tone="secondary">
                  {t('today.target.team', { team: s.target.team[lang], done: fmt.number(s.target.teamDone), total: fmt.number(s.target.teamTotal) })}
                </Text>
              </span>
            </Card>
          ) : null}
          {s ? (
            <Card aria-labelledby="coaching-title" className="flex flex-col gap-200">
              <div className="flex items-center gap-75">
                <IconTile icon={LightningIcon} tone="warning" bg="bg-surface-warning-subtle" size="sm" />
                <Text as="h2" id="coaching-title" variant="title2" className="flex-1">
                  {t('today.coaching.title')}
                </Text>
              </div>
              <span className="flex items-center gap-50">
                <Icon icon={LockSimpleIcon} size={14} tone="subtle" />
                <Text variant="caption5" tone="tertiary">
                  {t('today.coaching.private')}
                </Text>
              </span>
              <Text as="p" variant="body6">
                {t('today.coaching.tip', { count: fmt.number(s.coaching.quietAfterPrices) })}
              </Text>
              <div className="flex items-center gap-75 rounded-8 bg-surface-primary px-100 py-75">
                <Text variant="body6" tone="secondary" className="flex-1">
                  {t('today.coaching.gap')}
                </Text>
                <Text variant="caption3" tone="warning">
                  {t('today.coaching.gapValue', { days: fmt.days(s.coaching.followUpGapDays), target: fmt.number(s.coaching.followUpTargetDays) })}
                </Text>
              </div>
              <LinkButton to="/performance" variant="tertiary" size="sm" icon={ArrowRightIcon} iconDirectional className="self-start">
                {t('today.coaching.see')}
              </LinkButton>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
