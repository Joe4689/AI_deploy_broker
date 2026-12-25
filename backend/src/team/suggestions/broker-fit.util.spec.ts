import { brokerFacts, brokerFit } from './broker-fit.util';

describe('brokerFit', () => {
  it('computes 0.79 for { dealsInArea: 3, firstReplyMin: 10, overCapacity: false }', () => {
    expect(brokerFit({ dealsInArea: 3, firstReplyMin: 10, overCapacity: false })).toBe(0.79);
  });

  it('clamps to 0.4 for { dealsInArea: 0, firstReplyMin: 60, overCapacity: true }', () => {
    expect(brokerFit({ dealsInArea: 0, firstReplyMin: 60, overCapacity: true })).toBe(0.4);
  });

  it('caps dealsInArea bonus at 3 and computes 0.85 for { dealsInArea: 10, firstReplyMin: 0, overCapacity: false }', () => {
    expect(brokerFit({ dealsInArea: 10, firstReplyMin: 0, overCapacity: false })).toBe(0.85);
  });
});

describe('brokerFacts', () => {
  it('returns deals_in_area, first_reply, and load when dealsInArea >= 2 and not over capacity', () => {
    const facts = brokerFacts({
      dealsInArea: 2,
      firstReplyMin: 12,
      active: 8,
      capacity: 25,
      overCapacity: false,
    });
    expect(facts.map((f) => f.kind)).toEqual(['deals_in_area', 'first_reply', 'load']);
  });

  it('returns first_reply and knows_area when dealsInArea is 1', () => {
    const facts = brokerFacts({
      dealsInArea: 1,
      firstReplyMin: 12,
      active: 8,
      capacity: 25,
      overCapacity: false,
    });
    expect(facts.map((f) => f.kind)).toEqual(['first_reply', 'knows_area']);
  });

  it('returns only first_reply when over capacity with 0 deals in area', () => {
    const facts = brokerFacts({
      dealsInArea: 0,
      firstReplyMin: 30,
      active: 25,
      capacity: 25,
      overCapacity: true,
    });
    expect(facts.map((f) => f.kind)).toEqual(['first_reply']);
  });
});
