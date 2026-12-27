import { ArrowsDownUpIcon, BookmarkSimpleIcon, BuildingsIcon, CaretDownIcon, KeyIcon, MagnifyingGlassIcon, SlidersHorizontalIcon, TagIcon, WalletIcon, WhatsappLogoIcon, XIcon } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api } from '@/core/api';
import { criteriaFor } from '@/core/logic/matching';
import { parse } from '@/core/logic/dates';
import type { AreaKey, PropertyFilters, ProjectResult, UnitType } from '@/core/types';
import { AIChip } from '../components/ai/AI';
import { Bidi } from '../components/primitives/Bidi';
import { Icon } from '../components/primitives/Icon';
import { Text } from '../components/primitives/Text';
import { Button } from '../components/ui/Button';
import { Checkbox } from '../components/ui/Controls';
import { Avatar, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../components/ui/Display';
import { FilterMenu } from '../components/ui/FilterMenu';
import { useToast } from '../components/ui/Toast';
import { Fact, Facts } from '../components/lead/Lead';
import { keys, useLead, useMatches } from '../data/hooks';
import { useResource } from '../hooks/useResource';
import { pron, useT } from '../i18n/LocaleProvider';
import { cn } from '../lib/cn';
import { useDescribe } from '../lib/useDescribe';

const AREAS: AreaKey[] = ['new_cairo', 'october', 'sheikh_zayed'];
const TYPES: UnitType[] = ['apartment', 'townhouse', 'villa', 'duplex'];
const BUDGETS: [number, number][] = [
  [3_000_000, 5_000_000],
  [5_000_000, 6_000_000],
  [6_000_000, 7_000_000],
  [7_000_000, 9_000_000],
  [9_000_000, 15_000_000],
];

function ProjectCard({ result, shortlisted, onToggle, leadId }: { result: ProjectResult; shortlisted: boolean; onToggle: () => void; leadId: string | null }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const navigate = useNavigate();
  const p = result.project;
  return (
    <article className={cn('flex flex-col overflow-hidden rounded-16 border bg-surface-secondary transition-colors duration-200', shortlisted ? 'border-border-action-primary' : 'border-border-primary')}>
      <div className="flex h-thumb flex-col items-center justify-center gap-50 bg-surface-secondary-subtle">
        <Icon icon={BuildingsIcon} size={22} tone="subtle" />
        <Text variant="caption5" tone="tertiary">
          {t('properties.render')}
        </Text>
      </div>
      <div className="flex flex-1 flex-col gap-75 p-200">
        <div className="flex items-start gap-75">
          <Text as="h3" variant="title3" className="flex-1">
            {p.name[ctx.lang]}
          </Text>
          {result.fit?.value !== null && result.fit?.value !== undefined ? <AIChip label={t('workspace.matchPct', { pct: ctx.fmt.percent(result.fit.value) })} animate={false} /> : null}
        </div>
        <Text variant="caption5" tone="secondary">
          {p.developer[ctx.lang]} · {p.location[ctx.lang]} · {p.typesLabel[ctx.lang]}
        </Text>
        <Facts>
          <Fact icon={TagIcon} label={t('fact.price')} tone="primary" iconTone="secondary">
            <Bidi>{ctx.fmt.price(p.fromPrice)}</Bidi>
          </Fact>
          <Fact icon={KeyIcon} label={t('fact.delivery')} tone="primary" iconTone="secondary">
            {p.delivery ? ctx.fmt.year(p.delivery) : t('properties.ready')}
          </Fact>
          <Fact icon={WalletIcon} label={t('fact.plan')} tone="primary" iconTone="secondary">
            {t('properties.plan', { down: ctx.fmt.percent(p.plan.downPct / 100), years: ctx.fmt.number(p.plan.years) })}
          </Fact>
        </Facts>
        <div className="mt-auto flex items-center gap-75 pt-50">
          <Checkbox checked={shortlisted} onChange={onToggle} label={shortlisted ? t('properties.inShortlist') : t('properties.addShortlist')} className={shortlisted ? '[&_label]:text-text-info' : ''} />
          <span className="flex-1" />
          <Button variant="tertiary" size="sm" onClick={() => (leadId ? navigate(`/leads/${leadId}/matches`) : toast({ tone: 'info', message: t('common.notAvailable') }))}>
            {t('common.details')}
          </Button>
        </div>
      </div>
    </article>
  );
}

export function PropertiesPage() {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const leadId = params.get('lead');
  const lead = useLead(leadId ?? undefined);
  const matches = useMatches(leadId ?? undefined);
  const criteria = lead.data ? criteriaFor(lead.data) : null;

  const num = (k: string) => (params.get(k) ? Number(params.get(k)) : undefined);
  const filters: PropertyFilters = {
    q: params.get('q') ?? undefined,
    budgetMin: num('min') ?? criteria?.budgetMin,
    budgetMax: num('max') ?? criteria?.budgetMax,
    area: (params.get('area') as AreaKey | null) ?? criteria?.area ?? undefined,
    unitType: (params.get('type') as UnitType | null) ?? criteria?.unitType ?? undefined,
    bedrooms: num('beds') ?? criteria?.bedrooms ?? undefined,
    delivery: params.get('delivery') === 'ready' ? 'ready' : num('delivery'),
    sort: (params.get('sort') as PropertyFilters['sort']) ?? 'match',
    leadId: leadId ?? undefined,
  };
  if (params.get('min') === '0') {
    filters.budgetMin = undefined;
    filters.budgetMax = undefined;
  }
  const key = JSON.stringify(filters);
  const search = useResource(keys.search(key), () => api.units.search(filters));

  const set = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const defaultShortlist = useMemo(() => [...new Set(matches.data?.matches.map((m) => m.project.id) ?? [])], [matches.data]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const shortlist = picked ?? defaultShortlist;
  const toggle = (id: string) => setPicked(shortlist.includes(id) ? shortlist.filter((x) => x !== id) : [...shortlist, id]);
  const shortlistNames = shortlist.map((id) => search.data?.results.find((r) => r.project.id === id)?.project.name[ctx.lang]).filter(Boolean).join(ctx.lang === 'ar' ? '، ' : ', ');
  const leadFirst = lead.data?.name[ctx.lang].split(' ')[0] ?? '';
  const inv = search.data?.inventory;

  return (
    <>
      <PageHeader
        title={t('properties.title')}
        subtitle={inv ? t('properties.subtitle', { projects: ctx.fmt.number(inv.projects), developers: ctx.fmt.number(inv.developers), time: ctx.fmt.time(parse(inv.updatedAt)) }) : undefined}
        actions={
          <Button icon={BookmarkSimpleIcon} onClick={() => toast({ tone: 'info', message: t('common.notAvailable') })}>
            {t('properties.saved')}
          </Button>
        }
      />
      {lead.data ? (
        <div className="flex flex-wrap items-center gap-100 rounded-12 border border-border-action-primary bg-surface-secondary-selected px-200 py-100">
          <Avatar name={lead.data.name[ctx.lang]} size="sm" />
          <div className="flex min-w-0 flex-1 flex-col">
            <Text variant="title4">{t('properties.choosing', { name: lead.data.name[ctx.lang] })}</Text>
            <Text variant="caption5" tone="secondary">
              {t(`properties.choosingBody.${pron(lead.data.gender)}`)}
            </Text>
          </div>
          <Button variant="tertiary" size="sm" icon={XIcon} onClick={() => set({ lead: undefined })}>
            {t('properties.stop', { name: leadFirst })}
          </Button>
        </div>
      ) : null}
      <Card className="flex flex-col gap-100 p-200">
        <div className="flex flex-wrap items-center gap-75">
          <label className="flex min-w-card flex-1 items-center gap-75 rounded-8 bg-surface-secondary-subtle px-100 py-75 focus-within:outline-2 focus-within:outline-surface-inverted sm:max-w-card">
            <Icon icon={MagnifyingGlassIcon} size={16} tone="subtle" />
            <span className="sr-only">{t('properties.search')}</span>
            <input value={filters.q ?? ''} onChange={(e) => set({ q: e.target.value || undefined })} placeholder={t('properties.search')} className="min-w-0 flex-1 bg-transparent text-body6 text-text-primary placeholder:text-text-tertiary focus:outline-none" />
          </label>
          <FilterMenu
            label={t('properties.anyBudget')}
            anyLabel={t('properties.anyBudget')}
            value={filters.budgetMax ? `${filters.budgetMin ?? 0}-${filters.budgetMax}` : undefined}
            valueLabel={filters.budgetMax ? t('properties.budget', { range: ctx.fmt.priceRange(filters.budgetMin ?? 0, filters.budgetMax) }) : undefined}
            options={BUDGETS.map(([a, b]) => ({ value: `${a}-${b}`, label: ctx.fmt.priceRange(a, b) }))}
            onChange={(v) => {
              if (!v) set({ min: '0', max: undefined });
              else {
                const [a, b] = v.split('-');
                set({ min: a, max: b });
              }
            }}
          />
          <FilterMenu label={t('properties.anyArea')} anyLabel={t('properties.anyArea')} value={filters.area} valueLabel={filters.area ? t(`area.${filters.area}`) : undefined} options={AREAS.map((a) => ({ value: a, label: t(`area.${a}`) }))} onChange={(v) => set({ area: v })} />
          <FilterMenu label={t('properties.anyType')} anyLabel={t('properties.anyType')} value={filters.unitType} valueLabel={filters.unitType ? t(`propertyKind.${filters.unitType}`) : undefined} options={TYPES.map((x) => ({ value: x, label: t(`propertyKind.${x}`) }))} onChange={(v) => set({ type: v })} />
          <FilterMenu
            label={t('properties.anyBeds')}
            anyLabel={t('properties.anyBeds')}
            value={filters.bedrooms}
            valueLabel={filters.bedrooms ? t('properties.beds', { count: ctx.fmt.number(filters.bedrooms) }) : undefined}
            options={[1, 2, 3, 4].map((n) => ({ value: n, label: t('properties.beds', { count: ctx.fmt.number(n) }) }))}
            onChange={(v) => set({ beds: v ? String(v) : undefined })}
          />
          <FilterMenu
            label={t('properties.deliveryAny')}
            anyLabel={t('properties.deliveryAny')}
            value={filters.delivery === undefined ? undefined : String(filters.delivery)}
            valueLabel={filters.delivery === 'ready' ? t('properties.delivery', { value: t('properties.ready') }) : filters.delivery ? t('properties.delivery', { value: ctx.fmt.year(filters.delivery) }) : undefined}
            options={[{ value: 'ready', label: t('properties.ready') }, ...[2027, 2028, 2029].map((y) => ({ value: String(y), label: ctx.fmt.year(y) }))]}
            onChange={(v) => set({ delivery: v })}
          />
        </div>
        <div className="flex flex-wrap items-center gap-75">
          <Button variant="tertiary" size="sm" icon={SlidersHorizontalIcon} trailingIcon={CaretDownIcon} onClick={() => toast({ tone: 'info', message: t('common.notAvailable') })}>
            {t('properties.more', { count: ctx.fmt.number(8) })}
          </Button>
          <FilterMenu
            label={t(`properties.sort.${filters.sort ?? 'match'}`)}
            icon={ArrowsDownUpIcon}
            value={filters.sort}
            valueLabel={t(`properties.sort.${filters.sort ?? 'match'}`)}
            options={(['match', 'price', 'delivery'] as const).map((s) => ({ value: s, label: t(`properties.sort.${s}`) }))}
            onChange={(v) => set({ sort: v })}
          />
        </div>
      </Card>
      {search.error ? (
        <ErrorState onRetry={search.reload} />
      ) : search.loading ? (
        <div className="grid grid-cols-1 gap-200 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-chart rounded-16" />
          ))}
        </div>
      ) : search.data && search.data.results.length === 0 ? (
        <EmptyState icon={BuildingsIcon} tone="subtle" title={t('properties.empty')} body={t('properties.emptyBody')} actions={<Button onClick={() => setParams(leadId ? new URLSearchParams({ lead: leadId, min: '0' }) : new URLSearchParams(), { replace: true })}>{t('properties.clear')}</Button>} />
      ) : search.data ? (
        <>
          <Text variant="caption5" tone="secondary">
            {lead.data ? t(`properties.resultsLead.${pron(lead.data.gender)}`, { count: ctx.fmt.number(search.data.total) }) : t('properties.results', { count: ctx.fmt.number(search.data.total) })}
          </Text>
          <div className="grid grid-cols-1 gap-200 sm:grid-cols-2 xl:grid-cols-3">
            {search.data.results.map((r) => (
              <ProjectCard key={r.project.id} result={r} shortlisted={shortlist.includes(r.project.id)} onToggle={() => toggle(r.project.id)} leadId={leadId} />
            ))}
          </div>
        </>
      ) : null}
      {shortlist.length ? (
        <div className="sticky bottom-200 z-20 flex flex-wrap items-center gap-100 rounded-12 bg-surface-inverted px-200 py-100 shadow-lg">
          <Text variant="body5" tone="inverted" className="min-w-0 flex-1">
            {lead.data
              ? t('properties.shortlistBar', { count: shortlist.length, n: ctx.fmt.number(shortlist.length), name: leadFirst, list: shortlistNames })
              : t('properties.shortlistPlain', { count: shortlist.length, n: ctx.fmt.number(shortlist.length), list: shortlistNames })}
          </Text>
          <Button variant="primary" icon={WhatsappLogoIcon} onClick={() => (leadId ? navigate(`/leads/${leadId}/matches`) : toast({ tone: 'info', message: t('common.notAvailable') }))}>
            {t('properties.review')}
          </Button>
        </div>
      ) : null}
    </>
  );
}
