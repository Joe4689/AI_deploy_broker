import { formatPriceCompact } from '../../offers/utils/offer-activity.util';

export function buildDealClosedActivityContent(params: {
  propertyTitle: string;
  unitCode?: string | null;
  finalPrice: number;
}): string {
  const unitStr = params.unitCode?.trim()
    ? ` (unit ${params.unitCode.trim()})`
    : '';
  const priceFormatted = formatPriceCompact(params.finalPrice);
  return `Deal closed: ${params.propertyTitle}${unitStr} for ${priceFormatted}`;
}
