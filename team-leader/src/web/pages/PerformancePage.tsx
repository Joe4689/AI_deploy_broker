import { ArrowRightIcon, CaretDownIcon, CaretRightIcon, ChatTextIcon, HourglassMediumIcon, LightningIcon, LockSimpleIcon, PhoneIcon, TrendUpIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { parse } from '@/core/logic/dates';
import { ChartCard, HBarChart, VBarChart } from '../components/charts/Charts';
import { DirIcon, Icon } from '../components/primitives/Icon';
import { Text } from '../components/primitives/Text';
import { Button, LinkButton } from '../components/ui/Button';
import { Avatar, Card, ErrorState, IconTile, ProgressBar, Skeleton } from '../components/ui/Display';
import { useToast } from '../components/ui/Toast';
import { useLeads, usePerformance, useProjects } from '../data/hooks';
import { useLocale, useT } from '../i18n/LocaleProvider';
import { atTime } from '@/core/logic/dates';

/** Same hover as the Today key-number tiles. With `to`, the whole tile is a link (caret nudges toward the end edge). */
function MetricTile({ icon, value, label, context, warn, to }: { icon: typeof PhoneIcon; value: string; label: string; context: string; warn?: boolean; to?: string }) {
  const t = useT();
  const body = (
    <>
      <span className="flex items-center gap-75">
        <IconTile icon={icon} tone="info" bg="bg-surface-info-subtle" />
        <span className="flex-1" />
        {to ? <DirIcon icon={CaretRightIcon} size={18} tone="subtle" className="transition-transform duration-200 group-hover:translate-x-25 rtl:group-hover:-translate-x-25" /> : null}
      </span>
      <span className="flex flex-col">
        <Text variant="heading3">{value}</Text>
        <Text variant="title4">{label}</Text>
      </span>
      <Text variant="caption5" tone={warn ? 'warning' : 'tertiary'}>
        {context}
      </Text>
    </>
  );
  const className = 'group flex min-w-0 flex-col gap-100 transition-colors duration-200 hover:bg-surface-secondary-selected';
  return to ? (
    <Link to={to} aria-label={t('today.kpi.open', { label: `${value} ${label}` })} className={`${className} rounded-16 border border-border-primary bg-surface-secondary p-300`}>
      {body}
    </Link>
  ) : (
    <Card as="div" className={className}>
      {body}
    </Card>
  );
}

/** M5 coaching metrics. Private to the broker. */
export function PerformancePage() {
  const t = useT();
  const { fmt, lang } = useLocale();
  const toast = useToast();
  const perf = usePerformance();
  const leads = useLeads();
  const projects = useProjects();
  const d = perf.data;
  const nameOf = (id: string) => leads.data?.find((l) => l.id === id)?.name[lang].split(' ')[0] ?? '';
  const list = (ids: string[]) => {
    const names = ids.map(nameOf).filter(Boolean);
    if (names.length < 2) return names.join('');
    return lang === 'ar' ? `${names.slice(0, -1).join('، ')} و${names.at(-1)}` : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  };

  return (
    <>
      <header className="flex flex-wrap items-end gap-200">
        <div className="flex min-w-0 flex-1 flex-col gap-50">
          <Text as="h1" variant="heading4">
            {t('performance.title')}
          </Text>
          {d ? (
            <Text variant="body6" tone="secondary">
              {t('performance.subtitle', { from: fmt.weekdayDayMonth(parse(d.weekStart)), to: fmt.weekdayDayMonth(parse(d.weekEnd)), time: fmt.time(parse(d.asOf)) })}
            </Text>
          ) : null}
        </div>
        <span className="inline-flex items-center gap-50 rounded-8 bg-surface-secondary-subtle px-100 py-75">
          <Icon icon={LockSimpleIcon} size={16} tone="secondary" />
          <Text variant="caption2" tone="secondary">
            {t('performance.privacy')}
          </Text>
        </span>
        <Button size="sm" icon={CaretDownIcon} onClick={() => toast({ tone: 'info', message: t('common.notAvailable') })}>
          {t('performance.lastWeek')}
        </Button>
      </header>
      {perf.error ? (
        <ErrorState onRetry={perf.reload} />
      ) : !d ? (
        <div className="grid grid-cols-1 gap-200 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-chart rounded-16" />
          ))}
        </div>
      ) : (
        <>
          <section aria-label={t('performance.title')} className="grid grid-cols-1 gap-200 sm:grid-cols-2 xl:grid-cols-4">
            <MetricTile
              icon={ChatTextIcon}
              value={fmt.duration(d.firstReply.youMin * 60_000, 'minute')}
              label={t('performance.kpi.firstReply')}
              context={t('performance.kpi.firstReplyCtx', { team: fmt.duration(d.firstReply.teamMin * 60_000, 'minute'), target: fmt.duration(d.firstReply.targetMin * 60_000, 'minute') })}
            />
            <MetricTile icon={HourglassMediumIcon} value={fmt.days(d.followUpGap.youDays)} label={t('performance.kpi.gap')} context={t('performance.kpi.gapCtx', { target: fmt.days(d.followUpGap.targetDays) })} warn />
            <MetricTile icon={WarningCircleIcon} value={fmt.number(d.stale.count)} label={t('performance.kpi.stale', { days: fmt.number(d.stale.days) })} context={list(d.stale.leadIds)} warn to="/leads?stale=1" />
            <MetricTile icon={TrendUpIcon} value={fmt.days(d.newToVisit.youDays)} label={t('performance.kpi.speed')} context={t('performance.kpi.speedCtx', { team: fmt.days(d.newToVisit.teamDays) })} />
          </section>
          <div className="grid grid-cols-1 gap-300 xl:grid-cols-[minmax(0,1fr)_var(--spacing-panel)]">
            <div className="flex min-w-0 flex-col gap-300">
              <ChartCard
                id="reply-chart"
                title={t('performance.chart.title')}
                subtitle={t('performance.chart.subtitle', { target: fmt.duration(d.firstReply.targetMin * 60_000, 'minute') })}
                table={{
                  columns: [t('performance.chart.day'), t('performance.chart.minutes'), t('performance.chart.under')],
                  rows: d.firstReplyByDay.map((x) => [fmt.weekday(parse(x.date), 'long'), x.minutes === null ? t('common.weekend') : fmt.number(x.minutes), x.minutes === null ? '—' : x.minutes <= d.firstReply.targetMin ? t('common.yes') : t('common.no')]),
                }}
              >
                <VBarChart
                  ariaLabel={t('performance.chart.title')}
                  max={20}
                  target={d.firstReply.targetMin}
                  ticks={[20, 15, 10, 5, 0].map((v) => ({ value: v, label: v === 20 ? t('performance.chart.yMax', { value: fmt.number(v) }) : fmt.number(v) }))}
                  data={d.firstReplyByDay.map((x) => ({ label: fmt.weekday(parse(x.date)), value: x.minutes, display: x.minutes === null ? '' : fmt.number(x.minutes), emptyLabel: t('common.weekend') }))}
                />
              </ChartCard>
              <ChartCard
                id="calls-chart"
                icon={<IconTile icon={PhoneIcon} tone="info" bg="bg-surface-info-subtle" size="sm" />}
                title={t('performance.calls.title', { count: fmt.number(d.calls.total) })}
                subtitle={t('performance.calls.subtitle', { avg: fmt.minSec(d.calls.avgSec), pct: fmt.percent(d.calls.reachedPct) })}
                table={{ columns: [t('performance.calls.outcome'), t('performance.calls.count')], rows: d.calls.byOutcome.map((o) => [t(`callLog.outcome.${o.outcome}`), fmt.number(o.count)]) }}
              >
                <HBarChart ariaLabel={t('performance.calls.title', { count: fmt.number(d.calls.total) })} data={d.calls.byOutcome.map((o) => ({ label: t(`callLog.outcome.${o.outcome}`), value: o.count, display: fmt.number(o.count) }))} />
              </ChartCard>
            </div>
            <div className="flex min-w-0 flex-col gap-300">
              <Card aria-labelledby="tips-title" className="flex flex-col gap-100">
                <span className="flex items-center gap-75">
                  <IconTile icon={LightningIcon} tone="warning" bg="bg-surface-warning-subtle" size="sm" />
                  <Text as="h2" id="tips-title" variant="title2">
                    {t('performance.tips.title')}
                  </Text>
                </span>
                <ul className="flex flex-col gap-100">
                  <li className="flex flex-col gap-25 rounded-12 bg-surface-primary px-200 py-100">
                    <Text variant="title4">{t('performance.tips.t1')}</Text>
                    <Text variant="caption5" tone="tertiary">
                      {t('performance.tips.t1Body', { a: fmt.number(d.tips.quietNoVisit.noVisit), b: fmt.number(d.tips.quietNoVisit.quiet) })}
                    </Text>
                  </li>
                  <li className="flex flex-col gap-25 rounded-12 bg-surface-primary px-200 py-100">
                    <Text variant="title4">{t('performance.tips.t2', { minutes: fmt.count(d.firstReply.targetMin, 'minute') })}</Text>
                    <Text variant="caption5" tone="tertiary">
                      {t('performance.tips.t2Body', { count: d.tips.slowReplies.count, n: fmt.number(d.tips.slowReplies.count), time: fmt.time(atTime(new Date(), d.tips.slowReplies.afterHour)) })}
                    </Text>
                  </li>
                  <li className="flex flex-col gap-50 rounded-12 bg-surface-primary px-200 py-100">
                    <Text variant="title4">{t('performance.tips.t3', { names: list(d.tips.stale.leadIds) })}</Text>
                    <Text variant="caption5" tone="tertiary">
                      {t('performance.tips.t3Body', { from: fmt.number(d.tips.stale.minDays), to: fmt.number(d.tips.stale.maxDays) })}
                    </Text>
                    <LinkButton to="/leads?stale=1" variant="tertiary" size="sm" icon={ArrowRightIcon} iconDirectional className="self-start">
                      {t('performance.tips.open')}
                    </LinkButton>
                  </li>
                </ul>
              </Card>
              <Card aria-labelledby="deals-title" className="flex flex-col gap-200">
                <Text as="h2" id="deals-title" variant="title2">
                  {t('performance.deals', { done: fmt.number(d.deals.done), total: fmt.number(d.deals.total) })}
                </Text>
                <ProgressBar value={d.deals.done} max={d.deals.total} label={t('today.target.progress', { done: fmt.number(d.deals.done), total: fmt.number(d.deals.total) })} />
                <ul className="flex flex-col gap-200">
                  {d.deals.recent.slice(0, 3).map((deal) => (
                    <li key={deal.id} className="flex items-center gap-100">
                      <Avatar name={deal.name[lang]} size="sm" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <Text variant="title4">{deal.name[lang]}</Text>
                        <Text variant="caption5" tone="tertiary">
                          {t('performance.closed', { project: projects[deal.projectId]?.name[lang] ?? '', date: fmt.dayMonth(parse(deal.closedAt)) })}
                        </Text>
                      </span>
                      <Text variant="body4">
                        <bdi>{fmt.price(deal.amount)}</bdi>
                      </Text>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </div>
        </>
      )}
    </>
  );
}
