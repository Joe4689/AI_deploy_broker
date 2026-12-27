import { M1Slot } from '../../m1/m1.types';
import { ReadMessage, toChatDetails } from './chat-details.util';

const slot = (patch: Partial<M1Slot>): M1Slot => ({
  name: 'bedrooms',
  raw: '3 غرف',
  clean: 3,
  unit: null,
  confidence: 0.9,
  source: 'model+rule',
  ...patch,
});

const message = (
  id: string,
  hour: number,
  slots: Partial<M1Slot>[],
  abstained = false,
): ReadMessage => ({
  activityId: id,
  abstained,
  slots: slots.map(slot) as unknown as ReadMessage['slots'],
  activity: { occurredAt: new Date(Date.UTC(2026, 11, 25, hour)) },
});

describe('toChatDetails', () => {
  it('takes each detail from the newest message that mentions it', () => {
    const details = toChatDetails([
      message('new', 12, [{ clean: 4, raw: '4 غرف' }]),
      message('old', 9, [
        { clean: 3 },
        { name: 'finishing', clean: 'furnished', raw: 'مفروشة' },
      ]),
      message('nothing', 13, []),
    ]);

    expect(details).toEqual([
      {
        name: 'bedrooms',
        value: 4,
        unit: null,
        raw: '4 غرف',
        confidence: 0.9,
        needsReview: false,
        extractionKind: 'explicit',
        at: new Date(Date.UTC(2026, 11, 25, 12)),
        activityId: 'new',
      },
      expect.objectContaining({ name: 'finishing', activityId: 'old' }),
    ]);
  });

  it('keeps every value of one message, and names the areas like the lead does', () => {
    const details = toChatDetails([
      message('1', 9, [
        { name: 'location', clean: 'loc_sheikh_zayed', raw: 'زايد' },
        { name: 'location', clean: 'Maadi', raw: 'المعادي' },
      ]),
    ]);
    expect(details.map(({ value }) => value)).toEqual([
      'Sheikh Zayed',
      'Maadi',
    ]);
  });

  it('adds up the features of every message', () => {
    const feature = (clean: string) => ({ name: 'features' as const, clean });
    const details = toChatDetails([
      message('1', 9, [feature('garden'), feature('roof')]),
      message('2', 10, [feature('pool'), feature('garden')]),
    ]);
    expect(details.map(({ value, activityId }) => [value, activityId])).toEqual(
      [
        ['pool', '2'],
        ['garden', '2'],
        ['roof', '1'],
      ],
    );
  });

  it('takes back a wish that the client refused later, and the other way round', () => {
    const place = (clean: string) => ({ name: 'location' as const, clean });
    const notThere = (clean: string) => ({
      name: 'excluded' as const,
      kind: 'location' as const,
      clean,
    });
    const details = toChatDetails([
      message('1', 9, [place('loc_october'), notThere('loc_sheikh_zayed')]),
      message('2', 10, [
        place('loc_sheikh_zayed'),
        notThere('loc_october'),
        notThere('loc_maadi'),
      ]),
    ]);
    expect(details.map(({ name, value }) => [name, value])).toEqual([
      ['location', 'Sheikh Zayed'],
      ['excluded', '6th of October'],
      ['excluded', 'Maadi'],
    ]);
  });

  it('keeps what the client said over a later guess from their words', () => {
    const details = toChatDetails([
      message('1', 9, [{ clean: 2 }]),
      message('2', 10, [
        { clean: 3, extraction_kind: 'inferred', reason: 'implied_wish' },
      ]),
    ]);
    expect(details).toEqual([
      expect.objectContaining({ value: 2, extractionKind: 'explicit' }),
    ]);
  });

  it('keeps ranges, units and the installment period', () => {
    const range = { min: 3_000_000, max: 5_000_000 };
    const details = toChatDetails([
      message('1', 9, [
        {
          name: 'monthly_installment',
          clean: 90_000,
          unit: 'EGP',
          period: 'quarterly',
        },
        { name: 'total_price', clean: range, unit: 'EGP' },
      ]),
    ]);
    expect(details).toEqual([
      expect.objectContaining({ name: 'total_price', value: range }),
      expect.objectContaining({
        name: 'monthly_installment',
        value: 90_000,
        unit: 'EGP',
        period: 'quarterly',
      }),
    ]);
    expect(details[0]).not.toHaveProperty('period');
  });

  it('marks what comes from a message M1 was not sure about', () => {
    const details = toChatDetails([message('1', 9, [{}], true)]);
    expect(details[0].needsReview).toBe(true);
  });

  it('shows the words when there is no value, and skips a stored reading it cannot use', () => {
    const broken = { ...message('2', 10, []), slots: { not: 'a list' } };
    const details = toChatDetails([
      broken,
      message('1', 9, [{ name: 'delivery_date', clean: null, raw: 'قريب' }]),
    ]);
    expect(details.map(({ value }) => value)).toEqual(['قريب']);
  });
});
