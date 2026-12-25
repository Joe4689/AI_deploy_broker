import { InfoIcon, ReceiptIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { ltr } from '@/core/format';
import { addDays, calendarDaysBetween, parse, toDay } from '@/core/logic/dates';
import type { AiCost, AiCosts } from '@/core/types';
import { ChartCard, HBarChart } from '../../components/charts/Charts';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { SegmentedControl } from '../../components/ui/Controls';
import { Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../../components/ui/Display';
import { Input } from '../../components/ui/Field';
import { useAiCosts } from '../../data/hooks';
import { RoleGate } from '../../features/team/shared';
import { useNow } from '../../hooks/misc';
import { useLocale, useT } from '../../i18n/LocaleProvider';

const DAYS = { today: 1, week: 7, month: 30 };
/** A longer period shows one bar per month. */
const MAX_DAY_BARS = 31;

type Period = keyof typeof DAYS | 'custom';
type Dates = Record<'from' | 'to', string>;

const isValid = ({ from, to }: Dates) => from !== '' && to !== '' && from <= to;

function byMonth(days: AiCosts['days']): AiCosts['days'] {
  const months = new Map<string, AiCost>();
  for (const { date, ...day } of days) {
    const first = `${date.slice(0, 7)}-01`;
    const sum = months.get(first) ?? { costUsd: 0, calls: 0, callsWithoutCost: 0 };
    months.set(first, {
      costUsd: sum.costUsd + day.costUsd,
      calls: sum.calls + day.calls,
      callsWithoutCost: sum.callsWithoutCost + day.callsWithoutCost,
    });
  }
  return [...months].map(([date, sum]) => ({ date, ...sum }));
}

function CostChart({ id, title, column, rows }: { id: string; title: string; column: string; rows: (AiCost & { label: string })[] }) {
  const t = useT();
  const { fmt } = useLocale();
  return (
    <ChartCard
      id={id}
      title={title}
      subtitle={t('costs.onlyUsed')}
      table={{
        columns: [column, t('costs.cost'), t('costs.callsColumn')],
        rows: rows.map((row) => [row.label, fmt.usd(row.costUsd), fmt.number(row.calls)]),
      }}
    >
      <HBarChart
        ariaLabel={`${title}: ${rows.map((row) => `${row.label} ${fmt.usd(row.costUsd)}`).join(' · ')}`}
        max={Math.max(...rows.map((row) => row.costUsd)) || 1}
        data={rows.map((row) => ({ label: row.label, value: row.costUsd, display: fmt.usd(row.costUsd) }))}
      />
    </ChartCard>
  );
}

function Costs({ costs: { total, models, days }, isLong }: { costs: AiCosts; isLong: boolean }) {
  const t = useT();
  const { fmt } = useLocale();
  if (total.calls === 0) {
    return <EmptyState icon={ReceiptIcon} tone="secondary" title={t('costs.emptyTitle')} body={t('costs.emptyBody')} />;
  }
  const modelLabel = (model: string) => (model.includes('/jev') ? t('costs.jev') : model.includes('/gpt') ? t('costs.gpt') : ltr(model));
  return (
    <>
      <Card aria-labelledby="costs-total" className="flex flex-col gap-50">
        <Text as="h2" id="costs-total" variant="title2">
          {t('costs.total')}
        </Text>
        <Text variant="heading4" className="tabular">
          {fmt.usd(total.costUsd)}
        </Text>
        <Text variant="body6" tone="secondary">
          {t('costs.calls', { n: fmt.number(total.calls) })}
        </Text>
        {total.callsWithoutCost > 0 ? (
          <Text variant="body6" tone="warning">
            {t('costs.withoutCost', { n: fmt.number(total.callsWithoutCost) })}
          </Text>
        ) : null}
      </Card>
      <div className="grid grid-cols-1 items-start gap-300 lg:grid-cols-2">
        <CostChart
          id="costs-days"
          title={t(isLong ? 'costs.byMonth' : 'costs.byDay')}
          column={t(isLong ? 'costs.monthColumn' : 'costs.day')}
          rows={(isLong ? byMonth(days) : days).map((row) => ({ ...row, label: isLong ? fmt.monthYear(parse(`${row.date}T00:00`)) : fmt.dayMonth(parse(`${row.date}T00:00`)) }))}
        />
        <CostChart id="costs-models" title={t('costs.byModel')} column={t('costs.model')} rows={models.map((row) => ({ ...row, label: modelLabel(row.model) }))} />
      </div>
    </>
  );
}

function CostsView() {
  const t = useT();
  const today = toDay(useNow(60_000));
  const [period, setPeriod] = useState<Period>('month');
  const lastDays = (count: number): Dates => ({ from: toDay(addDays(parse(`${today}T00:00`), 1 - count)), to: today });
  const [custom, setCustom] = useState<Dates>(() => lastDays(DAYS.month));
  const dates = period === 'custom' ? custom : lastDays(DAYS[period]);
  const { data: costs, error, reload } = useAiCosts(isValid(dates) ? dates : null);

  return (
    <>
      <PageHeader title={t('costs.title')} subtitle={t('costs.subtitle')} />
      <div className="flex flex-wrap items-start gap-200">
        <SegmentedControl
          label={t('costs.period')}
          value={period}
          onChange={setPeriod}
          options={(['today', 'week', 'month', 'custom'] as const).map((value) => ({ value, label: t(`costs.${value}`) }))}
        />
        {period === 'custom'
          ? (['from', 'to'] as const).map((edge) => (
              <Input
                key={edge}
                type="date"
                label={t(`costs.${edge}`)}
                value={custom[edge]}
                max={today}
                onChange={(e) => setCustom((current) => ({ ...current, [edge]: e.target.value }))}
                error={edge === 'to' && custom.from && custom.to && !isValid(custom) ? t('costs.wrongOrder') : undefined}
              />
            ))
          : null}
      </div>
      {!isValid(dates) ? null : error ? (
        <ErrorState onRetry={reload} />
      ) : !costs ? (
        <Skeleton className="h-chart rounded-16" />
      ) : (
        <Costs costs={costs} isLong={calendarDaysBetween(parse(`${dates.from}T00:00`), parse(`${dates.to}T00:00`)) >= MAX_DAY_BARS} />
      )}
      <Text variant="body6" tone="secondary" className="inline-flex items-start gap-50">
        <Icon icon={InfoIcon} size={16} tone="secondary" className="mt-25" />
        {t('costs.note')}
      </Text>
    </>
  );
}

/** What the paid AI models cost in a period. For team leaders only. */
export function CostsPage() {
  return (
    <RoleGate>
      <CostsView />
    </RoleGate>
  );
}
