import { computeOfferFinancials } from './offer-financials.util';

describe('computeOfferFinancials (Unit)', () => {
  it('handles cash purchase (installmentYears === 0) returning null monthly installment', () => {
    const result = computeOfferFinancials({
      totalPrice: 10_000_000,
      downPaymentAmount: 10_000_000,
      installmentYears: 0,
    });

    expect(result.downPaymentPercent).toBe(100);
    expect(result.monthlyInstallment).toBeNull();
  });

  it('computes installments without maintenance deposit', () => {
    // 10.5M total, 15% down = 1,575,000, 8 years = 96 months
    // financed = 8,925,000 / 96 = 92,968.75
    const result = computeOfferFinancials({
      totalPrice: 10_500_000,
      downPaymentAmount: 1_575_000,
      installmentYears: 8,
    });

    expect(result.downPaymentPercent).toBe(15);
    expect(result.monthlyInstallment).toBe(92968.75);
  });

  it('does not let the maintenance deposit change the monthly installment', () => {
    // Maintenance is paid separately on top of the price, so it is not financed:
    // 10M total, 1.5M down, 5 years = 60 months
    // financed = 10,000,000 - 1,500,000 = 8,500,000
    // monthly = 8,500,000 / 60 = 141,666.666... -> 141,666.67
    const result = computeOfferFinancials({
      totalPrice: 10_000_000,
      downPaymentAmount: 1_500_000,
      installmentYears: 5,
      maintenanceDeposit: 500_000,
    });

    expect(result.downPaymentPercent).toBe(15);
    expect(result.monthlyInstallment).toBe(141666.67);
  });

  it('properly rounds downPaymentPercent and monthlyInstallment to 2 decimals', () => {
    // 100 total, 33 down -> 33%
    // 1 year = 12 months, remaining = 67 -> 67 / 12 = 5.58333... -> 5.58
    const result = computeOfferFinancials({
      totalPrice: 100,
      downPaymentAmount: 33,
      installmentYears: 1,
    });

    expect(result.downPaymentPercent).toBe(33);
    expect(result.monthlyInstallment).toBe(5.58);

    // Rounding up: 200 total, 100 down, 3 months -> 100 / 3 = 33.3333... -> 33.33
    // 1 year (12 months), remaining 100 -> 100 / 12 = 8.3333... -> 8.33
    // If remaining is 100 with 18 months -> 5.5555... -> 5.56
    const resultRoundUp = computeOfferFinancials({
      totalPrice: 1000,
      downPaymentAmount: 333.33,
      installmentYears: 1, // 12 months: remaining 666.67 / 12 = 55.5558... -> 55.56
    });

    expect(resultRoundUp.downPaymentPercent).toBe(33.33);
    expect(resultRoundUp.monthlyInstallment).toBe(55.56);
  });

  it('handles edge case of zero down payment and zero total price safely', () => {
    const zeroTotal = computeOfferFinancials({
      totalPrice: 0,
      downPaymentAmount: 0,
      installmentYears: 5,
    });
    expect(zeroTotal.downPaymentPercent).toBe(0);
    expect(zeroTotal.monthlyInstallment).toBe(0);

    const zeroDown = computeOfferFinancials({
      totalPrice: 1_200_000,
      downPaymentAmount: 0,
      installmentYears: 1,
    });
    expect(zeroDown.downPaymentPercent).toBe(0);
    expect(zeroDown.monthlyInstallment).toBe(100_000);
  });
});
