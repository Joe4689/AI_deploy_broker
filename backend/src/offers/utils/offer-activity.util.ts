/** Rounds to at most 2 decimals and drops trailing zeros (10 -> "10", 10.50 -> "10.5"). */
function formatScaled(value: number): string {
  return parseFloat(value.toFixed(2)).toString();
}

export function formatPriceCompact(price: number): string {
  if (price >= 1_000_000) {
    return `${formatScaled(price / 1_000_000)}M EGP`;
  }
  if (price >= 1_000) {
    return `${formatScaled(price / 1_000)}K EGP`;
  }
  return `${price} EGP`;
}

export function buildOfferCreatedActivityContent(params: {
  version: number;
  propertyTitle: string;
  unitCode?: string | null;
  totalPrice: number;
  downPaymentPercent: number;
  installmentYears: number;
}): string {
  const unitStr = params.unitCode?.trim() ? ` (unit ${params.unitCode.trim()})` : '';
  const priceFormatted = formatPriceCompact(params.totalPrice);
  const yearsStr =
    params.installmentYears === 0
      ? 'cash'
      : `${params.installmentYears} ${params.installmentYears === 1 ? 'year' : 'years'}`;
  return `Offer v${params.version} for ${params.propertyTitle}${unitStr}: ${priceFormatted}, ${params.downPaymentPercent}% down, ${yearsStr}`;
}

export function buildClientResponseActivityContent(params: {
  version: number;
  propertyTitle: string;
  response: 'ACCEPTED' | 'REJECTED';
  note?: string | null;
}): string {
  const action = params.response === 'ACCEPTED' ? 'accepted' : 'rejected';
  const base = `Client ${action} offer v${params.version} for ${params.propertyTitle}`;
  return params.note?.trim() ? `${base}: ${params.note.trim()}` : base;
}

export function buildOfferWithdrawnActivityContent(params: {
  version: number;
  propertyTitle: string;
  reason: string;
}): string {
  return `Offer v${params.version} for ${params.propertyTitle} withdrawn: ${params.reason.trim()}`;
}
