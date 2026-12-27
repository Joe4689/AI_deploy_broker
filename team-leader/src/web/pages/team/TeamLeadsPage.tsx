import {
  ArrowCounterClockwiseIcon,
  ArrowsClockwiseIcon,
  BellIcon,
  ClockIcon,
  DotsThreeIcon,
  FireIcon,
  FunnelIcon,
  GearSixIcon,
  GlobeIcon,
  MagnifyingGlassIcon,
  TagIcon,
  TrophyIcon,
  UsersThreeIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, getMockMode, isMockApi } from '@/core/api';
import { parse } from '@/core/logic/dates';
import { isUnreplied, minutesWaiting } from '@/core/logic/team';
import { STAGES, type Bucket, type Lead, type LeadSource, type LeadStage, type TeamLeadQuery, type TeamTab } from '@/core/types';
import { LeadScoreBadge } from '../../components/ai/AI';
import { SourceIcon, StageTag } from '../../components/lead/Lead';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Controls';
import { Avatar, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../../components/ui/Display';
import { FilterMenu } from '../../components/ui/FilterMenu';
import { Pagination } from '../../components/ui/Navigation';
import { MenuItem, Popover } from '../../components/ui/Popover';
import { Tabs } from '../../components/ui/Tabs';
import { useToast } from '../../components/ui/Toast';
import { TEAM_WRITE_PREFIXES, useTeamLeads } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { projectName, type DescribeCtx } from '../../lib/describe';
import { useDescribe } from '../../lib/useDescribe';
import { ScoreLeadsButton, ScoringStatus } from '../../features/scoring/ScoreLeads';
import { useTeamOverlays } from '../../features/team/TeamOverlays';
import { RoleGate } from '../../features/team/shared';
import { firstNameOf, useBrokerMap, useOnline } from '../../features/team/teamUtils';

const PAGE_SIZE = 8;
const TABS: TeamTab[] = ['all', 'unreplied', 'stale', 'won'];
const SOURCES: LeadSource[] = ['facebook', 'portal', 'referral', 'whatsapp'];
const BUCKETS: Bucket[] = ['hot', 'warm', 'cold'];

/** Within the hour: "42 min ago"; earlier today: "Today, 9:12 AM"; older: relative day. */
function lastTouch(ctx: DescribeCtx, iso: string): string {
  const at = parse(iso);
  const mins = (ctx.now.getTime() - at.getTime()) / 60_000;
  if (mins >= 60 && at.toDateString() === ctx.now.toDateString()) return ctx.t('team.leads.todayAt', { time: ctx.fmt.time(at) });
  return ctx.fmt.relative(at, ctx.now);
}

function FirstReply({ lead }: { lead: Lead }) {
  const ctx = useDescribe();
  if (!lead.assignedTo) return <Text variant="body6" tone="tertiary">—</Text>;
  if (isUnreplied(lead) && lead.outcome === 'open') {
    return (
      <span className="inline-flex items-center gap-50">
        <Icon icon={WarningCircleIcon} size={16} tone="error" />
        <Text variant="body5" tone="error" className="whitespace-nowrap">
          {ctx.t('team.leads.noReply', { wait: ctx.fmt.minutes(minutesWaiting(lead, ctx.now)) })}
        </Text>
      </span>
    );
  }
  const min = lead.firstReplyMin ?? null;
  return (
    <span className="inline-flex items-center gap-50">
      <Icon icon={ClockIcon} size={16} tone={min !== null && min > 15 ? 'warning' : 'subtle'} />
      <Text variant="body6" tone={min !== null && min > 15 ? 'warning' : 'secondary'}>
        {min === null ? '—' : ctx.fmt.minutes(min)}
      </Text>
    </span>
  );
}

function Row({ lead, selected, onToggle, online }: { lead: Lead; selected: boolean; onToggle: () => void; online: boolean }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const brokers = useBrokerMap();
  const { openReassign } = useTeamOverlays();
  const owner = brokers[lead.assignedTo]?.broker;
  const won = lead.outcome === 'won';
  const name = lead.name[ctx.lang];
  const nudge = async () => {
    if (!owner) return;
    await api.team.nudge(owner.id, [lead.id]);
    invalidate('team');
    toast({ message: t('team.states.nudged', { name: owner.name[ctx.lang] }) });
  };
  return (
    <tr className={cn('border-b border-border-primary transition-colors duration-150 last:border-0', selected ? 'bg-surface-primary-selected' : 'hover:bg-surface-secondary-selected')}>
      <td className="ps-200">{won ? null : <Checkbox checked={selected} onChange={onToggle} label={t('team.leads.selectRow', { name })} hideLabel />}</td>
      <td className="py-100 ps-100 pe-100">
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-50">
            <Link to={`/leads/${lead.id}`} className="text-title4 text-text-primary hover:underline">
              {name}
            </Link>
            <SourceIcon source={lead.source} />
          </span>
          <Text variant="caption5" tone="tertiary">
            {owner || won ? `${projectName(ctx, lead.projectId)} · ${ctx.fmt.priceRange(lead.budget.min, lead.budget.max)}` : t('team.leads.noAssignment')}
          </Text>
        </span>
      </td>
      <td className="px-100 py-100">
        <LeadScoreBadge score={lead.score} />
      </td>
      <td className="px-100 py-100">
        <StageTag stage={lead.stage} withProgress={false} />
      </td>
      <td className="px-100 py-100">
        {owner ? (
          <span className="flex items-center gap-75">
            <Avatar name={owner.name[ctx.lang]} size="sm" />
            <Text variant="body5" className="whitespace-nowrap">
              {owner.name[ctx.lang]}
            </Text>
          </span>
        ) : (
          <span className="flex items-center gap-75">
            <span className="inline-flex size-avatar-sm items-center justify-center rounded-full border border-dashed border-border-tertiary">
              <Icon icon={UsersThreeIcon} size={14} tone="subtle" />
            </span>
            <Text variant="body5" tone="secondary" className="whitespace-nowrap">
              {t('team.leads.pool')}
            </Text>
          </span>
        )}
      </td>
      <td className="px-100 py-100">
        <FirstReply lead={lead} />
      </td>
      <td className="px-100 py-100">
        <Text variant="body6" tone="secondary" className="whitespace-nowrap">
          {won && lead.closedAt ? t('team.leads.won', { date: ctx.fmt.dayMonth(parse(lead.closedAt)) }) : lastTouch(ctx, lead.lastActivityAt)}
        </Text>
      </td>
      <td className="py-100 ps-100 pe-200">
        <span className="flex items-center justify-end gap-50">
          {won ? (
            <Icon icon={TrophyIcon} size={18} tone="success" />
          ) : !owner ? (
            <Button size="sm" disabled={!online} onClick={() => openReassign([lead.id])}>
              {t('team.leads.assign')}
            </Button>
          ) : isUnreplied(lead) ? (
            <Button size="sm" disabled={!online} onClick={() => openReassign([lead.id])}>
              {t('team.leads.reassign')}
            </Button>
          ) : null}
          {won ? null : (
            <Popover
              role="menu"
              align="end"
              label={t('common.moreActions')}
              trigger={(props) => (
                <button type="button" {...props} aria-label={`${t('common.moreActions')} · ${name}`} className="inline-flex rounded-full p-25 hover:bg-surface-primary-hover">
                  <Icon icon={DotsThreeIcon} size={20} tone="subtle" />
                </button>
              )}
            >
              {(close) => (
                <>
                  <MenuItem
                    icon={<Icon icon={ArrowsClockwiseIcon} size={16} tone="secondary" />}
                    disabled={!online}
                    onSelect={() => {
                      close();
                      openReassign([lead.id]);
                    }}
                  >
                    {owner ? t('team.leads.reassign') : t('team.leads.assign')}
                  </MenuItem>
                  {owner ? (
                    <MenuItem
                      icon={<Icon icon={BellIcon} size={16} tone="secondary" />}
                      disabled={!online}
                      onSelect={() => {
                        close();
                        void nudge();
                      }}
                    >
                      {t('team.today.attention.nudge', { name: firstNameOf(owner.name[ctx.lang]) })}
                    </MenuItem>
                  ) : null}
                </>
              )}
            </Popover>
          )}
        </span>
      </td>
    </tr>
  );
}

function TeamLeads() {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const online = useOnline();
  const brokers = useBrokerMap();
  const { openReassign } = useTeamOverlays();
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<string[]>([]);
  const aiOn = !isMockApi || getMockMode() !== 'ai-off';

  const tab = (TABS.includes(params.get('tab') as TeamTab) ? params.get('tab') : 'all') as TeamTab;
  const query: TeamLeadQuery = {
    tab,
    q: params.get('q') ?? undefined,
    brokerId: params.get('broker') ?? undefined,
    bucket: (params.get('score') as Bucket | null) ?? undefined,
    stage: params.get('stage') ? (Number(params.get('stage')) as LeadStage) : undefined,
    source: (params.get('source') as LeadSource | null) ?? undefined,
  };
  const leads = useTeamLeads(query);
  const page = Math.max(1, Number(params.get('page') ?? 1));
  const rows = useMemo(() => leads.data?.rows ?? [], [leads.data]);
  const counts = leads.data?.counts;
  const pageItems = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const selectable = pageItems.filter((l) => l.outcome !== 'won');
  const allOnPage = selectable.length > 0 && selectable.every((l) => selected.includes(l.id));
  const hasFilters = Boolean(query.q || query.brokerId || query.bucket || query.stage || query.source);

  const set = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '' || (k === 'tab' && v === 'all')) next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
    if (!('page' in patch)) setSelected([]);
  };
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const returnToPool = async () => {
    const ids = selected;
    await api.team.returnToPool(ids);
    invalidate(...TEAM_WRITE_PREFIXES);
    setSelected([]);
    toast({ message: t('team.leads.returned', { count: ids.length, n: ctx.fmt.number(ids.length) }) });
  };
  const nudgeMany = async () => {
    const owners = [...new Set(rows.filter((l) => selected.includes(l.id) && l.assignedTo).map((l) => l.assignedTo))];
    for (const id of owners) await api.team.nudge(id, rows.filter((l) => selected.includes(l.id) && l.assignedTo === id).map((l) => l.id));
    invalidate('team');
    const names = owners.map((id) => brokers[id]?.broker.name[ctx.lang] ?? '').join(ctx.lang === 'ar' ? '، ' : ', ');
    setSelected([]);
    toast({ message: t('team.leads.nudgedMany', { names }) });
  };
  const exportCsv = () => {
    const header = ['name', 'phone', 'project', 'stage', 'score', 'broker'];
    const lines = rows.map((l) => [l.name[ctx.lang], l.phone, projectName(ctx, l.projectId), t(`stage.${STAGES[l.stage - 1]}`), l.score.value?.score ?? '', brokers[l.assignedTo]?.broker.name[ctx.lang] ?? ''].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    const blob = new Blob([`${String.fromCharCode(0xfeff)}${[header.join(','), ...lines].join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `team-leads-${tab}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const brokerName = query.brokerId ? brokers[query.brokerId]?.broker.name[ctx.lang] : undefined;
  return (
    <>
      <PageHeader
        title={t('team.leads.title')}
        subtitle={t('team.leads.subtitle', { count: ctx.fmt.number(counts?.all ?? 0), brokers: ctx.fmt.number(Object.keys(brokers).length) })}
        actions={
          <>
            <Button icon={GearSixIcon} onClick={() => toast({ tone: 'info', message: t('common.notAvailable') })}>
              {t('team.leads.rules')}
            </Button>
            <Button variant="tertiary" onClick={exportCsv} disabled={rows.length === 0}>
              {t('team.leads.export')}
            </Button>
            <ScoreLeadsButton />
          </>
        }
      />
      <ScoringStatus />
      <Tabs
        idPrefix="team-leads"
        label={t('team.leads.tab.label')}
        value={tab}
        onChange={(v) => set({ tab: v })}
        tabs={TABS.map((k) => ({ value: k, label: t(`team.leads.tab.${k}`, { count: ctx.fmt.number(counts?.[k] ?? 0) }) }))}
      />
      <div className="flex flex-wrap items-center gap-75">
        <label className="flex min-w-card flex-1 items-center gap-75 rounded-8 border border-border-primary bg-surface-secondary px-100 py-75 focus-within:outline-2 focus-within:outline-surface-inverted sm:max-w-card">
          <Icon icon={MagnifyingGlassIcon} size={16} tone="subtle" />
          <span className="sr-only">{t('team.leads.search')}</span>
          <input value={query.q ?? ''} onChange={(e) => set({ q: e.target.value })} placeholder={t('team.leads.search')} className="min-w-0 flex-1 bg-transparent text-body6 text-text-primary placeholder:text-text-tertiary focus:outline-none" />
        </label>
        <FilterMenu
          icon={UsersThreeIcon}
          label={t('team.leads.broker', { value: t('team.leads.all') })}
          anyLabel={t('team.leads.all')}
          value={query.brokerId}
          valueLabel={brokerName ? t('team.leads.broker', { value: brokerName }) : undefined}
          options={Object.values(brokers).map((r) => ({ value: r.broker.id, label: r.broker.name[ctx.lang] }))}
          onChange={(v) => set({ broker: v })}
        />
        {aiOn ? (
          <FilterMenu
            icon={FireIcon}
            label={t('team.leads.score', { value: t('team.leads.any') })}
            anyLabel={t('team.leads.any')}
            value={query.bucket}
            valueLabel={query.bucket ? t('team.leads.score', { value: t(`bucket.${query.bucket}`) }) : undefined}
            options={BUCKETS.map((b) => ({ value: b, label: t(`bucket.${b}`) }))}
            onChange={(v) => set({ score: v })}
          />
        ) : null}
        <FilterMenu
          icon={TagIcon}
          label={t('team.leads.stage', { value: t('team.leads.any') })}
          anyLabel={t('team.leads.any')}
          value={query.stage}
          valueLabel={query.stage ? t('team.leads.stage', { value: t(`stage.${STAGES[query.stage - 1]}`) }) : undefined}
          options={STAGES.map((s, i) => ({ value: (i + 1) as LeadStage, label: t(`stage.${s}`) }))}
          onChange={(v) => set({ stage: v ? String(v) : undefined })}
        />
        <FilterMenu
          icon={GlobeIcon}
          label={t('team.leads.source', { value: t('team.leads.any') })}
          anyLabel={t('team.leads.any')}
          value={query.source}
          valueLabel={query.source ? t('team.leads.source', { value: t(`source.${query.source}`) }) : undefined}
          options={SOURCES.map((s) => ({ value: s, label: t(`source.${s}`) }))}
          onChange={(v) => set({ source: v })}
        />
        <span className="flex-1" />
        <Text variant="caption2" tone="secondary">
          {aiOn ? t('team.leads.sorted') : t('team.leads.sortedActivity')}
        </Text>
      </div>

      {selected.length ? (
        <div role="region" aria-label={t('team.leads.selected', { count: selected.length, n: ctx.fmt.number(selected.length) })} className="flex flex-wrap items-center gap-100 rounded-12 bg-surface-inverted px-200 py-100">
          <Text variant="title4" tone="inverted" className="flex-1">
            {t('team.leads.selected', { count: selected.length, n: ctx.fmt.number(selected.length) })}
          </Text>
          <button type="button" disabled={!online} onClick={() => openReassign(selected, () => setSelected([]))} className="inline-flex items-center gap-50 rounded-8 px-100 py-50 text-button-sm text-text-inverted hover:bg-surface-primary-hover/10 disabled:opacity-50">
            <Icon icon={ArrowsClockwiseIcon} size={16} tone="inverted" />
            {t('team.leads.bulkReassign')}
          </button>
          <button type="button" disabled={!online} onClick={() => void returnToPool()} className="inline-flex items-center gap-50 rounded-8 px-100 py-50 text-button-sm text-text-inverted hover:bg-surface-primary-hover/10 disabled:opacity-50">
            <Icon icon={ArrowCounterClockwiseIcon} size={16} tone="inverted" />
            {t('team.leads.returnPool')}
          </button>
          <button type="button" disabled={!online} onClick={() => void nudgeMany()} className="inline-flex items-center gap-50 rounded-8 px-100 py-50 text-button-sm text-text-inverted hover:bg-surface-primary-hover/10 disabled:opacity-50">
            <Icon icon={BellIcon} size={16} tone="inverted" />
            {t('team.leads.nudgeBrokers')}
          </button>
          <button type="button" aria-label={t('team.leads.clear')} onClick={() => setSelected([])} className="inline-flex rounded-full p-25 hover:bg-surface-primary-hover/10">
            <Icon icon={XIcon} size={18} tone="inverted" />
          </button>
        </div>
      ) : null}

      {leads.error ? (
        <ErrorState title={t('team.states.errorTitle')} body={t('team.states.errorBody')} onRetry={leads.reload} />
      ) : leads.loading ? (
        <Card className="flex flex-col gap-100">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-600" />
          ))}
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={FunnelIcon}
          tone="subtle"
          title={t('leads.emptyFilter.title')}
          body={t('leads.emptyFilter.bodyGeneric')}
          actions={hasFilters ? <Button onClick={() => setParams(tab === 'all' ? new URLSearchParams() : new URLSearchParams({ tab }), { replace: true })}>{t('leads.emptyFilter.clear')}</Button> : null}
        />
      ) : (
        <div className="flex flex-col gap-100 rounded-16 border border-border-primary bg-surface-secondary">
          <div className="overflow-x-auto">
            <table className="w-full min-w-table border-collapse">
              <thead>
                <tr className="border-b border-border-primary bg-surface-secondary-subtle">
                  <th scope="col" className="w-500 ps-200">
                    {selectable.length ? (
                      <Checkbox
                        checked={allOnPage}
                        onChange={() => setSelected((s) => (allOnPage ? s.filter((id) => !selectable.some((l) => l.id === id)) : [...new Set([...s, ...selectable.map((l) => l.id)])]))}
                        label={t('team.leads.selectAll')}
                        hideLabel
                      />
                    ) : null}
                  </th>
                  {(['lead', 'score', 'stage', 'assigned', 'firstReply', 'lastTouch'] as const).map((c) => (
                    <th key={c} scope="col" className={cn('py-100 text-start text-caption4 text-text-secondary', c === 'lead' ? 'ps-100 pe-100' : 'px-100')}>
                      {t(`team.leads.col.${c}`)}
                    </th>
                  ))}
                  <th scope="col" className="pe-200">
                    <span className="sr-only">{t('team.leads.col.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((lead) => (
                  <Row key={lead.id} lead={lead} online={online} selected={selected.includes(lead.id)} onToggle={() => toggle(lead.id)} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-border-primary px-200 py-100">
            <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} onPage={(p) => set({ page: String(p) })} />
          </div>
        </div>
      )}
    </>
  );
}

export function TeamLeadsPage() {
  return (
    <RoleGate>
      <TeamLeads />
    </RoleGate>
  );
}
