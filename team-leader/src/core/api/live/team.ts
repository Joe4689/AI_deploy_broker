import { bucketOf } from '../../logic/leads';
import type {
  AttentionItem,
  BrokerDetail,
  BrokerRow,
  BrokerSuggestion,
  CoachingFeedback,
  CoachingReview,
  Lead,
  Localized,
  OneOnOne,
  ReassignInput,
  TargetRow,
  TargetSplit,
  TeamLeadQuery,
  TeamLeadsResult,
  TeamSummary,
} from '../../types';
import { ApiError } from './http';
import { SplitMismatchError } from '../shared';
import {
  mapAttentionItem,
  mapBrokerDetail,
  mapBrokerRow,
  mapCoachingReview,
  mapLead,
  mapOneOnOne,
  mapStageToStatus,
  mapSuggestedBroker,
  mapTeamOverview,
  mapTeamTargets,
  type BackendBrokerDetailDto,
  type BackendBrokerDto,
  type BackendCoachingReviewDto,
  type BackendLeadDto,
  type BackendOneOnOneDto,
  type BackendSuggestedBrokerDto,
  type BackendTeamAttentionDto,
  type BackendTeamOverviewDto,
  type BackendTeamTargetsDto,
} from './mappers';
import { liveHttp } from './session';

interface TeamLeadsResponseDto {
  items: BackendLeadDto[];
  page: number;
  limit: number;
  total: number;
  counts?: { all: number; unreplied: number; stale: number; won: number };
}

export const team = {
  summary: async (): Promise<TeamSummary> => {
    const dto = await liveHttp.get<BackendTeamOverviewDto>('/team/overview');
    return mapTeamOverview(dto);
  },

  brokers: async (): Promise<BrokerRow[]> => {
    const rows = await liveHttp.get<BackendBrokerDto[]>('/team/brokers');
    return rows.map(mapBrokerRow);
  },

  attention: async (): Promise<AttentionItem[]> => {
    const items = await liveHttp.get<BackendTeamAttentionDto[]>('/team/attention');
    return items.map(mapAttentionItem);
  },

  leads: async (query: TeamLeadQuery): Promise<TeamLeadsResult> => {
    const tab = query.tab === 'pool' ? 'all' : query.tab;
    const res = await liveHttp.get<TeamLeadsResponseDto>('/team/leads', {
      tab,
      search: query.q,
      assigneeId: query.brokerId,
      status: query.stage ? mapStageToStatus(query.stage) : undefined,
      limit: 50,
    });

    let rows = res.items.map((item) => mapLead(item));
    if (query.bucket) rows = rows.filter((l) => bucketOf(l) === query.bucket);
    if (query.source) rows = rows.filter((l) => l.source === query.source);

    const c = res.counts ?? { all: res.total, unreplied: 0, stale: 0, won: 0 };
    return {
      rows,
      counts: { all: c.all, unreplied: c.unreplied, stale: c.stale, pool: 0, won: c.won },
    };
  },

  allLeads: async (): Promise<Lead[]> => {
    const res = await liveHttp.get<TeamLeadsResponseDto>('/team/leads', { tab: 'all', limit: 50 });
    return res.items.map((item) => mapLead(item));
  },

  broker: async (id: string): Promise<BrokerDetail> => {
    const dto = await liveHttp.get<BackendBrokerDetailDto>(`/team/brokers/${id}`);
    return mapBrokerDetail(dto);
  },

  suggest: async (leadId: string): Promise<BrokerSuggestion[]> => {
    const items = await liveHttp.get<BackendSuggestedBrokerDto[]>(`/team/leads/${leadId}/suggested-brokers`);
    return items.map(mapSuggestedBroker);
  },

  reassign: async (input: ReassignInput): Promise<{ moved: number }> => {
    for (const leadId of input.leadIds) {
      await liveHttp.post(`/team/leads/${leadId}/reassign`, {
        toUserId: input.toBrokerId,
        reason: input.reason,
      });
    }
    return { moved: input.leadIds.length };
  },

  /** Relabelled "Let the system assign": calls POST /team/leads/:id/auto-assign per selected lead. */
  returnToPool: async (leadIds: string[]): Promise<{ moved: number }> => {
    for (const leadId of leadIds) {
      await liveHttp.post(`/team/leads/${leadId}/auto-assign`, {});
    }
    return { moved: leadIds.length };
  },

  nudge: async (brokerId: string, leadIds: string[] = []): Promise<void> => {
    await liveHttp.post(`/team/members/${brokerId}/nudge`, leadIds.length ? { leadIds } : {});
  },

  reviews: async (): Promise<CoachingReview[]> => {
    const list = await liveHttp.get<BackendCoachingReviewDto[]>('/team/coaching/reviews');
    const details = await Promise.all(
      list.map((r) => liveHttp.get<BackendCoachingReviewDto>(`/team/coaching/reviews/${r.id}`).catch(() => r)),
    );
    return details.map(mapCoachingReview);
  },

  addComment: async (reviewId: string, afterMessageId: string, text: string): Promise<CoachingReview> => {
    await liveHttp.post(`/team/coaching/reviews/${reviewId}/comments`, {
      afterActivityId: afterMessageId,
      text,
    });
    const detail = await liveHttp.get<BackendCoachingReviewDto>(`/team/coaching/reviews/${reviewId}`);
    return mapCoachingReview(detail);
  },

  saveFeedback: async (
    reviewId: string,
    feedback: Omit<CoachingFeedback, 'savedAt' | 'status'>,
    send: boolean,
  ): Promise<CoachingReview> => {
    await liveHttp.put(`/team/coaching/reviews/${reviewId}/feedback`, {
      rating: feedback.rating === 'keep' ? 'KEEP' : 'WORK_ON',
      message: feedback.message,
      addToOneOnOne: feedback.addToOneOnOne,
      send,
    });
    const detail = await liveHttp.get<BackendCoachingReviewDto>(`/team/coaching/reviews/${reviewId}`);
    return mapCoachingReview(detail);
  },

  planOneOnOne: async (brokerId: string, at: string): Promise<OneOnOne> => {
    const dto = await liveHttp.put<BackendOneOnOneDto>(`/team/members/${brokerId}/one-on-one`, {
      scheduledAt: new Date(at).toISOString(),
      durationMin: 30,
    });
    return mapOneOnOne(dto, brokerId);
  },

  addAgendaItem: async (brokerId: string, text: Localized): Promise<OneOnOne> => {
    await liveHttp.post(`/team/members/${brokerId}/one-on-one/agenda`, {
      text: (text.en || text.ar).trim().slice(0, 200),
    });
    const one = await liveHttp.get<BackendOneOnOneDto | null>(`/team/members/${brokerId}/one-on-one`);
    if (!one) {
      return { brokerId, at: new Date().toISOString(), durationMin: 30, agenda: [] };
    }
    return mapOneOnOne(one, brokerId);
  },

  toggleAgendaItem: async (brokerId: string, itemId: string): Promise<OneOnOne> => {
    const current = await liveHttp.get<BackendOneOnOneDto | null>(`/team/members/${brokerId}/one-on-one`);
    const item = current?.agenda.find((a) => a.id === itemId);
    await liveHttp.patch(`/team/one-on-one/agenda/${itemId}`, { done: !(item?.done ?? false) });
    const updated = await liveHttp.get<BackendOneOnOneDto | null>(`/team/members/${brokerId}/one-on-one`);
    if (!updated) {
      return { brokerId, at: new Date().toISOString(), durationMin: 30, agenda: [] };
    }
    return mapOneOnOne(updated, brokerId);
  },

  targets: async (): Promise<TargetSplit> => {
    const dto = await liveHttp.get<BackendTeamTargetsDto>('/team/targets');
    return mapTeamTargets(dto);
  },

  saveTargets: async (rows: Pick<TargetRow, 'brokerId' | 'target'>[]): Promise<TargetSplit> => {
    try {
      const dto = await liveHttp.put<BackendTeamTargetsDto>('/team/targets', {
        rows: rows.map((r) => ({ userId: r.brokerId, target: r.target })),
      });
      return mapTeamTargets(dto);
    } catch (error) {
      if (error instanceof ApiError && error.status === 400 && error.code === 'SPLIT_MISMATCH') {
        const total = typeof error.details?.total === 'number' ? error.details.total : 0;
        const target = typeof error.details?.teamTarget === 'number' ? error.details.teamTarget : 0;
        throw new SplitMismatchError(total, target);
      }
      throw error;
    }
  },
};
