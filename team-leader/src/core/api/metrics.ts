import { now, nowIso } from '../logic/clock';
import { MINUTE, addDays, calendarDaysBetween, ms, parse, startOfWeek, toIso } from '../logic/dates';
import { bucketOf, pipelineCounts, rankQueue } from '../logic/leads';
import { getDb } from '../mocks/db';
import { aiOff, read } from '../mocks/flags';
import { performance as perf, q4, teamNumbers, user } from '../mocks/seed';
import type { PerformanceMetrics, TodaySummary } from '../types';
import { activeLeads, copy } from './shared';

function today(): TodaySummary {
  const db = getDb();
  const leads = activeLeads();
  const current = now();
  const queue = rankQueue(leads, current, !aiOff());
  const waits = queue.filter((l) => l.waitingOn === 'broker').map((l) => (current.getTime() - ms(l.waiting.since)) / MINUTE);
  const weekStart = startOfWeek(current);
  const weekEnd = addDays(weekStart, 7);
  const mine = new Set(leads.map((l) => l.id));
  const booked = db.visits
    .filter((v) => v.status === 'booked' && mine.has(v.leadId) && ms(v.startsAt) >= weekStart.getTime() && ms(v.startsAt) < weekEnd.getTime())
    .sort((a, b) => ms(a.startsAt) - ms(b.startsAt));
  const next = booked.find((v) => ms(v.startsAt) >= current.getTime()) ?? null;
  const cold = leads.filter((l) => l.lastInboundAt && calendarDaysBetween(parse(l.lastInboundAt), current) >= 4);
  return {
    asOf: nowIso(),
    needsYou: queue.length,
    callsWaiting: { count: queue.length, hot: queue.filter((l) => bucketOf(l) === 'hot').length, oldestWaitMin: Math.round(Math.max(0, ...waits)) },
    firstReply: { youMin: perf.firstReply.youMin, teamMin: teamNumbers.firstReplyMin },
    visitsThisWeek: { count: booked.length, next: next ? { leadId: next.leadId, at: next.startsAt } : null },
    goingCold: { count: cold.length, days: 4 },
    pipeline: pipelineCounts(leads),
    target: { done: perf.deals.done, total: perf.deals.total, teamDone: teamNumbers.teamDone, teamTotal: teamNumbers.teamTotal, team: user.team, workingDaysLeft: q4.workingDaysLeft, endsAt: q4.endsAt },
    coaching: { quietAfterPrices: perf.tips.quietNoVisit.noVisit, followUpGapDays: perf.followUpGap.youDays, followUpTargetDays: perf.followUpGap.targetDays },
  };
}

function emptyToday(): TodaySummary {
  const full = today();
  return {
    ...full,
    needsYou: 0,
    callsWaiting: { count: 0, hot: 0, oldestWaitMin: 0 },
    visitsThisWeek: { count: 0, next: null },
    goingCold: { count: 0, days: 4 },
    pipeline: { new: 0, contacted: 0, qualified: 0, visit_booked: 0, negotiating: 0 },
  };
}

export const metrics = {
  today: (): Promise<TodaySummary> => read(today, emptyToday),
  /** M5 coaching metrics for the last full week. Private to the broker. */
  performance: (): Promise<PerformanceMetrics> => read(() => ({ ...copy(perf), asOf: toIso(now()) })),
};
