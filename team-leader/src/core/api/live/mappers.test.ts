import { describe, expect, it } from 'vitest';
import {
  areaKeyToString,
  mapLead,
  mapNote,
  mapScore,
  mapStatusToOutcome,
  mapStatusToStage,
  mapStageToStatus,
  toAreaKey,
  toLocalized,
  toNumber,
  toPropertyType,
  toUnitType,
  type BackendLeadDto,
  type BackendLeadScoringDto,
} from './mappers';

describe('live mappers', () => {
  it('maps pipeline stage both ways including PROPERTIES_SENT -> 3 and WON/LOST outcomes', () => {
    expect(mapStatusToStage('NEW')).toBe(1);
    expect(mapStatusToStage('CONTACTED')).toBe(2);
    expect(mapStatusToStage('QUALIFIED')).toBe(3);
    expect(mapStatusToStage('PROPERTIES_SENT')).toBe(3);
    expect(mapStatusToStage('SITE_VISIT')).toBe(4);
    expect(mapStatusToStage('NEGOTIATION')).toBe(5);
    expect(mapStatusToStage('WON')).toBe(5);
    expect(mapStatusToStage('LOST')).toBe(5);

    expect(mapStatusToOutcome('NEW')).toBe('open');
    expect(mapStatusToOutcome('NEGOTIATION')).toBe('open');
    expect(mapStatusToOutcome('WON')).toBe('won');
    expect(mapStatusToOutcome('LOST')).toBe('lost');

    expect(mapStageToStatus(1)).toBe('NEW');
    expect(mapStageToStatus(2)).toBe('CONTACTED');
    expect(mapStageToStatus(3)).toBe('QUALIFIED');
    expect(mapStageToStatus(4)).toBe('SITE_VISIT');
    expect(mapStageToStatus(5)).toBe('NEGOTIATION');
  });

  it('maps area strings <-> AreaKey and ignores unknown areas', () => {
    expect(toAreaKey('New Cairo')).toBe('new_cairo');
    expect(toAreaKey('Fifth Settlement')).toBe('fifth_settlement');
    expect(toAreaKey('New Heliopolis')).toBe('new_heliopolis');
    expect(toAreaKey('Sheikh Zayed')).toBe('sheikh_zayed');
    expect(toAreaKey('6th of October')).toBe('october');
    expect(toAreaKey('October')).toBe('october');
    expect(toAreaKey('  new cairo  ')).toBe('new_cairo');
    expect(toAreaKey('North Coast')).toBe('north_coast');
    expect(toAreaKey('Hurghada')).toBeNull();

    expect(areaKeyToString('new_cairo')).toBe('New Cairo');
    expect(areaKeyToString('fifth_settlement')).toBe('Fifth Settlement');
    expect(areaKeyToString('new_heliopolis')).toBe('New Heliopolis');
    expect(areaKeyToString('sheikh_zayed')).toBe('Sheikh Zayed');
    expect(areaKeyToString('october')).toBe('6th of October');
  });

  it('maps property types <-> UnitType, and never calls another type an apartment', () => {
    expect(toUnitType('APARTMENT')).toBe('apartment');
    expect(toUnitType('VILLA')).toBe('villa');
    expect(toUnitType('TOWNHOUSE')).toBe('townhouse');
    expect(toUnitType('DUPLEX')).toBe('duplex');
    expect(toUnitType('CHALET')).toBe('chalet');
    expect(toUnitType('TWIN_HOUSE')).toBe('twin_house');
    expect(toUnitType('WAREHOUSE')).toBe('other');
    expect(toUnitType(null)).toBe('apartment');

    expect(toPropertyType('apartment')).toBe('APARTMENT');
    expect(toPropertyType('villa')).toBe('VILLA');
    expect(toPropertyType('townhouse')).toBe('TOWNHOUSE');
    expect(toPropertyType('duplex')).toBe('DUPLEX');
    expect(toPropertyType('chalet')).toBe('CHALET');
  });

  it('converts backend decimals and strings to numbers and fullName to Localized', () => {
    expect(toNumber('6500000.00')).toBe(6_500_000);
    expect(toNumber(4200000)).toBe(4_200_000);
    expect(toNumber(null)).toBe(0);
    expect(toNumber(undefined)).toBe(0);
    expect(toNumber('not-a-number')).toBe(0);

    expect(toLocalized('Ahmed Hassan')).toEqual({ en: 'Ahmed Hassan', ar: 'Ahmed Hassan' });
  });

  it('maps a BackendLeadDto into a Lead with slots, unavailable score, and male default gender', () => {
    const dto: BackendLeadDto = {
      id: 'lead-1',
      fullName: 'Sherine Lotfy',
      phone: '+201001234567',
      status: 'PROPERTIES_SENT',
      priority: 'HIGH',
      score: 91,
      propertyType: 'VILLA',
      budgetMin: '6000000.00',
      budgetMax: '7500000.00',
      preferredAreas: ['Unknown Zone', 'Fifth Settlement'],
      nextFollowUpAt: null,
      lastContactedAt: null,
      assignedAt: '2026-12-01T08:00:00.000Z',
      createdAt: '2026-12-01T07:55:00.000Z',
      campaign: { id: 'camp-1', name: 'FB', platform: 'FACEBOOK' },
      assignedTo: { id: 'user-1', fullName: 'Nada Hesham' },
    };

    const lead = mapLead(dto);
    expect(lead.name).toEqual({ en: 'Sherine Lotfy', ar: 'Sherine Lotfy' });
    expect(lead.gender).toBe('male');
    expect(lead.stage).toBe(3);
    expect(lead.outcome).toBe('open');
    expect(lead.budget).toEqual({ min: 6_000_000, max: 7_500_000 });
    expect(lead.score.status).toBe('unavailable');
    expect(lead.slots.area?.value).toEqual({ kind: 'area', area: 'fifth_settlement' });
    expect(lead.slots.unit?.value).toEqual({ kind: 'unit', unitType: 'villa' });
    expect(lead.chatDetails).toBeUndefined();
    expect(lead.slots.budget?.value).toEqual({ kind: 'budget', min: 6_000_000, max: 7_500_000 });
    expect(lead.waiting.kind).toBe('no_first_reply');
  });

  const lead = (patch: Partial<BackendLeadDto>): BackendLeadDto => ({
    id: 'lead-1',
    fullName: 'Test Lead',
    phone: '+201001234567',
    status: 'CONTACTED',
    priority: 'MEDIUM',
    score: null,
    propertyType: null,
    budgetMin: null,
    budgetMax: null,
    preferredAreas: [],
    nextFollowUpAt: null,
    lastContactedAt: '2026-12-01T09:00:00.000Z',
    assignedAt: '2026-12-01T08:00:00.000Z',
    createdAt: '2026-12-01T07:55:00.000Z',
    campaign: null,
    ...patch,
  });

  it('keeps what the client said in the chat, with the period of an installment', () => {
    const detail = { unit: 'EGP', confidence: 0.9, needsReview: false, extractionKind: 'explicit' as const, at: '2026-12-25T10:00:00.000Z', activityId: 'act-1' };
    const { chatDetails } = mapLead(
      lead({ chatDetails: [{ ...detail, name: 'monthly_installment', value: 90_000, period: 'quarterly', raw: '90 ألف' }] }),
    );
    expect(chatDetails).toEqual([
      expect.objectContaining({ name: 'monthly_installment', value: 90_000, period: 'quarterly', words: '90 ألف', messageId: 'act-1' }),
    ]);
  });

  it('keeps a chalet a chalet', () => {
    expect(mapLead(lead({ propertyType: 'CHALET' })).slots.unit?.value).toEqual({ kind: 'unit', unitType: 'chalet' });
  });

  const scoring = (patch: Partial<BackendLeadScoringDto>): BackendLeadScoringDto => ({
    state: 'SCORED',
    score: 76,
    bucket: 'HOT',
    reasons: [],
    rulesVersion: 'rules-1',
    pointsVersion: 0,
    scoredAt: '2026-12-01T10:00:00.000Z',
    ...patch,
  });

  it('maps a score with the points of each reason', () => {
    const score = mapScore(
      scoring({
        reasons: [
          { code: 'viewing_request', points: 29.5, at: '2026-12-01T09:00:00.000Z' },
          { code: 'detail_budget', points: 10 },
        ],
        trend: [{ score: 50, scoredAt: '2026-12-01T09:00:00.000Z' }, { score: 76, scoredAt: '2026-12-01T10:00:00.000Z' }],
      }),
    );
    expect(score.value).toEqual({ score: 76, bucket: 'hot', trend: [50, 76] });
    expect(score.note).toBeUndefined();
    expect(score.reasons?.[0]).toMatchObject({ code: 'intent', params: { intent: 'viewing_request' }, points: 29.5 });
    expect(score.reasons?.[1]).toMatchObject({ code: 'detail_budget', points: 10 });
  });

  it('says which tag a note had, and who wrote it', () => {
    const note = { code: 'note', points: 15, at: '2026-12-01T09:00:00.000Z', tagKey: 'tag-1', tagName: 'Rich uncle', by: 'Ahmed' };
    expect(mapScore(scoring({ reasons: [note] })).reasons?.[0]).toMatchObject({ code: 'note', params: { tag: 'tag-1', tagName: 'Rich uncle', by: 'Ahmed' }, points: 15 });
  });

  it('maps a tagged note that was undone', () => {
    const note = mapNote({
      id: 'act-1',
      type: 'NOTE',
      direction: 'OUTBOUND',
      callOutcome: null,
      durationSeconds: null,
      content: null,
      fromStatus: null,
      toStatus: null,
      occurredAt: '2026-12-01T09:00:00.000Z',
      createdAt: '2026-12-01T09:00:00.000Z',
      user: { id: 'user-1', fullName: 'Ahmed' },
      tag: { code: 'POSTPONED', id: null, name: null, status: 'ACTIVE' },
      undoneAt: '2026-12-01T10:00:00.000Z',
    });
    expect(note).toMatchObject({ text: '', by: { en: 'Ahmed' }, tag: { code: 'POSTPONED', status: 'active' }, undone: true });
  });

  it('says why a lead has no score', () => {
    expect(mapScore(null).note).toBe('not_scored');
    expect(mapScore(scoring({ state: 'NEEDS_REVIEW', score: null, bucket: null })).note).toBe('needs_review');
    expect(mapScore(scoring({ state: 'NO_MESSAGES', score: null, bucket: null })).note).toBe('no_messages');
    expect(mapScore(scoring({ state: 'DO_NOT_CONTACT', score: 0, bucket: null })).note).toBe('do_not_contact');
  });

  it('waits on the broker when the client wrote last, unless the client asked to stop', () => {
    const lastClientMessageAt = '2026-12-01T10:00:00.000Z';
    expect(mapLead(lead({ lastClientMessageAt })).waiting.kind).toBe('waiting_on_you');
    expect(mapLead(lead({ lastClientMessageAt: '2026-12-01T08:30:00.000Z' })).waiting.kind).toBe('no_reply');
    const stopped = mapLead(lead({ lastClientMessageAt, scoring: scoring({ state: 'DO_NOT_CONTACT', score: 0, bucket: null }) }));
    expect(stopped.waitingOn).toBe('lead');
    expect(stopped.needsYouToday).toBe(false);
  });
});
