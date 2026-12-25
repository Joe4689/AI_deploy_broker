import { nowIso } from '../logic/clock';
import { ms } from '../logic/dates';
import { criteriaFor, evaluate } from '../logic/matching';
import { getDb, updateDb } from '../mocks/db';
import { aiOff, read, write } from '../mocks/flags';
import { M4_VERSION, fitOverrides, projects, units } from '../mocks/seed';
import type { LeadMatches, Match, ReactionKind } from '../types';
import { NotFoundError, copy, findLead } from './shared';
import { messages } from './messages';

function buildMatches(leadId: string): LeadMatches {
  const db = getDb();
  const lead = findLead(leadId);
  const criteria = criteriaFor(lead);
  const touched = new Set([...db.sentUnits.filter((s) => s.leadId === leadId).map((s) => s.unitId), ...db.reactions.filter((r) => r.leadId === leadId).map((r) => r.unitId)]);
  // Candidate pool: units with the wanted bedroom count, plus any unit already shown to the lead.
  const pool = units.filter((u) => criteria.bedrooms === null || u.bedrooms === criteria.bedrooms || touched.has(u.id));

  const all: Match[] = pool.map((unit) => {
    const project = projects.find((p) => p.id === unit.projectId);
    if (!project) throw new NotFoundError(`Project ${unit.projectId}`);
    const evaluation = evaluate(criteria, unit, project, fitOverrides[`${leadId}:${unit.id}`]);
    const unitReactions = db.reactions.filter((r) => r.leadId === leadId && r.unitId === unit.id).sort((a, b) => ms(b.at) - ms(a.at));
    const confirmed = unitReactions.find((r) => r.status === 'confirmed');
    const suggestion = unitReactions.find((r) => r.status === 'suggested');
    const sent = db.sentUnits.filter((s) => s.leadId === leadId && s.unitId === unit.id).sort((a, b) => ms(b.at) - ms(a.at))[0];
    return {
      unit: copy(unit),
      project: copy(project),
      fit: aiOff()
        ? { status: 'unavailable', value: null, modelVersion: M4_VERSION }
        : { status: evaluation.fit < 0.75 ? 'low_confidence' : 'ready', value: evaluation.fit, confidence: evaluation.fit, modelVersion: M4_VERSION },
      hardFilterPass: evaluation.hardFilterPass,
      failedFilters: evaluation.failedFilters,
      reasons: evaluation.reasons,
      reaction: confirmed ? { kind: confirmed.kind, status: confirmed.status, source: confirmed.source, at: confirmed.at, sourceMessageId: confirmed.sourceMessageId } : undefined,
      suggestion: suggestion ? { kind: suggestion.kind, status: suggestion.status, source: suggestion.source, at: suggestion.at, sourceMessageId: suggestion.sourceMessageId } : undefined,
      sentAt: sent?.at,
    };
  });

  const matches = all.filter((m) => m.hardFilterPass).sort((a, b) => (b.fit.value ?? 0) - (a.fit.value ?? 0));
  const excluded = all.filter((m) => !m.hardFilterPass).sort((a, b) => a.failedFilters.length - b.failedFilters.length);
  const history = db.reactions
    .filter((r) => r.leadId === leadId)
    .sort((a, b) => ms(b.at) - ms(a.at))
    .map((r) => ({ unitId: r.unitId, reaction: { kind: r.kind, status: r.status, source: r.source, at: r.at, sourceMessageId: r.sourceMessageId } }));
  return { leadId, matches, excluded, history };
}

export const matches = {
  /** M4: hard filters first, then ranking. Excluded units come back with the exact reason. */
  forLead: (leadId: string): Promise<LeadMatches> => read(() => buildMatches(leadId), () => ({ leadId, matches: [], excluded: [], history: [] })),

  /** Broker sets or confirms a reaction. `accepted: false` rejects an AI suggestion. */
  setReaction: (leadId: string, unitId: string, kind: ReactionKind, accepted = true): Promise<LeadMatches> =>
    write(() =>
      updateDb((db) => {
        const suggested = db.reactions.find((r) => r.leadId === leadId && r.unitId === unitId && r.kind === kind && r.status === 'suggested');
        if (suggested) {
          if (accepted) suggested.status = 'confirmed';
          else db.reactions = db.reactions.filter((r) => r !== suggested);
        } else if (accepted) {
          db.reactions.push({ leadId, unitId, kind, status: 'confirmed', source: 'broker', at: nowIso() });
        }
        db.corrections.push({ target: 'reaction', leadId, unitId, reaction: kind, accepted, at: nowIso() });
        return buildMatches(leadId);
      }),
    ),

  /** Sends units on WhatsApp: one text message (free text or template) plus a card per unit. */
  send: async (leadId: string, unitIds: string[], body: string, templateId?: string): Promise<void> => {
    await messages.send(leadId, templateId ? { kind: 'template', templateId, body } : { kind: 'text', body });
    await write(() =>
      updateDb((db) => {
        for (const unitId of unitIds) {
          const at = nowIso();
          db.sentUnits.push({ leadId, unitId, at });
          db.messages.push({ id: `m-${unitId}-${Date.now().toString(36)}`, leadId, direction: 'out', kind: 'property', body: '', sentAt: at, status: 'delivered', read: true, property: { unitId } });
        }
      }),
    );
  },
};
