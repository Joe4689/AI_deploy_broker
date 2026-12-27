import { PropertyType } from '@prisma/client';
import { M1Slot } from './m1.types';
import { mapSuggestions } from './suggestions.mapper';

const makeSlot = (
  overrides: Partial<M1Slot> & Pick<M1Slot, 'name' | 'clean'>,
): M1Slot => ({
  raw: 'text',
  unit: null,
  confidence: 0.9,
  source: 'rule',
  ...overrides,
});

const emptyLead = {
  propertyType: null,
  preferredAreas: [] as string[],
  budgetMax: null,
};

const CLEARLY_SAID = { extractionKind: 'explicit', raw: 'text' };

describe('mapSuggestions', () => {
  it('maps the CONTEXT.md example to villa / New Cairo / 2,000,000', () => {
    const slots: M1Slot[] = [
      makeSlot({
        name: 'property_type',
        raw: 'فيلا',
        clean: 'villa',
        confidence: 0.91,
      }),
      makeSlot({
        name: 'location',
        raw: 'التجمع',
        clean: 'loc_new_cairo',
        confidence: 0.89,
      }),
      makeSlot({
        name: 'total_price',
        raw: '2 مليون',
        clean: 2_000_000,
        unit: 'EGP',
        confidence: 0.84,
        source: 'model+rule',
      }),
      makeSlot({
        name: 'payment_type',
        raw: 'تقسيط',
        clean: 'installments',
        confidence: 0.94,
      }),
    ];

    const result = mapSuggestions(slots, emptyLead);

    expect(result.suggestions).toEqual([
      {
        field: 'propertyType',
        value: PropertyType.VILLA,
        label: 'property type',
        ...CLEARLY_SAID,
        raw: 'فيلا',
      },
      {
        field: 'preferredAreas',
        value: 'New Cairo',
        label: 'preferred area',
        ...CLEARLY_SAID,
        raw: 'التجمع',
      },
      {
        field: 'budgetMax',
        value: 2_000_000,
        label: 'budget (price mentioned)',
        ...CLEARLY_SAID,
        raw: '2 مليون',
      },
    ]);
    expect(result.details).toEqual([
      {
        name: 'payment_type',
        value: 'installments',
        unit: null,
      },
    ]);
  });

  it('maps apartment, duplex, townhouse and loc_tagamoa / loc_sheikh_zayed', () => {
    const slots: M1Slot[] = [
      makeSlot({ name: 'property_type', clean: 'duplex', confidence: 0.85 }),
      makeSlot({ name: 'location', clean: 'loc_tagamoa', confidence: 0.85 }),
      makeSlot({ name: 'location', clean: 'loc_new_cairo', confidence: 0.88 }),
      makeSlot({
        name: 'location',
        clean: 'loc_sheikh_zayed',
        confidence: 0.86,
      }),
    ];

    const result = mapSuggestions(slots, emptyLead);
    expect(result.suggestions).toEqual([
      {
        field: 'propertyType',
        value: PropertyType.DUPLEX,
        label: 'property type',
        ...CLEARLY_SAID,
      },
      {
        field: 'preferredAreas',
        value: 'New Cairo',
        label: 'preferred area',
        ...CLEARLY_SAID,
      },
      {
        field: 'preferredAreas',
        value: 'Sheikh Zayed',
        label: 'preferred area',
        ...CLEARLY_SAID,
      },
    ]);

    expect(
      mapSuggestions(
        [makeSlot({ name: 'property_type', clean: 'apartment' })],
        emptyLead,
      ).suggestions,
    ).toEqual([
      {
        field: 'propertyType',
        value: PropertyType.APARTMENT,
        label: 'property type',
        ...CLEARLY_SAID,
      },
    ]);

    expect(
      mapSuggestions(
        [makeSlot({ name: 'property_type', clean: 'townhouse' })],
        emptyLead,
      ).suggestions,
    ).toEqual([
      {
        field: 'propertyType',
        value: PropertyType.TOWNHOUSE,
        label: 'property type',
        ...CLEARLY_SAID,
      },
    ]);
  });

  it('produces no budget suggestion when two different total_price values are present', () => {
    const slots: M1Slot[] = [
      makeSlot({
        name: 'total_price',
        clean: 2_000_000,
        unit: 'EGP',
        confidence: 0.9,
      }),
      makeSlot({
        name: 'total_price',
        clean: 3_500_000,
        unit: 'EGP',
        confidence: 0.88,
      }),
    ];

    const result = mapSuggestions(slots, emptyLead);
    expect(result.suggestions).toEqual([]);
  });

  it('produces a budget suggestion when the same total_price appears twice', () => {
    const slots: M1Slot[] = [
      makeSlot({
        name: 'total_price',
        clean: 2_000_000,
        unit: 'EGP',
        confidence: 0.9,
      }),
      makeSlot({
        name: 'total_price',
        clean: 2_000_000,
        unit: 'EGP',
        confidence: 0.85,
      }),
    ];

    const result = mapSuggestions(slots, emptyLead);
    expect(result.suggestions).toEqual([
      {
        field: 'budgetMax',
        value: 2_000_000,
        label: 'budget (price mentioned)',
        ...CLEARLY_SAID,
      },
    ]);
  });

  it('produces no budget suggestion for tiny total_price like 3 (below 100,000)', () => {
    const slots: M1Slot[] = [
      makeSlot({
        name: 'total_price',
        clean: 3,
        unit: 'EGP',
        confidence: 0.92,
      }),
    ];

    const result = mapSuggestions(slots, emptyLead);
    expect(result.suggestions).toEqual([]);
  });

  it('ignores slots below the 0.6 confidence floor', () => {
    const slots: M1Slot[] = [
      makeSlot({ name: 'property_type', clean: 'villa', confidence: 0.59 }),
      makeSlot({ name: 'location', clean: 'loc_new_cairo', confidence: 0.5 }),
      makeSlot({
        name: 'total_price',
        clean: 2_500_000,
        unit: 'EGP',
        confidence: 0.55,
      }),
    ];

    const result = mapSuggestions(slots, emptyLead);
    expect(result.suggestions).toEqual([]);
  });

  it('omits suggestions equal to current lead propertyType or budgetMax', () => {
    const slots: M1Slot[] = [
      makeSlot({ name: 'property_type', clean: 'villa', confidence: 0.92 }),
      makeSlot({
        name: 'total_price',
        clean: 2_000_000,
        unit: 'EGP',
        confidence: 0.9,
      }),
    ];

    const result = mapSuggestions(slots, {
      propertyType: PropertyType.VILLA,
      preferredAreas: [],
      budgetMax: 2_000_000,
    });
    expect(result.suggestions).toEqual([]);

    const decimalResult = mapSuggestions(slots, {
      propertyType: PropertyType.VILLA,
      preferredAreas: [],
      budgetMax: { toString: () => '2000000' },
    });
    expect(decimalResult.suggestions).toEqual([]);
  });

  it('omits area suggestion when already present in lead.preferredAreas', () => {
    const slots: M1Slot[] = [
      makeSlot({
        name: 'location',
        clean: 'loc_new_cairo',
        confidence: 0.91,
      }),
      makeSlot({
        name: 'location',
        clean: 'loc_sheikh_zayed',
        confidence: 0.9,
      }),
    ];

    const result = mapSuggestions(slots, {
      propertyType: null,
      preferredAreas: ['New Cairo'],
      budgetMax: null,
    });
    expect(result.suggestions).toEqual([
      {
        field: 'preferredAreas',
        value: 'Sheikh Zayed',
        label: 'preferred area',
        ...CLEARLY_SAID,
      },
    ]);
  });

  it.each([
    ['standalone_villa', PropertyType.VILLA],
    ['twin_house', PropertyType.TWIN_HOUSE],
    ['penthouse', PropertyType.PENTHOUSE],
    ['chalet', PropertyType.CHALET],
    ['office', PropertyType.OFFICE],
    ['retail', PropertyType.RETAIL],
    ['studio', PropertyType.STUDIO],
    ['clinic', PropertyType.CLINIC],
    ['fnb', PropertyType.FNB],
    ['other', PropertyType.OTHER],
  ])('maps property type %s', (clean, value) => {
    const slots = [makeSlot({ name: 'property_type', clean })];
    expect(mapSuggestions(slots, emptyLead).suggestions).toEqual([
      { field: 'propertyType', value, label: 'property type', ...CLEARLY_SAID },
    ]);
  });

  it('says how each suggestion was read, so the broker checks what was not said', () => {
    const slots = [
      makeSlot({
        name: 'location',
        clean: 'loc_ras_el_hekma',
        extraction_kind: 'inferred',
        raw: 'ذا ميد',
      }),
    ];
    expect(mapSuggestions(slots, emptyLead).suggestions).toEqual([
      {
        field: 'preferredAreas',
        value: 'Ras El Hekma',
        label: 'preferred area',
        extractionKind: 'inferred',
        raw: 'ذا ميد',
      },
    ]);
  });

  it('returns bedrooms and other informational slots as details only', () => {
    const slots: M1Slot[] = [
      makeSlot({ name: 'bedrooms', raw: '3 غرف', clean: 3, confidence: 0.9 }),
      makeSlot({
        name: 'down_payment',
        raw: '500 الف',
        clean: 500_000,
        unit: 'EGP',
        confidence: 0.88,
      }),
    ];

    const result = mapSuggestions(slots, emptyLead);
    expect(result.suggestions).toEqual([]);
    expect(result.details).toEqual([
      { name: 'bedrooms', value: 3, unit: null },
      { name: 'down_payment', value: 500_000, unit: 'EGP' },
    ]);
  });

  it('ignores M1 values that match Object.prototype keys instead of throwing', () => {
    const slots: M1Slot[] = [
      makeSlot({ name: 'location', clean: 'constructor' }),
      makeSlot({ name: 'property_type', clean: 'toString' }),
    ];
    expect(mapSuggestions(slots, emptyLead).suggestions).toEqual([]);
  });

  it('uses the top of a price range as the budget, and shows other ranges as text', () => {
    const slots: M1Slot[] = [
      makeSlot({
        name: 'total_price',
        clean: { min: 3_000_000, max: 5_000_000 },
        unit: 'EGP',
      }),
      makeSlot({ name: 'area_m2', clean: { min: 100, max: 150 }, unit: 'm2' }),
      makeSlot({ name: 'bedrooms', clean: { min: 4, max: null } }),
    ];
    const result = mapSuggestions(slots, emptyLead);
    expect(result.suggestions).toEqual([
      {
        field: 'budgetMax',
        value: 5_000_000,
        label: 'budget (price mentioned)',
        ...CLEARLY_SAID,
      },
    ]);
    expect(result.details).toEqual([
      { name: 'area_m2', value: '100-150', unit: 'm2' },
      { name: 'bedrooms', value: '4+', unit: null },
    ]);
  });

  it('gives no budget suggestion for a price in another currency', () => {
    const slots: M1Slot[] = [
      makeSlot({ name: 'total_price', clean: 2_000_000, unit: 'USD' }),
    ];
    expect(mapSuggestions(slots, emptyLead).suggestions).toEqual([]);
  });
});
