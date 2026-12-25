import { ArrowsDownUpIcon, CaretRightIcon, FunnelIcon, KanbanIcon, ListIcon, MagnifyingGlassIcon, PhoneIcon, UploadSimpleIcon, WhatsappLogoIcon, CalendarCheckIcon, BuildingsIcon } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { calendarDaysBetween, parse } from '@/core/logic/dates';
import { filterLeads, quickCounts, sortLeads, type LeadSort, type QuickFilter } from '@/core/logic/leads';
import { STAGES, type Lead, type LeadSource, type LeadStage } from '@/core/types';
import { getMockMode, isMockApi } from '@/core/api';
import { useOverlays } from '../app/OverlayProvider';
import { LeadScoreBadge } from '../components/ai/AI';
import { SourceIcon, StageTag, TurnIcon, TurnLegend } from '../components/lead/Lead';
import { turnOf } from '../components/lead/leadUtils';
import { DirIcon, Icon } from '../components/primitives/Icon';
import { Ltr } from '../components/primitives/Bidi';
import { Text } from '../components/primitives/Text';
import { Button } from '../components/ui/Button';
import { Checkbox, Chip, SegmentedControl } from '../components/ui/Controls';
import { Avatar, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../components/ui/Display';
import { AppliedFilter, FilterMenu } from '../components/ui/FilterMenu';
import { Pagination } from '../components/ui/Navigation';
import { ScoreLeadsButton, ScoringStatus } from '../features/scoring/ScoreLeads';
import { useToast } from '../components/ui/Toast';
import { useLeads, useProjects } from '../data/hooks';
import { pron, useT } from '../i18n/LocaleProvider';
import { leadName, projectName, type DescribeCtx } from '../lib/describe';
import { useDescribe } from '../lib/useDescribe';

const PAGE_SIZE = 8;
const SOURCES: LeadSource[] = ['facebook', 'portal', 'referral', 'whatsapp'];

function waitingText(ctx: DescribeCtx, lead: Lead): string {
  const since = parse(lead.waiting.since);
  const ago = ctx.fmt.relative(since, ctx.now);
  const wait = ctx.fmt.duration(ctx.now.getTime() - since.getTime(), lead.waiting.kind === 'no_reply' || lead.waiting.kind === 'quiet_after_prices' ? 'day' : undefined);
  const p = pron(lead.gender);
  switch (lead.waiting.kind) {
    case 'replied':
      return ctx.t(`leads.waiting.replied.${p}`, { ago });
    case 'visit':
      return ctx.t('leads.waiting.visit', { when: `${ctx.fmt.weekdayDayMonth(since)}${ctx.lang === 'ar' ? '، ' : ', '}${ctx.fmt.time(since)}` });
    case 'opened_brochure':
      return ctx.t('leads.waiting.opened_brochure', { ago });
    case 'waiting_on_you':
      return ctx.t('leads.waiting.waiting_on_you', { wait });
    case 'no_first_reply':
      return ctx.t('leads.waiting.no_first_reply', { wait });
    case 'no_reply':
      return ctx.t(`leads.waiting.no_reply.${p}`, { wait });
    case 'quiet_after_prices':
      return ctx.t('leads.waiting.quiet_after_prices', { wait });
  }
}

function NextStepButton({ lead }: { lead: Lead }) {
  const t = useT();
  const navigate = useNavigate();
  const { startCall } = useOverlays();
  if (lead.score.note === 'do_not_contact') return null;
  const kind = lead.score.value?.nextAction?.kind ?? 'call';
  const label = t(`nextAction.button.${kind}`);
  if (kind === 'call_offer_visit') {
    return (
      <Button size="sm" variant="primary" icon={PhoneIcon} onClick={() => startCall(lead.id, lead.phone)}>
        {label}
      </Button>
    );
  }
  if (kind === 'confirm_visit') return <Button size="sm" icon={CalendarCheckIcon} onClick={() => navigate(`/chats/${lead.id}`)}>{label}</Button>;
  if (kind === 'send_units') return <Button size="sm" icon={BuildingsIcon} onClick={() => navigate(`/leads/${lead.id}/matches`)}>{label}</Button>;
  if (kind === 'follow_up' || kind === 're_engage') return <Button size="sm" icon={WhatsappLogoIcon} onClick={() => navigate(`/chats/${lead.id}`)}>{label}</Button>;
  return (
    <Button size="sm" icon={PhoneIcon} onClick={() => startCall(lead.id, lead.phone)}>
      {label}
    </Button>
  );
}

function LeadRow({ lead, selectable }: { lead: Lead; selectable: boolean }) {
  const t = useT();
  const ctx = useDescribe();
  const navigate = useNavigate();
  const turn = turnOf(lead, ctx.now);
  return (
    <tr
      className="cursor-pointer border-b border-border-primary transition-colors duration-150 last:border-0 hover:bg-surface-secondary-selected"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button,a,input')) return;
        navigate(`/leads/${lead.id}`);
      }}
    >
      {selectable ? (
        <td className="ps-200">
          <Checkbox checked={false} onChange={() => undefined} label={leadName(ctx, lead)} hideLabel />
        </td>
      ) : null}
      <td className="py-100 ps-200 pe-100">
        <span className="flex items-center gap-100">
          <Avatar name={leadName(ctx, lead)} size="md" />
          <span className="flex min-w-0 flex-col">
            <span className="flex items-center gap-50">
              <Link to={`/leads/${lead.id}`} aria-label={t('leads.open', { name: leadName(ctx, lead) })} className="text-title4 text-text-primary hover:underline">
                {leadName(ctx, lead)}
              </Link>
              <SourceIcon source={lead.source} />
            </span>
            <Text variant="caption5" tone="tertiary">
              <Ltr>{ctx.fmt.phone(lead.phone)}</Ltr>
            </Text>
          </span>
        </span>
      </td>
      <td className="px-100 py-100">
        <span className="flex flex-col">
          <Text variant="body5">{projectName(ctx, lead.projectId)}</Text>
          <Text variant="caption5" tone="tertiary">
            {ctx.fmt.priceRange(lead.budget.min, lead.budget.max)}
          </Text>
        </span>
      </td>
      <td className="px-100 py-100">
        <StageTag stage={lead.stage} />
      </td>
      <td className="px-100 py-100">
        <LeadScoreBadge score={lead.score} />
      </td>
      <td className="px-100 py-100">
        <span className="flex items-center gap-50">
          <TurnIcon turn={turn} />
          <Text variant="body6" tone={turn === 'yoursLate' || turn === 'noFirstReply' ? 'warning' : 'secondary'} className="whitespace-nowrap">
            {waitingText(ctx, lead)}
          </Text>
        </span>
      </td>
      <td className="py-100 ps-100 pe-200">
        <span className="flex items-center justify-end gap-50">
          <NextStepButton lead={lead} />
          <Link to={`/leads/${lead.id}`} aria-label={t('leads.open', { name: leadName(ctx, lead) })} className="rounded-full p-25 hover:bg-surface-primary-hover">
            <DirIcon icon={CaretRightIcon} size={18} tone="subtle" />
          </Link>
        </span>
      </td>
    </tr>
  );
}

export function LeadsPage() {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const leads = useLeads();
  const projects = useProjects();
  const aiOn = !isMockApi || getMockMode() !== 'ai-off';

  const quick = (params.get('quick') as QuickFilter | null) ?? 'all';
  const sort = (params.get('sort') as LeadSort | null) ?? (aiOn ? 'score' : 'activity');
  const projectId = params.get('project') ?? undefined;
  const source = (params.get('source') as LeadSource | null) ?? undefined;
  const stage = params.get('stage') ? (Number(params.get('stage')) as LeadStage) : undefined;
  const q = params.get('q') ?? '';
  const stale = params.get('stale') === '1';
  const view = params.get('view') === 'board' ? 'board' : 'list';
  const page = Math.max(1, Number(params.get('page') ?? 1));

  const set = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '' || (k === 'quick' && v === 'all')) next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  const counts = quickCounts(leads.data ?? []);
  const projectNames = useMemo(() => Object.fromEntries(Object.values(projects).map((p) => [p.id, [p.name.en, p.name.ar]])), [projects]);
  const filtered = useMemo(() => {
    let list = filterLeads(leads.data ?? [], { q, quick, projectId, source, stage }, projectNames);
    if (stale) list = list.filter((l) => l.lastInboundAt && calendarDaysBetween(parse(l.lastInboundAt), ctx.now) >= 4);
    return sortLeads(list, sort, aiOn);
  }, [leads.data, q, quick, projectId, source, stage, projectNames, stale, sort, aiOn, ctx.now]);
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  // Bulk selection lives on Team leads; My work is the leader's own list.
  const selectable = false;
  const hasFilters = quick !== 'all' || projectId || source || stage || q || stale;
  const firstFilterName = quick !== 'all' ? t(`bucket.${quick}` as string) : projectId ? projectName(ctx, projectId) : stage ? t(`stage.${STAGES[stage - 1]}`) : '';

  return (
    <>
      <PageHeader
        title={t('leads.title')}
        subtitle={t(aiOn ? 'leads.subtitle' : 'leads.subtitleActivity', { count: ctx.fmt.number(counts.all) })}
        actions={
          <>
            <SegmentedControl
              label={t('leads.title')}
              value={view}
              onChange={(v) => set({ view: v === 'list' ? undefined : v })}
              options={[
                { value: 'list', label: <><Icon icon={ListIcon} size={16} tone="inherit" />{t('leads.list')}</> },
                { value: 'board', label: <><Icon icon={KanbanIcon} size={16} tone="inherit" />{t('leads.board')}</> },
              ]}
            />
            <Button icon={UploadSimpleIcon} onClick={() => toast({ tone: 'info', message: t('common.notAvailable') })}>
              {t('leads.import')}
            </Button>
            <ScoreLeadsButton />
          </>
        }
      />
      <ScoringStatus />
      <Card className="flex flex-col gap-100 p-200">
        <div className="flex flex-wrap items-center gap-75">
          <label className="flex min-w-card flex-1 items-center gap-75 rounded-8 bg-surface-secondary-subtle px-100 py-75 focus-within:outline-2 focus-within:outline-surface-inverted sm:max-w-card">
            <Icon icon={MagnifyingGlassIcon} size={16} tone="subtle" />
            <span className="sr-only">{t('leads.search')}</span>
            <input value={q} onChange={(e) => set({ q: e.target.value })} placeholder={t('leads.search')} className="min-w-0 flex-1 bg-transparent text-body6 text-text-primary placeholder:text-text-tertiary focus:outline-none" />
          </label>
          <div role="group" aria-label={t('leads.filter.quick')} className="flex flex-wrap gap-50">
            {(['all', 'hot', 'warm', 'cold', 'waiting'] as QuickFilter[]).map((key) => (
              <Chip key={key} selected={quick === key} onClick={() => set({ quick: key })} disabled={!aiOn && (key === 'hot' || key === 'warm' || key === 'cold')}>
                {t(`leads.filter.${key}`, { count: ctx.fmt.number(counts[key]) })}
              </Chip>
            ))}
          </div>
          <FilterMenu
            label={t('leads.project')}
            anyLabel={t('leads.anyProject')}
            value={projectId}
            valueLabel={projectId ? projectName(ctx, projectId) : undefined}
            options={[...new Set((leads.data ?? []).map((l) => l.projectId))].map((id) => ({ value: id, label: projectName(ctx, id) }))}
            onChange={(v) => set({ project: v })}
          />
          <FilterMenu label={t('leads.source')} anyLabel={t('leads.anySource')} value={source} valueLabel={source ? t(`source.${source}`) : undefined} options={SOURCES.map((s) => ({ value: s, label: t(`source.${s}`) }))} onChange={(v) => set({ source: v })} />
          <FilterMenu
            label={t('leads.stage')}
            anyLabel={t('leads.anyStage')}
            value={stage}
            valueLabel={stage ? t(`stage.${STAGES[stage - 1]}`) : undefined}
            options={STAGES.map((s, i) => ({ value: (i + 1) as LeadStage, label: t(`stage.${s}`) }))}
            onChange={(v) => set({ stage: v ? String(v) : undefined })}
          />
          <FilterMenu
            label={t(`leads.sort.${sort}`)}
            icon={ArrowsDownUpIcon}
            value={sort}
            valueLabel={t(`leads.sort.${sort}`)}
            options={(['score', 'activity', 'name'] as LeadSort[]).filter((s) => aiOn || s !== 'score').map((s) => ({ value: s, label: t(`leads.sort.${s}`) }))}
            onChange={(v) => set({ sort: v })}
          />
          {stale ? <AppliedFilter label={t('today.kpi.cold')} removeLabel={t('leads.emptyFilter.clear')} onRemove={() => set({ stale: undefined })} /> : null}
        </div>
      </Card>
      <TurnLegend />
      {view === 'board' ? (
        <EmptyState icon={KanbanIcon} tone="subtle" title={t('leads.boardEmpty.title')} body={t('leads.boardEmpty.body')} actions={<Button onClick={() => set({ view: undefined })}>{t('leads.boardEmpty.action')}</Button>} />
      ) : leads.error ? (
        <ErrorState onRetry={leads.reload} />
      ) : leads.loading ? (
        <Card className="flex flex-col gap-100">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-600" />
          ))}
        </Card>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={FunnelIcon}
          tone="subtle"
          title={t('leads.emptyFilter.title')}
          body={firstFilterName ? t('leads.emptyFilter.body', { filter: firstFilterName }) : t('leads.emptyFilter.bodyGeneric')}
          actions={hasFilters ? <Button onClick={() => setParams(new URLSearchParams(), { replace: true })}>{t('leads.emptyFilter.clear')}</Button> : null}
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-16 border border-border-primary bg-surface-secondary">
            <table className="w-full min-w-table border-collapse">
              <thead>
                <tr className="border-b border-border-primary">
                  {selectable ? <th scope="col" className="w-500" /> : null}
                  {(['lead', 'projectBudget', 'stage', 'score', 'waiting', 'next'] as const).map((c, i) => (
                    <th key={c} scope="col" className={`py-100 text-caption4 text-text-secondary ${i === 0 ? 'ps-200 pe-100 text-start' : c === 'next' ? 'ps-100 pe-200 text-end' : 'px-100 text-start'}`}>
                      {t(`leads.col.${c}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pageItems.map((lead) => (
                  <LeadRow key={lead.id} lead={lead} selectable={selectable} />
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={filtered.length} onPage={(p) => set({ page: String(p) })} />
        </>
      )}
    </>
  );
}
