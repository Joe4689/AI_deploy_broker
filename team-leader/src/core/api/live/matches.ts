import { ms } from '../../logic/dates';
import type { LeadMatches, ReactionKind } from '../../types';
import { leads } from './leads';
import {
  mapFeedbackToReaction,
  mapPropertyMatch,
  normalizeIso,
  type BackendPropertyMatchDto,
  type BackendPropertyOptionDto,
} from './mappers';
import { liveHttp } from './session';

const sessionReactions = new Map<string, { kind: ReactionKind; at: string }[]>();

export const matches = {
  forLead: async (leadId: string): Promise<LeadMatches> => {
    const [rawMatches, options, lead] = await Promise.all([
      liveHttp.get<BackendPropertyMatchDto[]>(`/leads/${leadId}/property-matches`, { includeShared: true, limit: 20 }),
      liveHttp.get<BackendPropertyOptionDto[]>(`/leads/${leadId}/property-options`).catch(() => [] as BackendPropertyOptionDto[]),
      leads.get(leadId).catch(() => undefined),
    ]);

    const optionByProperty = new Map(options.map((o) => [o.propertyId, o]));
    const all = rawMatches.map((m) => mapPropertyMatch(m, optionByProperty.get(m.property.id), lead));

    const localHistory = sessionReactions.get(leadId) ?? [];
    const matchedList = all.filter((m) => m.hardFilterPass).sort((a, b) => (b.fit.value ?? 0) - (a.fit.value ?? 0));
    const excluded = all.filter((m) => !m.hardFilterPass).sort((a, b) => a.failedFilters.length - b.failedFilters.length);

    const history = options
      .filter((o) => mapFeedbackToReaction(o.feedback) !== null)
      .map((o) => ({
        unitId: o.propertyId,
        reaction: {
          kind: mapFeedbackToReaction(o.feedback) as ReactionKind,
          status: 'confirmed' as const,
          source: 'broker' as const,
          at: normalizeIso(o.feedbackAt ?? o.lastSentAt),
        },
      }))
      .sort((a, b) => ms(b.reaction.at) - ms(a.reaction.at));

    if (localHistory.length > 0 && history.length === 0) {
      // Keep optimistic history visible when property-option feedback wasn't persisted yet.
      for (const h of localHistory) {
        history.push({ unitId: '', reaction: { kind: h.kind, status: 'confirmed', source: 'broker', at: h.at } });
      }
    }

    return { leadId, matches: matchedList, excluded, history };
  },

  setReaction: async (leadId: string, unitId: string, kind: ReactionKind, accepted = true): Promise<LeadMatches> => {
    await liveHttp.post('/ai-feedback', {
      target: 'REACTION',
      leadId,
      propertyId: unitId,
      reaction: kind,
      accepted,
    });
    const list = sessionReactions.get(leadId) ?? [];
    list.unshift({ kind, at: new Date().toISOString() });
    sessionReactions.set(leadId, list);
    return matches.forLead(leadId);
  },

  send: async (leadId: string, unitIds: string[], body: string): Promise<void> => {
    await liveHttp.post(`/leads/${leadId}/property-options`, {
      propertyIds: unitIds,
      channel: 'WHATSAPP',
      ...(body.trim() ? { message: body.trim().slice(0, 1000) } : {}),
    });
  },
};
