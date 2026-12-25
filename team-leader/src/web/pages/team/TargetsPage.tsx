import { CalendarBlankIcon, CheckCircleIcon, CheckIcon, InfoIcon, LockSimpleIcon, MinusIcon, PlusIcon, SparkleIcon, TrendUpIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { api, SplitMismatchError } from '@/core/api';
import { parse } from '@/core/logic/dates';
import { splitTotal, targetStatus } from '@/core/logic/team';
import type { TargetSplit } from '@/core/types';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Avatar, Card, ErrorState, PageHeader, Skeleton, Tag } from '../../components/ui/Display';
import { useToast } from '../../components/ui/Toast';
import { useTeamTargets } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { useDescribe } from '../../lib/useDescribe';
import { MiniBar, PaceTag, RoleGate } from '../../features/team/shared';
import { paceBar, useBrokerLabel, useBrokerMap, useOnline } from '../../features/team/teamUtils';

function Stepper({ value, onChange, name }: { value: number; onChange: (v: number) => void; name: string }) {
  const t = useT();
  const ctx = useDescribe();
  return (
    <span className="inline-flex items-center rounded-8 border border-border-primary bg-surface-secondary">
      <button type="button" aria-label={t('team.targets.decrease', { name })} disabled={value <= 0} onClick={() => onChange(value - 1)} className="inline-flex size-control items-center justify-center rounded-s-8 hover:bg-surface-primary-hover disabled:opacity-40">
        <Icon icon={MinusIcon} size={16} tone="default" />
      </button>
      <output aria-live="polite" aria-label={t('team.targets.targetLabel', { name })} className="w-500 text-center text-title4 tabular">
        {ctx.fmt.number(value)}
      </output>
      <button type="button" aria-label={t('team.targets.increase', { name })} onClick={() => onChange(value + 1)} className="inline-flex size-control items-center justify-center rounded-e-8 hover:bg-surface-primary-hover">
        <Icon icon={PlusIcon} size={16} tone="default" />
      </button>
    </span>
  );
}

function TargetsEditor({ split }: { split: TargetSplit }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const online = useOnline();
  const brokers = useBrokerMap();
  const label = useBrokerLabel();
  const [targets, setTargets] = useState<Record<string, number>>(() => Object.fromEntries(split.rows.map((r) => [r.brokerId, r.target])));
  const [busy, setBusy] = useState(false);
  const rows = split.rows.map((r) => ({ ...r, target: targets[r.brokerId] ?? r.target }));
  const total = splitTotal(rows);
  const ok = total === split.teamTarget;
  const gap = split.teamTarget - total;
  const closed = rows.reduce((s, r) => s + r.closed, 0);
  const min = rows.reduce((s, r) => s + r.projected.min, 0);
  const max = rows.reduce((s, r) => s + r.projected.max, 0);
  const dirty = split.rows.some((r) => targets[r.brokerId] !== r.target);
  const gapText = gap > 0 ? t('team.targets.short', { count: gap, n: ctx.fmt.number(gap) }) : t('team.targets.over', { count: -gap, n: ctx.fmt.number(-gap) });
  const splitText = t('team.targets.splitValue', { total: ctx.fmt.number(total), target: ctx.fmt.number(split.teamTarget) });

  const save = async () => {
    setBusy(true);
    try {
      await api.team.saveTargets(rows.map((r) => ({ brokerId: r.brokerId, target: r.target })));
      invalidate('team');
      toast({ message: t('team.targets.saved') });
    } catch (e) {
      if (e instanceof SplitMismatchError) toast({ tone: 'error', message: t('team.targets.toast', { split: splitText, gap: gapText }) });
      else toast({ tone: 'error', message: t('states.sectionError') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="grid grid-cols-1 gap-200 md:grid-cols-3">
        <Card className="flex flex-col gap-100">
          <span className="flex items-center gap-75">
            <Text variant="title5" tone="secondary" className="flex-1">
              {t('team.targets.teamTarget')}
            </Text>
            <Tag icon={<Icon icon={LockSimpleIcon} size={14} tone="secondary" />}>{t('team.targets.setBy')}</Tag>
          </span>
          <Text variant="heading3">{t('team.targets.deals', { count: ctx.fmt.number(split.teamTarget) })}</Text>
          <Text variant="caption5" tone="tertiary">
            {t('team.targets.value', { value: ctx.fmt.price(split.salesValue), by: split.setBy[ctx.lang] })}
          </Text>
        </Card>
        <section aria-live="polite" className={cn('flex flex-col gap-100 rounded-16 border p-300', ok ? 'border-border-secondary bg-surface-success-subtle' : 'border-border-action-primary bg-surface-warning-subtle')}>
          <Text variant="title5" tone={ok ? 'success' : 'warning'} className="inline-flex items-center gap-50">
            <Icon icon={ok ? CheckCircleIcon : WarningCircleIcon} size={18} tone={ok ? 'success' : 'warning'} />
            {ok ? t('team.targets.splitOk') : t('team.targets.splitBad')}
          </Text>
          <Text variant="heading3">{splitText}</Text>
          <Text variant="caption5" tone={ok ? 'tertiary' : 'warning'}>
            {ok ? t('team.targets.splitOkBody') : gapText}
          </Text>
        </section>
        <Card className="flex flex-col gap-100">
          <span className="flex items-center gap-75">
            <Icon icon={TrendUpIcon} size={18} tone="secondary" />
            <Text variant="title5" tone="secondary" className="flex-1">
              {t('team.targets.projected')}
            </Text>
            <Tag tone="ai" icon={<Icon icon={SparkleIcon} size={14} tone="ai" />}>
              {t('team.targets.estimate')}
            </Tag>
          </span>
          <Text variant="heading3">{t('team.targets.range', { min: ctx.fmt.number(min), max: ctx.fmt.number(max) })}</Text>
          <Text variant="caption5" tone="tertiary">
            {max >= split.teamTarget
              ? t('team.targets.projectedOk')
              : t('team.targets.projectedShort', { a: ctx.fmt.number(Math.max(0, split.teamTarget - max)), b: ctx.fmt.number(split.teamTarget - min) })}
          </Text>
        </Card>
      </div>

      <div className="overflow-x-auto rounded-16 border border-border-primary bg-surface-secondary">
        <table className="w-full min-w-table border-collapse">
          <thead>
            <tr className="border-b border-border-primary bg-surface-secondary-subtle">
              {(['broker', 'target', 'closed', 'progress', 'projected', 'status'] as const).map((c, i) => (
                <th key={c} scope="col" className={cn('py-100 text-start text-caption4 text-text-secondary', i === 0 ? 'ps-300 pe-100' : 'px-100', c === 'progress' && 'w-1/4')}>
                  {t(`team.targets.col.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const b = brokers[r.brokerId]?.broker;
              if (!b) return null;
              const status = targetStatus(r);
              const pct = r.target ? r.closed / r.target : 0;
              return (
                <tr key={r.brokerId} className="border-b border-border-primary">
                  <td className="py-100 ps-300 pe-100">
                    <span className="flex items-center gap-100">
                      <Avatar name={b.name[ctx.lang]} />
                      <span className="flex flex-col">
                        <Text variant="title4">{label(b)}</Text>
                        <Text variant="caption5" tone="tertiary">
                          {t(`team.level.${b.level}`)}
                        </Text>
                      </span>
                    </span>
                  </td>
                  <td className="px-100 py-100">
                    <Stepper value={r.target} name={b.name[ctx.lang]} onChange={(v) => setTargets((s) => ({ ...s, [r.brokerId]: Math.max(0, v) }))} />
                  </td>
                  <td className="px-100 py-100">
                    <Text variant="title4">{ctx.fmt.number(r.closed)}</Text>
                  </td>
                  <td className="px-100 py-100">
                    <span className="flex items-center gap-100">
                      <MiniBar value={r.closed} max={r.target} fill={paceBar[status]} />
                      <Text variant="body6" tone="secondary" className="w-500 text-end tabular">
                        {ctx.fmt.percent(pct)}
                      </Text>
                    </span>
                  </td>
                  <td className="px-100 py-100">
                    <Text variant="body6">{r.projected.min === r.projected.max ? ctx.fmt.number(r.projected.max) : t('team.targets.range', { min: ctx.fmt.number(r.projected.min), max: ctx.fmt.number(r.projected.max) })}</Text>
                  </td>
                  <td className="px-100 py-100">
                    <PaceTag status={status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-surface-secondary-subtle">
              <th scope="row" className="py-200 ps-300 pe-100 text-start">
                <Text variant="title4">{t('team.targets.total')}</Text>
              </th>
              <td className="px-100 py-200">
                <Text variant="title4" tone={ok ? 'success' : 'warning'}>
                  {splitText}
                </Text>
              </td>
              <td className="px-100 py-200">
                <Text variant="title4">{ctx.fmt.number(closed)}</Text>
              </td>
              <td colSpan={3} className="px-100 py-200">
                <Text variant="body6" tone="secondary">
                  {t('team.targets.totalPct', { pct: ctx.fmt.percent(split.teamTarget ? closed / split.teamTarget : 0) })}
                </Text>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-200">
        <Text variant="caption5" tone="tertiary" className="inline-flex flex-1 items-center gap-50">
          <Icon icon={InfoIcon} size={14} tone="subtle" />
          {t('team.targets.info', { when: `${ctx.fmt.weekday(parse(split.savedAt), 'long')} ${ctx.fmt.dayMonth(parse(split.savedAt))}` })}
        </Text>
        <Button variant="tertiary" disabled={!dirty} onClick={() => setTargets(Object.fromEntries(split.rows.map((r) => [r.brokerId, r.target])))}>
          {t('team.targets.reset')}
        </Button>
        <Button variant="primary" icon={CheckIcon} loading={busy} disabled={!online || busy} onClick={() => void save()}>
          {t('team.targets.save')}
        </Button>
      </div>
    </>
  );
}

function Targets() {
  const t = useT();
  const ctx = useDescribe();
  const targets = useTeamTargets();
  const split = targets.data;
  return (
    <>
      <PageHeader
        title={t('team.targets.title')}
        subtitle={split ? t('team.targets.subtitle', { from: ctx.fmt.dayMonthLong(parse(split.start)), to: ctx.fmt.dayMonthLong(parse(split.end)) }) : undefined}
        actions={
          split ? (
            <span className="inline-flex items-center gap-75 rounded-8 border border-border-primary bg-surface-secondary px-100 py-75">
              <Icon icon={CalendarBlankIcon} size={16} tone="secondary" />
              <Text variant="title5">{split.quarter[ctx.lang]}</Text>
            </span>
          ) : null
        }
      />
      {targets.error ? (
        <ErrorState title={t('team.states.errorTitle')} body={t('team.states.errorBody')} onRetry={targets.reload} />
      ) : !split ? (
        <div className="flex flex-col gap-200">
          <div className="grid grid-cols-1 gap-200 md:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-900 rounded-16" />
            ))}
          </div>
          <Skeleton className="h-chart rounded-16" />
        </div>
      ) : (
        <TargetsEditor key={split.savedAt} split={split} />
      )}
    </>
  );
}

export function TargetsPage() {
  return (
    <RoleGate>
      <Targets />
    </RoleGate>
  );
}
