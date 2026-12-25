import { Prisma } from '@prisma/client';
import { computeCommission } from './commission.util';

describe('commission.util', () => {
  it('computes commission accurately with integer numbers', () => {
    const result = computeCommission(10_000_000, 2.5);
    expect(result.commissionPercent).toBe(2.5);
    expect(result.commissionAmount).toBe(250_000);
  });

  it('computes commission with 2 decimal places rounding half up', () => {
    // 10,500,000 * 1.75 / 100 = 183,750
    const result = computeCommission(10_500_000, 1.75);
    expect(result.commissionPercent).toBe(1.75);
    expect(result.commissionAmount).toBe(183_750);

    // 1,234,567 * 2.33 / 100 = 28765.4111 -> 28765.41
    const fractional = computeCommission(1_234_567, 2.33);
    expect(fractional.commissionPercent).toBe(2.33);
    expect(fractional.commissionAmount).toBe(28765.41);
  });

  it('handles Prisma.Decimal instances', () => {
    const price = new Prisma.Decimal('15000000.00');
    const percent = new Prisma.Decimal('3.00');
    const result = computeCommission(price, percent);
    expect(result.commissionPercent).toBe(3);
    expect(result.commissionAmount).toBe(450_000);
  });

  it('handles 0% commission', () => {
    const result = computeCommission(5_000_000, 0);
    expect(result.commissionPercent).toBe(0);
    expect(result.commissionAmount).toBe(0);
  });

  it('returns nulls when commissionPercent is omitted or null', () => {
    expect(computeCommission(10_000_000, undefined)).toEqual({
      commissionPercent: null,
      commissionAmount: null,
    });
    expect(computeCommission(10_000_000, null)).toEqual({
      commissionPercent: null,
      commissionAmount: null,
    });
  });
});
