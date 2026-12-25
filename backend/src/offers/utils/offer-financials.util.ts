export interface OfferFinancialInputs {
  totalPrice: number;
  downPaymentAmount: number;
  installmentYears: number;
  maintenanceDeposit?: number | null;
}

export interface OfferFinancialOutputs {
  downPaymentPercent: number;
  monthlyInstallment: number | null;
}

/**
 * Computes financial metrics for an offer.
 *
 * Maintenance deposit policy: in Egyptian practice the maintenance deposit is a separate payment on
 * top of the unit price (usually due at delivery). It is neither part of totalPrice nor financed, so
 * it does not affect the installment:
 *   monthlyInstallment = (totalPrice - downPaymentAmount) / (installmentYears * 12)
 *
 * When installmentYears is 0 (cash purchase), monthlyInstallment is null.
 * All computed numbers are rounded to 2 decimal places.
 */
export function computeOfferFinancials(
  inputs: OfferFinancialInputs,
): OfferFinancialOutputs {
  const { totalPrice, downPaymentAmount, installmentYears } = inputs;

  const rawPercent =
    totalPrice > 0 ? (downPaymentAmount / totalPrice) * 100 : 0;
  const downPaymentPercent =
    Math.round((rawPercent + Number.EPSILON) * 100) / 100;

  if (installmentYears === 0) {
    return {
      downPaymentPercent,
      monthlyInstallment: null,
    };
  }

  const financedAmount = totalPrice - downPaymentAmount;
  const totalMonths = installmentYears * 12;
  const rawMonthly = financedAmount / totalMonths;
  const monthlyInstallment =
    Math.round((rawMonthly + Number.EPSILON) * 100) / 100;

  return {
    downPaymentPercent,
    monthlyInstallment,
  };
}
