import { ConfigService } from '@nestjs/config';
import { FieldCryptoService } from './field-crypto.service';

describe('FieldCryptoService', () => {
  const validKey1 = Buffer.alloc(32, 1).toString('base64');
  const validKey2 = Buffer.alloc(32, 2).toString('base64');

  function createService(
    encKey: string | null = validKey1,
    blindKey: string | null = validKey2,
  ): FieldCryptoService {
    const configService = {
      get: (key: string) => {
        if (key === 'FIELD_ENCRYPTION_KEY') return encKey ?? undefined;
        if (key === 'BLIND_INDEX_KEY') return blindKey ?? undefined;
        return undefined;
      },
    } as unknown as ConfigService;

    return new FieldCryptoService(configService);
  }

  describe('Key validation at startup', () => {
    it('throws if FIELD_ENCRYPTION_KEY is missing', () => {
      expect(() => createService(null, validKey2)).toThrow(
        'FIELD_ENCRYPTION_KEY and BLIND_INDEX_KEY must be configured',
      );
    });

    it('throws if BLIND_INDEX_KEY is missing', () => {
      expect(() => createService(validKey1, null)).toThrow(
        'FIELD_ENCRYPTION_KEY and BLIND_INDEX_KEY must be configured',
      );
    });

    it('throws if FIELD_ENCRYPTION_KEY is not 32 bytes', () => {
      const shortKey = Buffer.alloc(16, 1).toString('base64');
      expect(() => createService(shortKey, validKey2)).toThrow(
        'FIELD_ENCRYPTION_KEY must decode to exactly 32 bytes (base64)',
      );
    });

    it('throws if BLIND_INDEX_KEY is not 32 bytes', () => {
      const shortKey = Buffer.alloc(16, 2).toString('base64');
      expect(() => createService(validKey1, shortKey)).toThrow(
        'BLIND_INDEX_KEY must decode to exactly 32 bytes (base64)',
      );
    });

    it('throws if FIELD_ENCRYPTION_KEY and BLIND_INDEX_KEY are identical', () => {
      expect(() => createService(validKey1, validKey1)).toThrow(
        'FIELD_ENCRYPTION_KEY and BLIND_INDEX_KEY must be different keys',
      );
    });
  });

  describe('Encryption and Decryption', () => {
    let service: FieldCryptoService;

    beforeEach(() => {
      service = createService();
    });

    it('performs successful round-trip encryption and decryption', () => {
      const plaintext = '+201011112233';
      const token = service.encrypt(plaintext);

      expect(token).toMatch(
        /^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/,
      );
      const decrypted = service.decrypt(token);
      expect(decrypted).toBe(plaintext);
    });

    it('generates different ciphertexts for the same plaintext due to random IV', () => {
      const plaintext = 'customer@example.com';
      const token1 = service.encrypt(plaintext);
      const token2 = service.encrypt(plaintext);

      expect(token1).not.toBe(token2);
      expect(service.decrypt(token1)).toBe(plaintext);
      expect(service.decrypt(token2)).toBe(plaintext);
    });

    it('rejects tampered ciphertext', () => {
      const token = service.encrypt('sensitive data');
      const parts = token.split(':');
      // Tamper with ciphertext by corrupting last character
      const ctBuf = Buffer.from(parts[3], 'base64');
      ctBuf[0] ^= 0xff;
      parts[3] = ctBuf.toString('base64');
      const tamperedToken = parts.join(':');

      expect(() => service.decrypt(tamperedToken)).toThrow();
    });

    it('rejects tampered authentication tag', () => {
      const token = service.encrypt('sensitive data');
      const parts = token.split(':');
      // Tamper with auth tag
      const tagBuf = Buffer.from(parts[2], 'base64');
      tagBuf[0] ^= 0xff;
      parts[2] = tagBuf.toString('base64');
      const tamperedToken = parts.join(':');

      expect(() => service.decrypt(tamperedToken)).toThrow();
    });

    it('rejects unsupported version tokens', () => {
      const token = service.encrypt('sensitive data');
      const v2Token = token.replace(/^v1:/, 'v2:');

      expect(() => service.decrypt(v2Token)).toThrow(
        /Unsupported token version/,
      );
    });

    it('rejects invalid or malformed tokens', () => {
      expect(() => service.decrypt('not-a-token')).toThrow();
      expect(() => service.decrypt('')).toThrow();
      expect(() => service.decrypt('v1:short')).toThrow();
    });
  });

  describe('Blind Index', () => {
    let service: FieldCryptoService;

    beforeEach(() => {
      service = createService();
    });

    it('produces deterministic blind index for identical values', () => {
      const hash1 = service.blindIndex('+201011112233');
      const hash2 = service.blindIndex('+201011112233');
      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(64); // SHA-256 hex
    });

    it('produces different blind indexes for different values', () => {
      const hash1 = service.blindIndex('+201011112233');
      const hash2 = service.blindIndex('+201011112234');
      expect(hash1).not.toBe(hash2);
    });

    it('is key-dependent: different keys produce different blind indexes', () => {
      const otherKey = Buffer.alloc(32, 9).toString('base64');
      const service2 = createService(validKey1, otherKey);

      const hash1 = service.blindIndex('+201011112233');
      const hash2 = service2.blindIndex('+201011112233');

      expect(hash1).not.toBe(hash2);
    });
  });

  describe('Phone and Email Normalization', () => {
    let service: FieldCryptoService;

    beforeEach(() => {
      service = createService();
    });

    it('normalizes Egyptian phone numbers with 01 prefix to +20', () => {
      expect(service.normalizePhone('01011112233')).toBe('+201011112233');
      expect(service.normalizePhone('01123456789')).toBe('+201123456789');
      expect(service.normalizePhone('01234567890')).toBe('+201234567890');
      expect(service.normalizePhone('01555555555')).toBe('+201555555555');
    });

    it('handles Egyptian phone numbers with formatting characters', () => {
      expect(service.normalizePhone('010-1111-2233')).toBe('+201011112233');
      expect(service.normalizePhone('(010) 1111 2233')).toBe('+201011112233');
    });

    it('handles Egyptian phone numbers with 0020 and +20 and 20 prefixes', () => {
      expect(service.normalizePhone('+201011112233')).toBe('+201011112233');
      expect(service.normalizePhone('00201011112233')).toBe('+201011112233');
      expect(service.normalizePhone('201011112233')).toBe('+201011112233');
      expect(service.normalizePhone('002001011112233')).toBe('+201011112233');
      expect(service.normalizePhone('+20 10 1111 2233')).toBe('+201011112233');
    });

    it('normalizes email addresses by trimming and lowercasing', () => {
      expect(service.normalizeEmail('  User@Example.COM  ')).toBe(
        'user@example.com',
      );
      expect(service.normalizeEmail('ahmed.zaki@BROKERIQ.com')).toBe(
        'ahmed.zaki@brokeriq.com',
      );
    });
  });

  describe('File encryption', () => {
    it('gives the same bytes back, and stores other ones', () => {
      const service = createService();
      const sound = Buffer.from([0, 1, 2, 255, 254, 0]);
      const stored = service.encryptBytes(sound);
      expect(Buffer.from(stored).includes(sound)).toBe(false);
      expect(service.decryptBytes(stored)).toEqual(sound);
    });

    it('refuses bytes that were changed', () => {
      const service = createService();
      const stored = service.encryptBytes(Buffer.from('sound'));
      stored[stored.length - 1] ^= 1;
      expect(() => service.decryptBytes(stored)).toThrow();
    });
  });
});
