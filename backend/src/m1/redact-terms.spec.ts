import { buildRedactTerms, M1_REDACT_TERMS_LIMIT } from './redact-terms';

describe('buildRedactTerms', () => {
  it('gives each full name and first name once, without titles', () => {
    expect(
      buildRedactTerms(['Dr. Ahmed Zayed', 'Amr  Hassan', 'Amr Hassan', 'منى']),
    ).toEqual(['Ahmed Zayed', 'Ahmed', 'Amr Hassan', 'Amr', 'منى']);
  });

  it('skips missing, empty and one-letter names, and stays within what M1 accepts', () => {
    expect(buildRedactTerms([null, undefined, '  ', 'A', 'x'.repeat(201)])).toEqual([]);
    const many = Array.from({ length: 20 }, (_, i) => `Name${i} Family${i}`);
    expect(buildRedactTerms(many)).toHaveLength(M1_REDACT_TERMS_LIMIT);
  });
});
