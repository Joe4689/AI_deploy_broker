import { Prisma } from '@prisma/client';

export interface CommissionResult {
  commissionPercent: number | null;
  commissionAmount: number | null;
}

/**
 * Computes the commission amount snapshot from final price and commission percent.
 * commissionAmount = round(finalPrice * commissionPercent / 100, 2)
 * If commissionPercent is omitted or null, returns null for both.
 */
export function computeCommission(
  finalPrice: number | Prisma.Decimal,
  commissionPercent?: number | Prisma.Decimal | null,
): CommissionResult {
  if (commissionPercent === undefined || commissionPercent === null) {
    return {
      commissionPercent: null,
      commissionAmount: null,
    };
  }

  const priceDec =
    finalPrice instanceof Prisma.Decimal
      ? finalPrice
      : new Prisma.Decimal(finalPrice);
  const pctDec =
    commissionPercent instanceof Prisma.Decimal
      ? commissionPercent
      : new Prisma.Decimal(commissionPercent);

  const amountDec = priceDec
    .times(pctDec)
    .dividedBy(100)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  return {
    commissionPercent: pctDec.toDecimalPlaces(2).toNumber(),
    commissionAmount: amountDec.toNumber(),
  };
}
