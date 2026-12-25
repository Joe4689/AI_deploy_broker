import { describe, expect, it } from 'vitest';
import {
  areaKeyToString,
  mapLead,
  mapStatusToOutcome,
  mapStatusToStage,
  mapStageToStatus,
  toAreaKey,
  toLocalized,
  toNumber,
  toPropertyType,
  toUnitType,
  type BackendLeadDto,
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
    expect(toAreaKey('North Coast')).toBeNull();

    expect(areaKeyToString('new_cairo')).toBe('New Cairo');
    expect(areaKeyToString('fifth_settlement')).toBe('Fifth Settlement');
    expect(areaKeyToString('new_heliopolis')).toBe('New Heliopolis');
    expect(areaKeyToString('sheikh_zayed')).toBe('Sheikh Zayed');
    expect(areaKeyToString('october')).toBe('6th of October');
  });

  it('maps property types <-> UnitType with apartment fallback', () => {
    expect(toUnitType('APARTMENT')).toBe('apartment');
    expect(toUnitType('VILLA')).toBe('villa');
    expect(toUnitType('TOWNHOUSE')).toBe('townhouse');
    expect(toUnitType('DUPLEX')).toBe('duplex');
    expect(toUnitType('CHALET')).toBe('apartment');
    expect(toUnitType('PENTHOUSE')).toBe('apartment');
    expect(toUnitType(null)).toBe('apartment');

    expect(toPropertyType('apartment')).toBe('APARTMENT');
    expect(toPropertyType('villa')).toBe('VILLA');
    expect(toPropertyType('townhouse')).toBe('TOWNHOUSE');
    expect(toPropertyType('duplex')).toBe('DUPLEX');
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
    expect(lead.slots.unit?.value).toEqual({ kind: 'unit', unitType: 'villa', bedrooms: 3 });
    expect(lead.slots.budget?.value).toEqual({ kind: 'budget', min: 6_000_000, max: 7_500_000 });
    expect(lead.waiting.kind).toBe('no_first_reply');
  });
});
