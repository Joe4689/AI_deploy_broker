import { BedIcon, BuildingsIcon, CalendarCheckIcon, CheckCircleIcon, KeyIcon, MagnifyingGlassIcon, MoneyIcon, PaintRollerIcon, PencilSimpleIcon, RulerIcon, SparkleIcon, ThumbsUpIcon, MapPinIcon, WarningCircleIcon, WhatsappLogoIcon, XCircleIcon } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { api } from '@/core/api';
import { fillTemplate, unitsMessage } from '@/core/logic/drafts';
import { parse } from '@/core/logic/dates';
import { replyWindow } from '@/core/logic/replyWindow';
import type { Match, ReactionKind } from '@/core/types';
import { useOverlays } from '../app/OverlayProvider';
import { usePreferences } from '../app/PreferencesProvider';
import { AIChip } from '../components/ai/AI';
import { Bidi } from '../components/primitives/Bidi';
import { Icon } from '../components/primitives/Icon';
import { Text } from '../components/primitives/Text';
import { Button, LinkButton } from '../components/ui/Button';
import { Checkbox } from '../components/ui/Controls';
import { Breadcrumbs, Card, EmptyState, ErrorState, Skeleton, Tag } from '../components/ui/Display';
import { useToast } from '../components/ui/Toast';
import { Fact, Facts } from '../components/lead/Lead';
import { MatchPct } from '../features/workspace/AIPanel';
import { keys, useLead, useMatches, useTemplates } from '../data/hooks';
import { invalidate } from '../hooks/useResource';
import { pron, useT } from '../i18n/LocaleProvider';
import { cn } from '../lib/cn';
import { failedText, SLOT_ORDER, slotValueText, type DescribeCtx } from '../lib/describe';
import { useDescribe } from '../lib/useDescribe';
import { NotFoundPage } from './NotFoundPage';

const reactionIcon: Record<ReactionKind, typeof ThumbsUpIcon> = { liked: ThumbsUpIcon, wrong_area: MapPinIcon, wants_visit: CalendarCheckIcon, too_expensive: MoneyIcon };

function reasonLabel(ctx: DescribeCtx, r: Match['reasons'][number], m: Match): string {
  if (r.code === 'within_budget') return ctx.t('matchReason.within_budget');
  if (r.code === 'area') return m.project.location.en === 'New Cairo' ? ctx.t('matchReason.area', { area: ctx.t(`area.${r.area}`) }) : ctx.t('matchReason.areaNear', { area: ctx.t(`area.${r.area}`) });
  if (r.code === 'bedrooms') return ctx.t('matchReason.bedrooms', { count: ctx.fmt.number(r.count) });
  return r.ok ? ctx.t('matchReason.plan', { years: ctx.fmt.number(r.years) }) : ctx.t('matchReason.planMismatch', { years: ctx.fmt.number(r.years), want: ctx.fmt.number(r.want) });
}

function MatchCard({ m, selected, onToggle, ctx, gender }: { m: Match; selected: boolean; onToggle: () => void; ctx: DescribeCtx; gender: 'male' | 'female' }) {
  const t = useT();
  const reactionText = m.reaction ? reactionLabel(ctx, m.reaction.kind, gender) : null;
  return (
    <article className={cn('flex flex-col gap-100 rounded-16 border-2 bg-surface-secondary p-200 transition-colors duration-200', selected ? 'border-border-action-primary' : 'border-border-primary')}>
      <div className="flex items-center gap-100">
        <Checkbox checked={selected} onChange={onToggle} label={t('matches.select', { name: m.project.name[ctx.lang] })} hideLabel />
        <Text as="h3" variant="title1">
          {m.project.name[ctx.lang]}
        </Text>
        <MatchPct match={m} />
        <span className="flex-1" />
        <Text variant="heading6">
          <Bidi>{ctx.fmt.price(m.unit.price)}</Bidi>
        </Text>
      </div>
      <Facts>
        <Fact icon={BuildingsIcon} label={t('fact.location')}>
          {m.project.developer[ctx.lang]} · {m.project.location[ctx.lang]}
        </Fact>
        <Fact icon={BedIcon} label={t('fact.bedrooms')}>
          {ctx.fmt.number(m.unit.bedrooms)}
        </Fact>
        <Fact icon={RulerIcon} label={t('fact.area')}>
          {ctx.fmt.area(m.unit.areaSqm)}
        </Fact>
        <Fact icon={PaintRollerIcon} label={t('fact.finishing')}>
          {t(`finishing.${m.unit.finishing}`)}
        </Fact>
        <Fact icon={KeyIcon} label={t('fact.delivery')}>
          {m.unit.delivery ? ctx.fmt.year(m.unit.delivery) : t('properties.ready')}
        </Fact>
      </Facts>
      <ul className="flex flex-wrap gap-x-200 gap-y-50">
        {m.reasons.length > 0
          ? m.reasons.map((r) => (
              <li key={r.code} className="inline-flex items-center gap-50">
                <Icon icon={r.ok ? CheckCircleIcon : WarningCircleIcon} size={16} tone={r.ok ? 'success' : 'warning'} />
                <Text variant="body6" tone={r.ok ? 'primary' : 'warning'}>
                  {reasonLabel(ctx, r, m)}
                </Text>
              </li>
            ))
          : (m.rawReasons ?? []).map((reason, idx) => (
              <li key={`${idx}-${reason}`} className="inline-flex items-center gap-50">
                <Icon icon={CheckCircleIcon} size={16} tone="success" />
                <Text variant="body6" tone="primary">
                  {reason}
                </Text>
              </li>
            ))}
      </ul>
      {m.sentAt ? (
        <Tag icon={<Icon icon={CalendarCheckIcon} size={14} tone="secondary" />} className="self-start">
          {reactionText ? t('matches.sentOn', { date: ctx.fmt.dayMonth(parse(m.sentAt)), reaction: reactionText }) : t('matches.sentOnly', { date: ctx.fmt.dayMonth(parse(m.sentAt)) })}
        </Tag>
      ) : null}
    </article>
  );
}

function reactionLabel(ctx: DescribeCtx, kind: ReactionKind, gender: 'male' | 'female'): string {
  const base = ctx.t(`chat.reaction.${kind}`);
  if (ctx.lang === 'ar' && gender === 'female') return kind === 'liked' ? 'عجبها' : kind === 'wants_visit' ? 'عايزة تعاين' : base;
  return ctx.lang === 'en' ? base.toLowerCase() : base;
}

export function MatchesPage() {
  const { leadId } = useParams();
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const { settings } = usePreferences();
  const { openBookVisit } = useOverlays();
  const lead = useLead(leadId);
  const matches = useMatches(leadId);
  const templates = useTemplates();
  const [picked, setPicked] = useState<string[] | null>(null);
  const [custom, setCustom] = useState<string | null>(null);
  const [sending, setSending] = useState<null | 'send' | 'book'>(null);

  const fits = useMemo(() => matches.data?.matches ?? [], [matches.data]);
  const selected = picked ?? fits.map((m) => m.unit.id);
  const selectedMatches = fits.filter((m) => selected.includes(m.unit.id));

  if (lead.error?.name === 'NotFoundError') return <NotFoundPage />;
  if (lead.error) return <ErrorState onRetry={lead.reload} />;
  if (!lead.data) return <Skeleton className="h-chart rounded-16" />;
  const l = lead.data;
  const p = pron(l.gender);
  const name = l.name[ctx.lang];
  const first = name.split(' ')[0] ?? '';
  const window = replyWindow(l.lastInboundAt, ctx.now);
  const free = l.availability ?? { weekday: 4, afterHour: 16 };
  const template = templates.data?.find((x) => x.id === 'tpl-follow-prices');
  const project = selectedMatches[0]?.project;
  const generated = window.open
    ? unitsMessage(l, selectedMatches.map((m) => ({ unit: m.unit, project: m.project })), free.weekday, free.afterHour)
    : template && project
      ? fillTemplate(template, l, project, settings.addressAs)
      : '';
  const body = custom ?? generated;
  const visitDay = ctx.fmt.weekday(new Date(ctx.now.getFullYear(), ctx.now.getMonth(), ctx.now.getDate() + ((free.weekday - ctx.now.getDay() + 7) % 7 || 7)), 'long');

  const send = async (book: boolean) => {
    if (selectedMatches.length === 0) {
      toast({ tone: 'error', message: t('matches.noSelection') });
      return;
    }
    setSending(book ? 'book' : 'send');
    try {
      await api.matches.send(l.id, selectedMatches.map((m) => m.unit.id), body, window.open ? undefined : template?.id);
      invalidate(keys.matches(l.id), keys.messages(l.id), keys.inbox, keys.lead(l.id), keys.leads);
      toast({ message: t('matches.sent', { name: first }) });
      if (book) openBookVisit({ leadId: l.id, unitId: selectedMatches[0]?.unit.id, weekday: free.weekday, hour: free.afterHour });
    } finally {
      setSending(null);
    }
  };

  return (
    <>
      <Breadcrumbs label={t('nav.matches')} items={[{ label: t('matches.crumbLeads'), to: '/leads' }, { label: name, to: `/leads/${l.id}` }, { label: t('matches.crumb') }]} />
      <header className="flex flex-wrap items-end gap-200">
        <div className="flex min-w-0 flex-1 flex-col gap-50">
          <Text as="h1" variant="heading4">
            {t('matches.title', { name })}
          </Text>
          <Text variant="body6" tone="secondary">
            {t(`matches.subtitle.${p}`)}
          </Text>
        </div>
        <LinkButton to={`/leads/${l.id}`} icon={PencilSimpleIcon}>
          {t(`matches.editPrefs.${p}`)}
        </LinkButton>
        <LinkButton to={`/properties?lead=${l.id}`} icon={MagnifyingGlassIcon}>
          {t('matches.browse')}
        </LinkButton>
      </header>
      <Card className="flex flex-wrap items-center gap-75 px-200 py-100">
        <Text variant="caption4" tone="secondary">
          {t(`matches.criteria.${p}`)}
        </Text>
        {SLOT_ORDER.map((key) => {
          const r = l.slots[key];
          if (!r?.value) return null;
          const low = r.status === 'low_confidence';
          const label = key === 'budget' ? t('intent.budget', { value: slotValueText(ctx, r.value) }) : key === 'delivery' ? t('intent.delivery', { value: slotValueText(ctx, r.value) }) : slotValueText(ctx, r.value);
          return <AIChip key={key} label={low ? t('ai.pleaseConfirm', { value: label }) : label} confidence={low ? 'low' : 'high'} animate={false} />;
        })}
      </Card>
      <div className="grid grid-cols-1 gap-300 xl:grid-cols-[minmax(0,1fr)_var(--spacing-panel)]">
        <div className="flex min-w-0 flex-col gap-200">
          {matches.error ? (
            <ErrorState onRetry={matches.reload} />
          ) : matches.loading ? (
            <Skeleton className="h-chart rounded-16" />
          ) : (
            <>
              <Text as="h2" variant="title3">
                {t(`workspace.fits.${p}`, { count: ctx.fmt.number(fits.length) })}
              </Text>
              {fits.length === 0 ? (
                <EmptyState icon={BuildingsIcon} tone="subtle" title={t('workspace.noMatches')} actions={<LinkButton to={`/properties?lead=${l.id}`}>{t('matches.browse')}</LinkButton>} />
              ) : (
                fits.map((m) => (
                  <MatchCard
                    key={m.unit.id}
                    m={m}
                    ctx={ctx}
                    gender={l.gender}
                    selected={selected.includes(m.unit.id)}
                    onToggle={() => {
                      setCustom(null);
                      setPicked(selected.includes(m.unit.id) ? selected.filter((x) => x !== m.unit.id) : [...selected, m.unit.id]);
                    }}
                  />
                ))
              )}
              {matches.data?.excluded.length ? (
                <div className="flex flex-col gap-100 border-t border-border-primary pt-200">
                  <Text as="h2" variant="title4" tone="secondary">
                    {t(`matches.outsideNote.${p}`, { count: ctx.fmt.number(matches.data.excluded.length) })}
                  </Text>
                  <ul className="flex flex-col gap-75">
                    {matches.data.excluded.map((m) => (
                      <li key={m.unit.id} className="flex flex-wrap items-center gap-100 rounded-12 border border-dashed border-border-secondary px-200 py-100">
                        <Icon icon={XCircleIcon} size={16} tone="subtle" />
                        <Text variant="body5" className="flex-1">
                          {m.project.name[ctx.lang]} · {m.project.developer[ctx.lang]}
                        </Text>
                        <Text variant="caption2" tone="warning">
                          {m.failedFilters.map((f) => failedText(ctx, f)).join(' · ')}
                        </Text>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-300">
          <Card aria-labelledby="send-title" className="flex flex-col gap-100">
            <Text as="h2" id="send-title" variant="title2">
              {t('matches.sendTo', { name: first })}
            </Text>
            <Text variant="caption5" tone="tertiary">
              {window.open
                ? t('matches.selectedOpen', { count: selectedMatches.length, n: ctx.fmt.number(selectedMatches.length), left: ctx.fmt.duration(window.remainingMs, 'hour') })
                : t('matches.selectedClosed', { count: selectedMatches.length, n: ctx.fmt.number(selectedMatches.length) })}
            </Text>
            <label htmlFor="units-draft" className="sr-only">
              {t('matches.draftAria', { name: first })}
            </label>
            <textarea
              id="units-draft"
              dir="auto"
              rows={6}
              readOnly={!window.open}
              value={body}
              onChange={(e) => setCustom(e.target.value)}
              className="w-full resize-y rounded-12 border border-transparent bg-chat-bubble-out px-200 py-100 text-start text-body6 text-text-primary focus:border-border-action-primary focus:outline-none"
            />
            <Text variant="caption5" tone="ai" className="inline-flex items-center gap-50">
              <Icon icon={SparkleIcon} size={14} tone="ai" weight="fill" />
              {window.open ? t('matches.draftLabel') : t('matches.draftTemplate', { name: template?.name[ctx.lang] ?? '' })}
            </Text>
            <Button variant="primary" icon={WhatsappLogoIcon} full loading={sending === 'send'} onClick={() => void send(false)}>
              {t('matches.sendWa')}
            </Button>
            <Button icon={CalendarCheckIcon} full loading={sending === 'book'} onClick={() => void send(true)}>
              {t('matches.sendBook', { day: visitDay })}
            </Button>
          </Card>
          <Card aria-labelledby="history-title" className="flex flex-col gap-200">
            <Text as="h2" id="history-title" variant="title3">
              {t(`matches.history.${p}`)}
            </Text>
            {matches.data?.history.length ? (
              <ul className="flex flex-col gap-200">
                {matches.data.history.map((h, i) => {
                  const m = [...(matches.data?.matches ?? []), ...(matches.data?.excluded ?? [])].find((x) => x.unit.id === h.unitId);
                  if (!m) return null;
                  const pending = h.reaction.status === 'suggested';
                  return (
                    <li key={`${h.unitId}-${i}`} className="flex items-start gap-100">
                      <Icon icon={reactionIcon[h.reaction.kind]} size={18} tone={pending ? 'ai' : 'secondary'} className="mt-25" />
                      <span className="flex min-w-0 flex-1 flex-col gap-25">
                        <Text variant="title4">{t('matches.historyLine', { project: m.project.name[ctx.lang], reaction: reactionLabel(ctx, h.reaction.kind, l.gender) })}</Text>
                        {pending ? (
                          <button
                            type="button"
                            onClick={() => void api.matches.setReaction(l.id, h.unitId, h.reaction.kind, true).then(() => { toast({ message: t('chat.property.saved') }); invalidate(keys.matches(l.id)); })}
                            className="w-fit rounded-4 text-start text-caption4 text-ai-primary hover:underline"
                          >
                            {t(`matches.suggestedPending.${p}`)}
                          </button>
                        ) : (
                          <Text variant="caption5" tone="tertiary">
                            {h.reaction.source === 'ai' ? t(`matches.suggestedConfirmed.${p}`, { date: ctx.fmt.dayMonth(parse(h.reaction.at)) }) : t('matches.confirmedByYou', { date: ctx.fmt.dayMonth(parse(h.reaction.at)) })}
                          </Text>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Text variant="body6" tone="secondary">
                {t('matches.noHistory')}
              </Text>
            )}
          </Card>
        </div>
      </div>
      <span className="sr-only" aria-live="polite">
        {sending ? t('common.loading') : ''}
      </span>
    </>
  );
}
