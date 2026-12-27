import { now, nowIso } from '../../logic/clock';
import { MINUTE, addDays, calendarDaysBetween, ms, parse, startOfWeek, toIso } from '../../logic/dates';
import { bucketOf } from '../../logic/leads';
import type { PerformanceMetrics, TodaySummary } from '../../types';
import { leads } from './leads';
import { normalizeIso, toNumber, type BackendSiteVisitDto } from './mappers';
import { liveHttp, session } from './session';

interface DashboardResponseDto {
  period: string;
  from: string;
  to: string;
  activity: {
    calls: number;
    answeredCalls: number;
    whatsappMessages: number;
    notes: number;
    propertiesShared: number;
    uniqueLeadsContacted: number;
  };
  pipeline: {
    byStatus: Record<'NEW' | 'CONTACTED' | 'QUALIFIED' | 'PROPERTIES_SENT' | 'SITE_VISIT' | 'NEGOTIATION' | 'WON' | 'LOST', number>;
    total: number;
  };
  visits: { scheduled: number; completed: number; noShow: number; cancelled: number };
  deals: { count: number; totalValue: number; totalCommission: number };
}

interface TeamDashboardResponseDto {
  totals: { dealsWon: number };
}

interface LeadQueueSummaryDto {
  byStatus: Record<'NEW' | 'CONTACTED' | 'QUALIFIED' | 'PROPERTIES_SENT' | 'SITE_VISIT' | 'NEGOTIATION' | 'WON' | 'LOST', number>;
  overdueFollowUps: number;
  dueToday: number;
  newToday: number;
  total: number;
}

interface SiteVisitAgendaResponseDto {
  items: BackendSiteVisitDto[];
}

interface DealsResponseDto {
  items: { id: string; leadId: string; leadName: string; projectName: string; signedAt: string; finalPrice: number }[];
  totals: { count: number; totalValue: number; totalCommission: number };
}

function quarterEndIso(current: Date): string {
  const qEndMonth = Math.floor(current.getMonth() / 3) * 3 + 2;
  const end = new Date(current.getFullYear(), qEndMonth + 1, 0, 23, 59, 59);
  return toIso(end);
}

function workingDaysRemaining(current: Date): number {
  const end = new Date(quarterEndIso(current));
  const totalDays = Math.max(0, calendarDaysBetween(current, end));
  return Math.max(0, Math.round((totalDays * 5) / 7));
}

export const metrics = {
  today: async (): Promise<TodaySummary> => {
    const user = session.getUser();
    const [dash, summary, visitsRes, queue, teamDash] = await Promise.all([
      liveHttp.get<DashboardResponseDto>('/dashboard/me', { period: 'today' }),
      liveHttp.get<LeadQueueSummaryDto>('/leads/my/summary'),
      liveHttp.get<SiteVisitAgendaResponseDto>('/site-visits/my', { range: 'upcoming', limit: 10 }).catch(() => ({ items: [] })),
      leads.queue(),
      user?.role === 'team_leader'
        ? liveHttp.get<TeamDashboardResponseDto>('/dashboard/team', { period: 'month' }).catch(() => null)
        : Promise.resolve(null),
    ]);

    const current = now();
    const waits = queue.filter((l) => l.waitingOn === 'broker').map((l) => (current.getTime() - ms(l.waiting.since)) / MINUTE);
    const staleCount = queue.filter((l) => calendarDaysBetween(parse(l.lastActivityAt), current) >= 4).length;
    const nextVisit = visitsRes.items.find((v) => v.status === 'SCHEDULED') ?? null;

    return {
      asOf: nowIso(),
      needsYou: queue.length,
      callsWaiting: {
        count: queue.length,
        hot: queue.filter((l) => bucketOf(l) === 'hot').length,
        oldestWaitMin: Math.round(Math.max(0, ...waits)),
      },
      firstReply: { youMin: 0, teamMin: 0 },
      visitsThisWeek: {
        count: dash.visits.scheduled + dash.visits.completed,
        next: nextVisit ? { leadId: nextVisit.leadId, at: normalizeIso(nextVisit.scheduledAt) } : null,
      },
      goingCold: { count: staleCount, days: 4 },
      pipeline: {
        new: summary.byStatus.NEW ?? 0,
        contacted: summary.byStatus.CONTACTED ?? 0,
        qualified: (summary.byStatus.QUALIFIED ?? 0) + (summary.byStatus.PROPERTIES_SENT ?? 0),
        visit_booked: summary.byStatus.SITE_VISIT ?? 0,
        negotiating: summary.byStatus.NEGOTIATION ?? 0,
      },
      target: {
        done: dash.deals.count,
        total: 12,
        teamDone: teamDash?.totals.dealsWon ?? dash.deals.count,
        teamTotal: 48,
        team: user?.team ?? { en: 'Team', ar: 'الفريق' },
        workingDaysLeft: workingDaysRemaining(current),
        endsAt: quarterEndIso(current),
      },
      coaching: { quietAfterPrices: 0, followUpGapDays: 0, followUpTargetDays: 2 },
    };
  },

  performance: async (): Promise<PerformanceMetrics> => {
    const [dash, dealsRes, myLeads] = await Promise.all([
      liveHttp.get<DashboardResponseDto>('/dashboard/me', { period: 'week' }),
      liveHttp.get<DealsResponseDto>('/deals/my', { limit: 10 }).catch(() => ({ items: [], totals: { count: 0, totalValue: 0, totalCommission: 0 } })),
      leads.list(),
    ]);

    const current = now();
    const weekStartDate = startOfWeek(current);
    const staleLeads = myLeads.filter((l) => calendarDaysBetween(parse(l.lastActivityAt), current) >= 4);
    const staleIds = staleLeads.map((l) => l.id);
    const staleDays = staleLeads.map((l) => calendarDaysBetween(parse(l.lastActivityAt), current));
    const answered = dash.activity.answeredCalls;
    const totalCalls = dash.activity.calls;
    const missed = Math.max(0, totalCalls - answered);

    return {
      asOf: nowIso(),
      weekStart: normalizeIso(dash.from),
      weekEnd: normalizeIso(dash.to),
      firstReply: { youMin: 0, teamMin: 0, targetMin: 10 },
      followUpGap: { youDays: 0, targetDays: 2 },
      stale: { count: staleIds.length, days: 4, leadIds: staleIds },
      newToVisit: { youDays: 0, teamDays: 0 },
      firstReplyByDay: Array.from({ length: 7 }, (_, i) => ({
        date: toIso(addDays(weekStartDate, i)),
        minutes: i === 5 ? null : 0,
      })),
      calls: {
        total: totalCalls,
        avgSec: 0,
        reachedPct: totalCalls > 0 ? answered / totalCalls : 0,
        byOutcome: [
          { outcome: 'interested', count: answered },
          { outcome: 'no_answer', count: missed },
        ],
      },
      tips: {
        quietNoVisit: { quiet: 0, noVisit: 0 },
        slowReplies: { count: 0, afterHour: 17 },
        stale: {
          leadIds: staleIds,
          minDays: staleDays.length ? Math.min(...staleDays) : 4,
          maxDays: staleDays.length ? Math.max(...staleDays) : 4,
        },
      },
      deals: {
        done: dealsRes.totals.count,
        total: 12,
        recent: dealsRes.items.map((d) => ({
          id: d.id,
          name: { en: d.leadName, ar: d.leadName },
          projectId: d.projectName,
          closedAt: normalizeIso(d.signedAt),
          amount: toNumber(d.finalPrice),
        })),
      },
    };
  },
};
