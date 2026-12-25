import {
  buildWhatsAppShareMessage,
  formatPriceRange,
  PropertyForWhatsApp,
} from './whatsapp-message.util';

describe('buildWhatsAppShareMessage (Unit)', () => {
  const propertyA: PropertyForWhatsApp = {
    title: 'Palm Hills Palma',
    project: {
      name: 'Palm Hills',
      area: 'New Cairo',
    },
    priceMin: 9000000,
    priceMax: 11000000,
    bedrooms: 3,
    deliveryDate: new Date('2028-06-30T00:00:00.000Z'),
  };

  const propertyB: PropertyForWhatsApp = {
    title: 'ZED Park Apartment',
    project: {
      name: 'ZED Towers',
      area: 'Sheikh Zayed',
    },
    priceMin: 8500000,
    priceMax: 10000000,
    bedrooms: 2,
    deliveryDate: new Date('2026-12-31T00:00:00.000Z'),
  };

  it('formats price range in EGP with millions (e.g. 9.0M - 11.0M EGP)', () => {
    expect(formatPriceRange(9000000, 11000000)).toBe('9.0M - 11.0M EGP');
    expect(formatPriceRange(8500000, 10000000)).toBe('8.5M - 10.0M EGP');
  });

  it('builds Arabic message with greeting containing lead first name', () => {
    const result = buildWhatsAppShareMessage({
      leadName: 'Mohamed Ali',
      leadPhone: '+201011110001',
      properties: [propertyA],
    });

    expect(result.text).toContain('أهلاً Mohamed،');
  });

  it('formats each property line as: title - project/area - price range - bedrooms - delivery year', () => {
    const result = buildWhatsAppShareMessage({
      leadName: 'Amr Hassan',
      leadPhone: '+201011110002',
      properties: [propertyA, propertyB],
    });

    const expectedLineA =
      'Palm Hills Palma - Palm Hills/New Cairo - 9.0M - 11.0M EGP - 3 غرف - تسليم 2028';
    const expectedLineB =
      'ZED Park Apartment - ZED Towers/Sheikh Zayed - 8.5M - 10.0M EGP - 2 غرف - تسليم 2026';

    expect(result.text).toContain(expectedLineA);
    expect(result.text).toContain(expectedLineB);
  });

  it('appends broker custom message at the end when provided', () => {
    const customMessage = 'Here are the options we discussed today!';
    const result = buildWhatsAppShareMessage({
      leadName: 'Amr Hassan',
      leadPhone: '+201011110002',
      properties: [propertyA],
      message: customMessage,
    });

    expect(result.text.endsWith(customMessage)).toBe(true);
  });

  it('generates wa.me URL stripping non-digits from phone and URL-encoding the text', () => {
    const result = buildWhatsAppShareMessage({
      leadName: 'Nour Ibrahim',
      leadPhone: '+20 (101) 111-0005',
      properties: [propertyA],
    });

    expect(result.url.startsWith('https://wa.me/201011110005?text=')).toBe(true);
    const encodedText = result.url.replace('https://wa.me/201011110005?text=', '');
    expect(decodeURIComponent(encodedText)).toBe(result.text);
  });
});
