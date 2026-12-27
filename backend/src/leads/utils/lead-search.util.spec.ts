import { jest } from '@jest/globals';
import { FieldCryptoService } from '../../crypto/field-crypto.service';
import { isPhoneNumberSearch, buildLeadSearchFilter } from './lead-search.util';

describe('Lead Search Utilities', () => {
  let mockCrypto: FieldCryptoService;
  let normalizePhoneMock: jest.Mock;
  let blindIndexMock: jest.Mock;

  beforeEach(() => {
    normalizePhoneMock = jest.fn((phone: string) => {
      const digits = phone.replace(/\D/g, '');
      if (digits.startsWith('01')) return `+20${digits.slice(1)}`;
      if (digits.startsWith('20')) return `+20${digits.slice(2)}`;
      return `+${digits}`;
    });
    blindIndexMock = jest.fn((val: string) => `hash_of_${val}`);

    mockCrypto = {
      normalizePhone: normalizePhoneMock,
      blindIndex: blindIndexMock,
    } as unknown as FieldCryptoService;
  });

  describe('isPhoneNumberSearch', () => {
    it('detects Egyptian and international phone numbers', () => {
      expect(isPhoneNumberSearch('0100 123 4567')).toBe(true);
      expect(isPhoneNumberSearch('+20 100 123 4567')).toBe(true);
      expect(isPhoneNumberSearch('01001112233')).toBe(true);
      expect(isPhoneNumberSearch('0100-222-3344')).toBe(true);
      expect(isPhoneNumberSearch('(02) 23456789')).toBe(true);
    });

    it('detects names with numbers as name search (not phone)', () => {
      expect(isPhoneNumberSearch('Ahmed')).toBe(false);
      expect(isPhoneNumberSearch('Compound 5')).toBe(false);
      expect(isPhoneNumberSearch('Building 1234567')).toBe(false);
      expect(isPhoneNumberSearch('أحمد زكي')).toBe(false);
    });

    it('rejects short numbers (< 7 digits) from being treated as full phone search', () => {
      expect(isPhoneNumberSearch('123')).toBe(false);
      expect(isPhoneNumberSearch('0100')).toBe(false);
      expect(isPhoneNumberSearch('')).toBe(false);
    });
  });

  describe('buildLeadSearchFilter', () => {
    it('returns undefined for empty query', () => {
      expect(buildLeadSearchFilter('', mockCrypto)).toBeUndefined();
      expect(buildLeadSearchFilter('   ', mockCrypto)).toBeUndefined();
    });

    it('builds phoneHash match when query is a phone number', () => {
      const filter = buildLeadSearchFilter('0100 123 4567', mockCrypto);
      expect(normalizePhoneMock).toHaveBeenCalledWith('0100 123 4567');
      expect(blindIndexMock).toHaveBeenCalledWith('+201001234567');
      expect(filter).toEqual({
        phoneHash: 'hash_of_+201001234567',
      });
    });

    it('builds case-insensitive contains on fullName when query is a name', () => {
      const filter = buildLeadSearchFilter('Ahmed Zaki', mockCrypto);
      expect(normalizePhoneMock).not.toHaveBeenCalled();
      expect(filter).toEqual({
        fullName: {
          contains: 'Ahmed Zaki',
          mode: 'insensitive',
        },
      });
    });

    it('looks in the WhatsApp messages too when asked, but not for a phone number', () => {
      const text = { contains: 'garden', mode: 'insensitive' };
      expect(buildLeadSearchFilter('garden', mockCrypto, true)).toEqual({
        OR: [
          { fullName: text },
          { activities: { some: { type: 'WHATSAPP', content: text } } },
        ],
      });
      expect(
        buildLeadSearchFilter('0100 123 4567', mockCrypto, true),
      ).toHaveProperty('phoneHash');
    });
  });
});
