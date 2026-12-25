export interface PropertyForWhatsApp {
  title: string;
  project: {
    name: string;
    area: string;
  };
  priceMin: number | { toString(): string };
  priceMax: number | { toString(): string };
  bedrooms?: number | null;
  deliveryDate?: Date | string | null;
}

export interface WhatsAppShareParams {
  leadName: string;
  leadPhone: string;
  properties: PropertyForWhatsApp[];
  message?: string | null;
}

export interface WhatsAppShareResult {
  text: string;
  url: string;
}

export function formatEgpPrice(val: number): string {
  if (val >= 1_000_000) {
    const millions = val / 1_000_000;
    return `${millions.toFixed(1)}M`;
  }
  if (val >= 1_000) {
    const thousands = val / 1_000;
    return `${thousands.toFixed(0)}K`;
  }
  return val.toString();
}

export function formatPriceRange(
  min: number | { toString(): string },
  max: number | { toString(): string },
): string {
  const minNum = Number(min);
  const maxNum = Number(max);
  return `${formatEgpPrice(minNum)} - ${formatEgpPrice(maxNum)} EGP`;
}

/**
 * Pure function building prefilled WhatsApp text and wa.me URL for shared properties.
 * Text is in Arabic:
 * - Greeting with lead's first name
 * - One line per property: title - project/area - price range formatted like "9.0M - 11.0M EGP" - bedrooms - delivery year
 * - Broker's optional message
 * URL: https://wa.me/<lead phone digits without +>?text=<encodeURIComponent(text)>
 */
export function buildWhatsAppShareMessage(
  params: WhatsAppShareParams,
): WhatsAppShareResult {
  const firstName = params.leadName.trim().split(/\s+/)[0] || params.leadName;
  const greeting = `أهلاً ${firstName}،`;

  const propertyLines = params.properties.map((p) => {
    const parts: string[] = [
      p.title,
      `${p.project.name}/${p.project.area}`,
      formatPriceRange(p.priceMin, p.priceMax),
    ];

    if (p.bedrooms != null) {
      parts.push(`${p.bedrooms} غرف`);
    }

    if (p.deliveryDate) {
      const year = new Date(p.deliveryDate).getFullYear();
      parts.push(`تسليم ${year}`);
    }

    return parts.join(' - ');
  });

  const lines: string[] = [greeting, '', ...propertyLines];

  if (params.message?.trim()) {
    lines.push('', params.message.trim());
  }

  const text = lines.join('\n');
  const phoneDigits = params.leadPhone.replace(/\D/g, '');
  const url = `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`;

  return {
    text,
    url,
  };
}
