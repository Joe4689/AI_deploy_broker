import { ArrowsClockwiseIcon, BuildingsIcon, CheckIcon, ClockIcon, LockSimpleIcon, UsersThreeIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { api, getMockMode } from '@/core/api';
import { addDays, parse, startOfDay, toIso } from '@/core/logic/dates';
import { isUnreplied, minutesWaiting } from '@/core/logic/team';
import type { BrokerSuggestion, Lead, ReassignReason, SuggestionFact } from '@/core/types';
import { LeadScoreBadge } from '../../components/ai/AI';
import { SourceIcon } from '../../components/lead/Lead';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Chip, Toggle } from '../../components/ui/Controls';
import { Avatar, Skeleton, Tag } from '../../components/ui/Display';
import { Select } from '../../components/ui/Field';
import { Drawer, Modal } from '../../components/ui/Overlay';
import { useToast } from '../../components/ui/Toast';
import { TEAM_WRITE_PREFIXES, useTeamAllLeads, useTeamSuggest } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { projectName, slotValueText, type DescribeCtx } from '../../lib/describe';
import { useDescribe } from '../../lib/useDescribe';
import { bpron, firstNameOf, useBrokerMap, useOnline } from './teamUtils';

interface TeamOverlayValue {
  openReassign: (leadIds: string[], onDone?: () => void) => void;
  openPlan: (brokerId: string) => void;
}

const TeamOverlayContext = createContext<TeamOverlayValue | null>(null);

const REASONS: ReassignReason[] = ['no_first_reply', 'workload', 'area_expertise', 'client_asked', 'other'];

function factText(ctx: DescribeCtx, fact: SuggestionFact, gender: 'him' | 'her'): string {
  switch (fact.kind) {
    case 'deals_in_area':
      return ctx.t('team.reassign.fact.deals_in_area', { count: ctx.fmt.number(fact.count), project: projectName(ctx, fact.projectId) || ctx.t('team.reassign.fact.areaFallback') });
    case 'first_reply':
      return ctx.t('team.reassign.fact.first_reply', { minutes: ctx.fmt.minutes(fact.minutes) });
    case 'load':
      return ctx.t('team.reassign.fact.load', { active: ctx.fmt.number(fact.active), capacity: ctx.fmt.number(fact.capacity) });
    case 'knows_area':
      return ctx.t(`team.reassign.fact.knows_area.${gender}`, { project: projectName(ctx, fact.projectId) || ctx.t('team.reassign.fact.areaFallback') });
  }
}

const factIcon = { deals_in_area: BuildingsIcon, first_reply: ClockIcon, load: UsersThreeIcon, knows_area: BuildingsIcon } as const;

/** Where the lead is now: "With Nada Hesham · no first reply for 42 min". */
function NowLine({ lead }: { lead: Lead }) {
  const ctx = useDescribe();
  const brokers = useBrokerMap();
  const owner = brokers[lead.assignedTo]?.broker;
  const since = parse(lead.lastActivityAt);
  const text = !owner
    ? ctx.t('team.reassign.nowPool', { ago: ctx.fmt.relative(since, ctx.now) })
    : isUnreplied(lead)
      ? ctx.t('team.reassign.now', { name: owner.name[ctx.lang], wait: ctx.fmt.minutes(minutesWaiting(lead, ctx.now)) })
      : ctx.t('team.reassign.nowReplied', { name: owner.name[ctx.lang], ago: ctx.fmt.relative(since, ctx.now) });
  const warn = owner && isUnreplied(lead);
  return (
    <span className={cn('flex items-center gap-75 rounded-8 px-100 py-75', warn ? 'bg-surface-error-subtle' : 'bg-surface-secondary-subtle')}>
      <Icon icon={warn ? WarningCircleIcon : UsersThreeIcon} size={16} tone={warn ? 'error' : 'secondary'} />
      <Text variant="body5" tone={warn ? 'error' : 'secondary'}>
        {text}
      </Text>
    </span>
  );
}

function LeadSummary({ lead }: { lead: Lead }) {
  const ctx = useDescribe();
  const unit = lead.slots.unit?.value;
  const payment = lead.slots.payment?.value;
  const line = [projectName(ctx, lead.projectId), unit ? slotValueText(ctx, unit) : null, ctx.fmt.priceRange(lead.budget.min, lead.budget.max), payment ? slotValueText(ctx, payment) : null].filter(Boolean).join(' · ');
  return (
    <div className="flex flex-col gap-100 rounded-12 border border-border-primary bg-surface-primary p-200">
      <span className="flex items-center gap-75">
        <Text variant="title3">{lead.name[ctx.lang]}</Text>
        <SourceIcon source={lead.source} />
        <span className="flex-1" />
        <LeadScoreBadge score={lead.score} />
      </span>
      <Text variant="body6" tone="secondary">
        {line}
      </Text>
      <NowLine lead={lead} />
    </div>
  );
}

function BrokerOption({ s, selected, onSelect, showFit }: { s: BrokerSuggestion; selected: boolean; onSelect: () => void; showFit: boolean }) {
  const ctx = useDescribe();
  const brokers = useBrokerMap();
  const row = brokers[s.brokerId];
  if (!row) return null;
  const { broker, stats } = row;
  const g = bpron(broker);
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-100 rounded-12 border p-200 transition-colors duration-150',
        selected ? 'border-border-action-primary bg-surface-primary-selected' : 'border-border-primary bg-surface-secondary hover:bg-surface-primary-hover',
      )}
    >
      <input type="radio" name="reassign-broker" checked={selected} onChange={onSelect} className="mt-50 size-icon18 accent-action-primary" />
      <Avatar name={broker.name[ctx.lang]} size="sm" />
      <span className="flex min-w-0 flex-1 flex-col gap-50">
        <span className="flex items-center gap-75">
          <Text variant="title4" className="flex-1">
            {broker.name[ctx.lang]}
          </Text>
          {showFit ? (
            <Text variant="caption3" tone={selected ? 'link' : 'secondary'}>
              {ctx.t('team.reassign.match', { pct: ctx.fmt.percent(s.fit) })}
            </Text>
          ) : null}
        </span>
        <span className="flex flex-wrap gap-x-200 gap-y-50">
          {s.facts.map((f, i) => (
            <span key={i} className="inline-flex items-center gap-50">
              <Icon icon={factIcon[f.kind]} size={14} tone="secondary" />
              <Text variant="body6" tone="secondary">
                {factText(ctx, f, g)}
              </Text>
            </span>
          ))}
        </span>
        {s.overCapacity ? (
          <span className="inline-flex items-center gap-50">
            <Icon icon={WarningCircleIcon} size={14} tone="warning" />
            <Text variant="caption4" tone="warning">
              {ctx.t(`team.reassign.overCapacity.${g}`, { active: ctx.fmt.number(stats.active), capacity: ctx.fmt.number(broker.capacity) })}
            </Text>
          </span>
        ) : null}
      </span>
    </label>
  );
}

function ReassignDrawer({ leadIds, onClose, onDone }: { leadIds: string[]; onClose: () => void; onDone?: () => void }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const online = useOnline();
  const brokers = useBrokerMap();
  const all = useTeamAllLeads();
  const leads = leadIds.map((id) => all.data?.find((l) => l.id === id)).filter((l): l is Lead => Boolean(l));
  const first = leads[0];
  const suggest = useTeamSuggest(leadIds[0]);
  const aiOn = getMockMode() !== 'ai-off';
  const [picked, setTo] = useState<string | null>(null);
  const [pickedReason, setReason] = useState<ReassignReason | null>(null);
  const [sendHistory, setSendHistory] = useState(true);
  const [tellPrevious, setTellPrevious] = useState(true);
  const [sendIntro, setSendIntro] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);

  const owners = new Set(leads.map((l) => l.assignedTo));
  // Without AI ranking (or for several leads) list every broker by load instead.
  const options: BrokerSuggestion[] =
    aiOn && leads.length === 1 && suggest.data?.length
      ? suggest.data
      : Object.values(brokers)
          .filter((r) => !r.broker.isYou && !owners.has(r.broker.id))
          .sort((a, b) => a.stats.active / a.broker.capacity - b.stats.active / b.broker.capacity)
          .map((r) => ({
            brokerId: r.broker.id,
            fit: 0,
            facts: [
              { kind: 'first_reply', minutes: r.stats.firstReplyMin },
              { kind: 'load', active: r.stats.active, capacity: r.broker.capacity },
            ],
            overCapacity: r.stats.active >= r.broker.capacity,
          }));
  const showFit = aiOn && leads.length === 1 && Boolean(suggest.data?.length);
  // Defaults: Copilot's top pick, and "No first reply" when nobody answered yet. Both stay editable.
  const to = picked ?? (showFit ? (options[0]?.brokerId ?? null) : null);
  const reason = pickedReason ?? (leads.length > 0 && leads.every((l) => isUnreplied(l) && l.assignedTo) ? 'no_first_reply' : null);
  const chosen = to ? brokers[to]?.broker : undefined;
  const chosenFirst = chosen ? firstNameOf(chosen.name[ctx.lang]) : '';
  const previous = first ? brokers[first.assignedTo]?.broker : undefined;
  const many = leads.length > 1;

  const submit = async () => {
    setTried(true);
    if (!to || !reason || !online) return;
    setBusy(true);
    const before = leads.map((l) => ({ id: l.id, owner: l.assignedTo }));
    try {
      await api.team.reassign({ leadIds, toBrokerId: to, reason, sendHistory, tellPrevious, sendIntro });
      invalidate(...TEAM_WRITE_PREFIXES);
      onDone?.();
      onClose();
      toast({
        message: many ? t('team.reassign.doneMany', { n: ctx.fmt.number(leads.length), broker: chosen?.name[ctx.lang] ?? '' }) : t('team.reassign.done', { lead: first?.name[ctx.lang] ?? '', broker: chosen?.name[ctx.lang] ?? '' }),
        action: {
          label: t('common.undo'),
          onClick: () => {
            void (async () => {
              for (const b of before) {
                if (b.owner) await api.team.reassign({ leadIds: [b.id], toBrokerId: b.owner, reason: 'other', sendHistory: false, tellPrevious: false, sendIntro: false });
                else await api.team.returnToPool([b.id]);
              }
              invalidate(...TEAM_WRITE_PREFIXES);
            })();
          },
        },
      });
    } catch {
      toast({ tone: 'error', message: t('states.sectionError') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open
      onClose={onClose}
      titleId="reassign-title"
      title={
        <span className="inline-flex items-center gap-100">
          <span className="inline-flex size-control items-center justify-center rounded-8 bg-surface-primary-selected">
            <Icon icon={ArrowsClockwiseIcon} size={20} tone="action" />
          </span>
          {many ? t('team.reassign.titleMany', { n: ctx.fmt.number(leads.length) }) : t('team.reassign.title')}
        </span>
      }
      subtitle={many ? t('team.reassign.subtitleMany') : t('team.reassign.subtitle')}
      footer={
        <div className="flex w-full flex-col gap-100">
          <Text variant="caption5" tone="tertiary" className="inline-flex items-center gap-50">
            <Icon icon={LockSimpleIcon} size={14} tone="subtle" />
            {t('team.reassign.audit')}
          </Text>
          <div className="flex flex-wrap items-center justify-end gap-100">
            {!online ? (
              <Text variant="caption4" tone="warning" className="flex-1">
                {t('team.reassign.offline')}
              </Text>
            ) : null}
            <Button onClick={onClose}>{t('common.cancel')}</Button>
            <Button variant="primary" icon={ArrowsClockwiseIcon} loading={busy} disabled={!online || busy} onClick={() => void submit()}>
              {chosen ? t('team.reassign.confirm', { name: chosenFirst }) : t('team.reassign.pick')}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-300">
        {all.loading ? <Skeleton className="h-800" /> : many ? (
          <ul className="flex flex-col gap-50 rounded-12 border border-border-primary bg-surface-primary p-200">
            {leads.map((l) => (
              <li key={l.id} className="flex items-center gap-75">
                <Text variant="title4" className="flex-1">
                  {l.name[ctx.lang]}
                </Text>
                <Text variant="caption5" tone="tertiary">
                  {brokers[l.assignedTo]?.broker.name[ctx.lang] ?? t('team.leads.pool')}
                </Text>
              </li>
            ))}
          </ul>
        ) : first ? (
          <LeadSummary lead={first} />
        ) : null}

        <section aria-labelledby="suggested-title" className="flex flex-col gap-100">
          <span className="flex items-center gap-75">
            <Text as="h3" id="suggested-title" variant="title3" className="flex-1">
              {showFit ? t('team.reassign.suggested') : t('team.reassign.allBrokers')}
            </Text>
            {showFit ? <Tag tone="ai">{t('team.reassign.ranked')}</Tag> : null}
          </span>
          {suggest.loading && aiOn && !many ? (
            <div className="flex flex-col gap-100">
              <Skeleton className="h-700" />
              <Skeleton className="h-700" />
            </div>
          ) : (
            <div role="radiogroup" aria-labelledby="suggested-title" className="flex flex-col gap-100">
              {options.map((s) => (
                <BrokerOption key={s.brokerId} s={s} showFit={showFit} selected={to === s.brokerId} onSelect={() => setTo(s.brokerId)} />
              ))}
            </div>
          )}
          {tried && !to ? (
            <Text variant="caption4" tone="error" role="alert">
              {t('team.reassign.brokerError')}
            </Text>
          ) : null}
        </section>

        <fieldset className="flex flex-col gap-100">
          <legend className="mb-100 flex items-center gap-50">
            <Text variant="title4">{t('team.reassign.reason')}</Text>
            <Text variant="caption5" tone="tertiary">
              {t('team.reassign.required')}
            </Text>
          </legend>
          <div className="flex flex-wrap gap-75">
            {REASONS.map((r) => (
              <Chip key={r} variant="option" selected={reason === r} onClick={() => setReason(r)} icon={reason === r ? <Icon icon={CheckIcon} size={14} tone="inherit" /> : undefined}>
                {t(`team.reassign.reasons.${r}`)}
              </Chip>
            ))}
          </div>
          {tried && !reason ? (
            <Text variant="caption4" tone="error" role="alert">
              {t('team.reassign.reasonError')}
            </Text>
          ) : null}
        </fieldset>

        <div className="flex flex-col gap-100">
          <Toggle checked={sendHistory} onChange={setSendHistory} label={t('team.reassign.sendHistory', { name: chosenFirst || '…' })} />
          {previous || many ? (
            <Toggle
              checked={tellPrevious}
              onChange={setTellPrevious}
              label={many ? t('team.reassign.tellPreviousMany') : t('team.reassign.tellPrevious', { name: previous ? firstNameOf(previous.name[ctx.lang]) : '' })}
            />
          ) : null}
          <Toggle checked={sendIntro} onChange={setSendIntro} label={t('team.reassign.sendIntro', { name: chosenFirst || '…' })} />
        </div>
      </div>
    </Drawer>
  );
}

const SLOT_HOURS = [10, 11, 12, 13, 14, 15, 16, 17];

function PlanModal({ brokerId, onClose }: { brokerId: string; onClose: () => void }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const brokers = useBrokerMap();
  const broker = brokers[brokerId]?.broker;
  // Next five working days (Egypt: Friday and Saturday off).
  const days = useMemo(() => {
    const out: Date[] = [];
    for (let i = 1; out.length < 5 && i < 14; i += 1) {
      const d = addDays(startOfDay(ctx.now), i);
      if (d.getDay() !== 5 && d.getDay() !== 6) out.push(d);
    }
    return out;
  }, [ctx.now]);
  const [day, setDay] = useState(0);
  const [hour, setHour] = useState(14);
  const [busy, setBusy] = useState(false);
  const name = broker?.name[ctx.lang] ?? '';

  const save = async () => {
    const base = days[day] ?? days[0];
    if (!base) return;
    const at = new Date(base);
    at.setHours(hour, 0, 0, 0);
    setBusy(true);
    try {
      await api.team.planOneOnOne(brokerId, toIso(at));
      invalidate('team');
      onClose();
      toast({ message: t('team.broker.planModal.saved', { name, when: `${ctx.fmt.weekdayDayMonth(at)}${ctx.lang === 'ar' ? '، ' : ', '}${ctx.fmt.time(at)}` }) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      titleId="plan-title"
      title={t('team.broker.planModal.title', { name })}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" loading={busy} onClick={() => void save()}>
            {t('team.broker.planModal.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-200">
        <Select label={t('team.broker.planModal.day')} value={String(day)} onChange={(e) => setDay(Number(e.target.value))}>
          {days.map((d, i) => (
            <option key={i} value={i}>
              {ctx.fmt.weekdayDayMonth(d)}
            </option>
          ))}
        </Select>
        <Select label={t('team.broker.planModal.time')} value={String(hour)} onChange={(e) => setHour(Number(e.target.value))}>
          {SLOT_HOURS.map((h) => {
            const d = new Date(ctx.now);
            d.setHours(h, 0, 0, 0);
            return (
              <option key={h} value={h}>
                {ctx.fmt.time(d)}
              </option>
            );
          })}
        </Select>
      </div>
    </Modal>
  );
}

export function TeamOverlayProvider({ children }: { children: ReactNode }) {
  const [reassign, setReassign] = useState<{ leadIds: string[]; onDone?: () => void } | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const openReassign = useCallback((leadIds: string[], onDone?: () => void) => setReassign({ leadIds, onDone }), []);
  const openPlan = useCallback((brokerId: string) => setPlan(brokerId), []);
  const value = useMemo(() => ({ openReassign, openPlan }), [openReassign, openPlan]);
  return (
    <TeamOverlayContext.Provider value={value}>
      {children}
      {reassign ? <ReassignDrawer key={reassign.leadIds.join(',')} leadIds={reassign.leadIds} onDone={reassign.onDone} onClose={() => setReassign(null)} /> : null}
      {plan ? <PlanModal brokerId={plan} onClose={() => setPlan(null)} /> : null}
    </TeamOverlayContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTeamOverlays(): TeamOverlayValue {
  const value = useContext(TeamOverlayContext);
  if (!value) throw new Error('useTeamOverlays must be used inside TeamOverlayProvider');
  return value;
}
