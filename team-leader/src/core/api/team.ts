import { now, nowIso } from '../logic/clock';
import { ms, parse } from '../logic/dates';
import { bucketOf, sortLeads, stageKey } from '../logic/leads';
import { isStale, isUnreplied, minutesWaiting, splitTotal, targetStatus } from '../logic/team';
import { getDb, updateDb } from '../mocks/db';
import { aiOff, read, write } from '../mocks/flags';
import { brokerMeasures, brokers, q4, teamMeasures, user } from '../mocks/seed';
import { STAGES } from '../types';
import type {
  AttentionItem,
  BrokerDetail,
  BrokerRow,
  BrokerStats,
  BrokerSuggestion,
  CoachingFeedback,
  CoachingReview,
  Lead,
  Localized,
  OneOnOne,
  ReassignInput,
  StageKey,
  TargetRow,
  TargetSplit,
  TeamLeadQuery,
  TeamLeadsResult,
  TeamSummary,
  TeamTab,
} from '../types';
import { NotFoundError, SplitMismatchError, copy, findLead, leadView, teamOpenLeads } from './shared';

export { SplitMismatchError };

/**
 * Team leader API. Same rules as the rest of `core/api`: Promises of typed data, so the
 * screens never change when this talks to the real backend.
 */

const assigned = () => teamOpenLeads().filter((l) => l.assignedTo !== '');
const brokerById = (id: string) => {
  const b = brokers.find((x) => x.id === id);
  if (!b) throw new NotFoundError(`Broker ${id}`);
  return b;
};

function statsFor(brokerId: string): BrokerStats {
  const db = getDb();
  const current = now();
  const mine = assigned().filter((l) => l.assignedTo === brokerId);
  const row = db.targets.rows.find((r) => r.brokerId === brokerId) ?? { brokerId, target: 0, closed: 0, projected: { min: 0, max: 0 } };
  const measures = brokerMeasures[brokerId] ?? { firstReplyMin: 0, visitsToDeals: { deals: 0, visits: 0 }, week: { calls: 0, replies: 0, visits: 0, notes: 0 } };
  const broker = brokerById(brokerId);
  const pipeline = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<StageKey, number>;
  for (const l of mine) pipeline[stageKey(l.stage)] += 1;
  const active = mine.length;
  const pace = targetStatus(row);
  return {
    brokerId,
    active,
    stale: mine.filter((l) => isStale(l, current)).length,
    unreplied: mine.filter(isUnreplied).length,
    firstReplyMin: measures.firstReplyMin,
    q4Done: row.closed,
    q4Target: row.target,
    projected: row.projected,
    status: active > broker.capacity ? 'at_capacity' : broker.needsCoaching ? 'needs_coaching' : pace === 'behind' ? 'behind' : 'on_track',
    visitsToDeals: measures.visitsToDeals,
    week: measures.week,
    pipeline,
    potential: mine.reduce((sum, l) => sum + l.budget.max, 0),
  };
}

function hotUnreplied(current: Date) {
  return assigned()
    .filter((l) => isUnreplied(l) && bucketOf(l) === 'hot')
    .sort((a, b) => minutesWaiting(b, current) - minutesWaiting(a, current));
}

function summary(): TeamSummary {
  const db = getDb();
  const current = now();
  const hot = aiOff() ? [] : hotUnreplied(current);
  const stalePerBroker = brokers.map((b) => ({ id: b.id, stale: assigned().filter((l) => l.assignedTo === b.id && isStale(l, current)).length })).sort((a, b) => b.stale - a.stale);
  const top = stalePerBroker.slice(0, 2);
  const done = db.targets.rows.reduce((s, r) => s + r.closed, 0);
  const total = db.targets.teamTarget;
  const weeks = q4.workingDaysLeft / 5;
  const oneOnOneFor = (id: string) => db.oneOnOnes.find((o) => o.brokerId === id)?.at ?? null;
  return {
    asOf: nowIso(),
    team: user.team,
    brokerCount: brokers.length,
    activeLeads: assigned().length,
    hotWaiting: { count: hot.length, longestMin: hot[0] ? minutesWaiting(hot[0], current) : 0, brokerId: hot[0]?.assignedTo ?? null },
    firstReply: { teamMin: teamMeasures.firstReplyMin, targetMin: teamMeasures.targetFirstReplyMin },
    q4: { done, total, workingDaysLeft: q4.workingDaysLeft, endsAt: q4.endsAt, weeklyNeeded: Math.round((total - done) / weeks) },
    stale: { count: stalePerBroker.reduce((s, b) => s + b.stale, 0), days: teamMeasures.staleDays, topBrokerIds: top.map((b) => b.id), topCount: top.reduce((s, b) => s + b.stale, 0) },
    distribution: copy(db.distribution),
    rules: 4,
    coachingQueue: db.reviews
      .filter((r) => r.status === 'to_review' && r.reason !== 'won_example')
      .map((r) => ({ brokerId: r.brokerId, kind: r.reason === 'slow_first_reply' ? ('slow_first_reply' as const) : ('prices_before_visit' as const), reviewId: r.id, oneOnOneAt: oneOnOneFor(r.brokerId) })),
  };
}

function attention(): AttentionItem[] {
  const db = getDb();
  const current = now();
  const nudged = (brokerId: string, leadId?: string) => db.nudges.filter((n) => n.brokerId === brokerId && (!leadId || n.leadIds.includes(leadId))).at(-1)?.at;
  const items: AttentionItem[] = [];
  if (!aiOff()) {
    for (const l of hotUnreplied(current).filter((x) => minutesWaiting(x, current) >= teamMeasures.hotWaitFlagMin)) {
      items.push({ id: `att-hot-${l.id}`, kind: 'hot_unreplied', brokerId: l.assignedTo, leadId: l.id, params: { minutes: minutesWaiting(l, current) }, nudgedAt: nudged(l.assignedTo, l.id) });
    }
  }
  for (const b of brokers) {
    const s = statsFor(b.id);
    if (s.active > b.capacity) items.push({ id: `att-cap-${b.id}`, kind: 'at_capacity', brokerId: b.id, params: { active: s.active, capacity: b.capacity } });
  }
  for (const p of db.patterns) {
    const s = statsFor(p.brokerId);
    if (s.stale >= 5) items.push({ id: `att-stale-${p.brokerId}`, kind: 'stale_pattern', brokerId: p.brokerId, params: { stale: s.stale } });
  }
  const tomorrow = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1).toDateString();
  for (const v of db.visits) {
    if (v.status !== 'booked' || v.confirmed !== false || parse(v.startsAt).toDateString() !== tomorrow) continue;
    const l = db.leads.find((x) => x.id === v.leadId);
    if (!l || l.assignedTo === user.id) continue;
    items.push({ id: `att-visit-${v.id}`, kind: 'visit_unconfirmed', brokerId: l.assignedTo, leadId: l.id, params: { at: v.startsAt }, nudgedAt: nudged(l.assignedTo, l.id) });
  }
  return items;
}

function tabCounts(current: Date): Record<TeamTab, number> {
  const db = getDb();
  const all = assigned();
  const monthStart = new Date(current.getFullYear(), current.getMonth(), 1).getTime();
  return {
    all: all.length,
    unreplied: all.filter(isUnreplied).length,
    stale: all.filter((l) => isStale(l, current)).length,
    pool: teamOpenLeads().filter((l) => l.assignedTo === '').length,
    won: db.leads.filter((l) => l.outcome === 'won' && l.closedAt && ms(l.closedAt) >= monthStart).length,
  };
}

function teamLeads(query: TeamLeadQuery): TeamLeadsResult {
  const db = getDb();
  const current = now();
  const monthStart = new Date(current.getFullYear(), current.getMonth(), 1).getTime();
  let rows: Lead[];
  switch (query.tab) {
    case 'unreplied':
      rows = assigned().filter(isUnreplied);
      break;
    case 'stale':
      rows = assigned().filter((l) => isStale(l, current));
      break;
    case 'pool':
      rows = teamOpenLeads().filter((l) => l.assignedTo === '');
      break;
    case 'won':
      rows = db.leads.filter((l) => l.outcome === 'won' && l.closedAt && ms(l.closedAt) >= monthStart);
      break;
    default:
      rows = assigned();
  }
  const q = query.q?.toLowerCase().replace(/\s/g, '') ?? '';
  rows = rows.filter((l) => {
    if (query.brokerId && l.assignedTo !== query.brokerId) return false;
    if (query.bucket && bucketOf(l) !== query.bucket) return false;
    if (query.stage && l.stage !== query.stage) return false;
    if (query.source && l.source !== query.source) return false;
    if (q && !`${l.name.en}${l.name.ar}${l.phone}`.toLowerCase().replace(/\s/g, '').includes(q)) return false;
    return true;
  });
  return { rows: sortLeads(rows, 'score', !aiOff()).map(leadView), counts: tabCounts(current) };
}

/** Area expertise used to rank brokers for a reassignment (deals closed per project). */
const EXPERTISE: Record<string, Record<string, number>> = {
  'user-mariam': { 'sodic-west': 3, 'mv-icity': 4, 'sodic-east': 3, 'hyde-park': 2 },
  'user-hossam': { 'sodic-west': 1, 'zed-east': 3, 'palm-hills-october': 2, 'eastown': 2 },
  'user-yasmin': { villette: 2, galleria: 2, 'sodic-east': 1 },
  'user-ali': { 'mv-icity': 1, azad: 1 },
  'user-nada': { badya: 1, 'o-west': 1 },
  'user-tarek': { mivida: 3, villette: 2, eastown: 1 },
};
const FIT_OVERRIDES: Record<string, Record<string, number>> = { 'lead-sherine-l': { 'user-mariam': 0.86, 'user-yasmin': 0.79, 'user-hossam': 0.71 } };

function suggest(leadId: string): BrokerSuggestion[] {
  const l = findLead(leadId);
  return brokers
    .filter((b) => b.id !== l.assignedTo && !b.isYou)
    .map((b) => {
      const s = statsFor(b.id);
      const deals = EXPERTISE[b.id]?.[l.projectId] ?? 0;
      const over = s.active >= b.capacity;
      const fit = FIT_OVERRIDES[leadId]?.[b.id] ?? Math.max(0.4, Math.min(0.95, 0.7 + 0.05 * Math.min(deals, 3) - 0.006 * s.firstReplyMin - (over ? 0.12 : 0)));
      const facts: BrokerSuggestion['facts'] = [];
      if (deals >= 2) facts.push({ kind: 'deals_in_area', count: deals, projectId: l.projectId });
      facts.push({ kind: 'first_reply', minutes: s.firstReplyMin });
      if (deals === 1) facts.push({ kind: 'knows_area', projectId: l.projectId });
      else if (!over) facts.push({ kind: 'load', active: s.active, capacity: b.capacity });
      return { brokerId: b.id, fit: aiOff() ? 0 : fit, facts, overCapacity: s.active > b.capacity || (over && s.active >= b.capacity) };
    })
    .sort((a, b) => b.fit - a.fit)
    .slice(0, 3);
}

function review(id: string): CoachingReview {
  const db = getDb();
  const r = db.reviews.find((x) => x.id === id);
  if (!r) throw new NotFoundError(`Review ${id}`);
  return { ...copy(r), messages: copy(db.messages.filter((m) => m.leadId === r.leadId).sort((a, b) => ms(a.sentAt) - ms(b.sentAt))) };
}

function detail(id: string): BrokerDetail {
  const db = getDb();
  const rows = brokers.map((b) => statsFor(b.id));
  return {
    broker: copy(brokerById(id)),
    stats: statsFor(id),
    team: {
      firstReplyMin: teamMeasures.firstReplyMin,
      activeAvg: Math.round(rows.reduce((s, r) => s + r.active, 0) / rows.length),
      staleAvg: Math.round(rows.reduce((s, r) => s + r.stale, 0) / rows.length),
      visitsToDeals: teamMeasures.visitsToDeals,
    },
    pattern: aiOff() ? null : copy(db.patterns.find((p) => p.brokerId === id) ?? null),
    oneOnOne: copy(db.oneOnOnes.find((o) => o.brokerId === id) ?? null),
    notes: copy(db.coachingNotes.filter((n) => n.brokerId === id).sort((a, b) => ms(b.at) - ms(a.at))),
  };
}

/** Sync snapshot for the mock Copilot ("Who needs my help today?"). */
export function teamBrief() {
  const current = now();
  const items = attention();
  const s = summary();
  const hot = aiOff() ? undefined : hotUnreplied(current)[0];
  const leadIds = items.map((i) => i.leadId).filter((id): id is string => Boolean(id));
  return {
    items,
    stale: s.stale,
    hot: hot ? { lead: hot, minutes: minutesWaiting(hot, current), broker: brokerById(hot.assignedTo) } : null,
    leads: leadIds.map((id) => findLead(id)),
    brokerName: (id: string) => brokerById(id).name,
  };
}

export const team = {
  summary: (): Promise<TeamSummary> => read(summary),

  /** Every broker with live numbers. "Your brokers" table and Compare. */
  brokers: (): Promise<BrokerRow[]> => read(() => brokers.map((b) => ({ broker: copy(b), stats: statsFor(b.id) })), () => []),

  attention: (): Promise<AttentionItem[]> => read(attention, () => []),

  leads: (query: TeamLeadQuery): Promise<TeamLeadsResult> =>
    read(
      () => teamLeads(query),
      () => ({ rows: [], counts: { all: 0, unreplied: 0, stale: 0, pool: 0, won: 0 } }),
    ),

  /** Every lead the team knows (for name look-ups such as Copilot answers). */
  allLeads: (): Promise<Lead[]> => read(() => getDb().leads.map(leadView), () => []),

  broker: (id: string): Promise<BrokerDetail> => read(() => detail(id)),

  /** Copilot ranks who should take a lead: area experience, reply speed and load. */
  suggest: (leadId: string): Promise<BrokerSuggestion[]> => read(() => suggest(leadId), () => []),

  /** Manual reassignment. Overrides automatic assignment and is written to the audit trail. */
  reassign: (input: ReassignInput): Promise<{ moved: number }> =>
    write(() =>
      updateDb((db) => {
        const at = nowIso();
        for (const id of input.leadIds) {
          const l = db.leads.find((x) => x.id === id);
          if (!l) continue;
          db.audit.push({ at, action: 'reassign', leadIds: [id], from: l.assignedTo || null, to: input.toBrokerId, reason: input.reason });
          l.assignedTo = input.toBrokerId;
          l.lastActivityAt = at;
          // The new owner's first-reply clock starts now.
          if (l.waiting.kind === 'no_first_reply') l.waiting = { kind: 'no_first_reply', since: at };
          l.needsYouToday = input.toBrokerId === user.id;
        }
        db.distribution.manual += input.leadIds.length;
        return { moved: input.leadIds.length };
      }),
    ),

  returnToPool: (leadIds: string[]): Promise<{ moved: number }> =>
    write(() =>
      updateDb((db) => {
        const at = nowIso();
        for (const id of leadIds) {
          const l = db.leads.find((x) => x.id === id);
          if (!l) continue;
          db.audit.push({ at, action: 'return_to_pool', leadIds: [id], from: l.assignedTo || null, to: null, reason: 'other' });
          l.assignedTo = '';
        }
        return { moved: leadIds.length };
      }),
    ),

  /** Sends the broker a WhatsApp nudge about these leads. */
  nudge: (brokerId: string, leadIds: string[] = []): Promise<void> =>
    write(() =>
      updateDb((db) => {
        db.nudges.push({ brokerId, leadIds, at: nowIso() });
      }),
    ),

  reviews: (): Promise<CoachingReview[]> => read(() => getDb().reviews.map((r) => review(r.id)), () => []),

  addComment: (reviewId: string, afterMessageId: string, text: string): Promise<CoachingReview> =>
    write(() =>
      updateDb((db) => {
        const r = db.reviews.find((x) => x.id === reviewId);
        if (!r) throw new NotFoundError(`Review ${reviewId}`);
        r.comments.push({ id: `c-${Date.now().toString(36)}`, afterMessageId, at: nowIso(), text: { en: text, ar: text } });
        return review(reviewId);
      }),
    ),

  /** Saves (or sends) coaching feedback. Sending marks the review done and adds a coaching note. */
  saveFeedback: (reviewId: string, feedback: Omit<CoachingFeedback, 'savedAt' | 'status'>, send: boolean): Promise<CoachingReview> =>
    write(() =>
      updateDb((db) => {
        const r = db.reviews.find((x) => x.id === reviewId);
        if (!r) throw new NotFoundError(`Review ${reviewId}`);
        const at = nowIso();
        r.feedback = { ...feedback, status: send ? 'sent' : 'draft', savedAt: at };
        if (send) {
          r.status = 'reviewed';
          db.coachingNotes.push({ id: `cn-${Date.now().toString(36)}`, brokerId: r.brokerId, at, text: { en: feedback.message, ar: feedback.message } });
          const one = db.oneOnOnes.find((o) => o.brokerId === r.brokerId);
          if (feedback.addToOneOnOne && one) one.agenda.push({ id: `ag-${Date.now().toString(36)}`, text: { en: feedback.message.split('. ')[0] ?? feedback.message, ar: feedback.message.split('. ')[0] ?? feedback.message }, done: false });
        }
        return review(reviewId);
      }),
    ),

  planOneOnOne: (brokerId: string, at: string): Promise<OneOnOne> =>
    write(() =>
      updateDb((db) => {
        const existing = db.oneOnOnes.find((o) => o.brokerId === brokerId);
        if (existing) {
          existing.at = at;
          return copy(existing);
        }
        const created: OneOnOne = { brokerId, at, durationMin: 30, agenda: [] };
        db.oneOnOnes.push(created);
        return copy(created);
      }),
    ),

  addAgendaItem: (brokerId: string, text: Localized): Promise<OneOnOne> =>
    write(() =>
      updateDb((db) => {
        const one = db.oneOnOnes.find((o) => o.brokerId === brokerId);
        if (!one) throw new NotFoundError(`1:1 for ${brokerId}`);
        one.agenda.push({ id: `ag-${Date.now().toString(36)}`, text, done: false });
        return copy(one);
      }),
    ),

  toggleAgendaItem: (brokerId: string, itemId: string): Promise<OneOnOne> =>
    write(() =>
      updateDb((db) => {
        const one = db.oneOnOnes.find((o) => o.brokerId === brokerId);
        const item = one?.agenda.find((a) => a.id === itemId);
        if (!one || !item) throw new NotFoundError(`Agenda item ${itemId}`);
        item.done = !item.done;
        return copy(one);
      }),
    ),

  targets: (): Promise<TargetSplit> => read(() => copy(getDb().targets)),

  /** The split must add up to the team target: every deal needs an owner. */
  saveTargets: (rows: Pick<TargetRow, 'brokerId' | 'target'>[]): Promise<TargetSplit> =>
    write(() =>
      updateDb((db) => {
        const total = splitTotal(rows);
        if (total !== db.targets.teamTarget) throw new SplitMismatchError(total, db.targets.teamTarget);
        for (const r of db.targets.rows) r.target = rows.find((x) => x.brokerId === r.brokerId)?.target ?? r.target;
        db.targets.savedAt = nowIso();
        return copy(db.targets);
      }),
    ),
};
