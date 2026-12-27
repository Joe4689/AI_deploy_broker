import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from 'node:crypto';

/** Formats an Egyptian national number as +20..., dropping one leading trunk 0. */
function toEgyptianE164(national: string): string {
  return `+20${national.startsWith('0') ? national.slice(1) : national}`;
}

@Injectable()
export class FieldCryptoService {
  private readonly encryptionKey: Buffer;
  private readonly blindIndexKey: Buffer;

  constructor(configService: ConfigService) {
    const encKey = configService.get<string>('FIELD_ENCRYPTION_KEY');
    const blindKey = configService.get<string>('BLIND_INDEX_KEY');

    if (!encKey || !blindKey) {
      throw new Error(
        'FIELD_ENCRYPTION_KEY and BLIND_INDEX_KEY must be configured',
      );
    }

    const encBuf = Buffer.from(encKey, 'base64');
    const blindBuf = Buffer.from(blindKey, 'base64');

    if (encBuf.length !== 32) {
      throw new Error(
        'FIELD_ENCRYPTION_KEY must decode to exactly 32 bytes (base64)',
      );
    }

    if (blindBuf.length !== 32) {
      throw new Error(
        'BLIND_INDEX_KEY must decode to exactly 32 bytes (base64)',
      );
    }

    if (encBuf.equals(blindBuf)) {
      throw new Error(
        'FIELD_ENCRYPTION_KEY and BLIND_INDEX_KEY must be different keys',
      );
    }

    this.encryptionKey = encBuf;
    this.blindIndexKey = blindBuf;
  }

  /**
   * Encrypts plaintext using AES-256-GCM with a random 12-byte IV.
   * Output format: "v1:<iv b64>:<tag b64>:<ct b64>"
   */
  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const ciphertext = Buffer.concat([
      cipher.update(plain, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();

    return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
  }

  /**
   * Decrypts an encrypted token. Rejects unknown versions, invalid formats, or tampered tokens.
   */
  decrypt(token: string): string {
    if (!token || typeof token !== 'string') {
      throw new Error('Invalid token: token must be a non-empty string');
    }

    const parts = token.split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') {
      throw new Error(
        `Unsupported token version or format: expected v1 format, got '${parts[0]}'`,
      );
    }

    const [, ivB64, tagB64, ctB64] = parts;
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const ciphertext = Buffer.from(ctB64, 'base64');

    if (iv.length !== 12 || tag.length !== 16) {
      throw new Error(
        'Invalid token: IV must be 12 bytes and tag must be 16 bytes',
      );
    }

    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey, iv);
    decipher.setAuthTag(tag);

    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');
  }

  /** Encrypts a file with AES-256-GCM. Output: 12-byte IV, 16-byte tag, then the data. */
  encryptBytes(plain: Uint8Array): Uint8Array<ArrayBuffer> {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const data = Buffer.concat([cipher.update(plain), cipher.final()]);
    return new Uint8Array(Buffer.concat([iv, cipher.getAuthTag(), data]));
  }

  decryptBytes(encrypted: Uint8Array): Buffer {
    const bytes = Buffer.from(encrypted);
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey,
      bytes.subarray(0, 12),
    );
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([
      decipher.update(bytes.subarray(28)),
      decipher.final(),
    ]);
  }

  /**
   * Computes HMAC-SHA256 hex blind index for exact search.
   */
  blindIndex(value: string): string {
    return createHmac('sha256', this.blindIndexKey).update(value).digest('hex');
  }

  /**
   * Normalizes phone numbers: digits only, handles Egyptian numbers and prefixes (+20, 0020, 01...).
   */
  static normalizePhone(raw: string): string {
    if (!raw) return '';
    const digits = raw.replace(/\D/g, '');
    if (!digits) return '';

    if (digits.startsWith('0020')) {
      return toEgyptianE164(digits.slice(4));
    }

    if (digits.startsWith('20') && digits.length >= 11) {
      return toEgyptianE164(digits.slice(2));
    }

    if (digits.startsWith('01') && digits.length === 11) {
      return toEgyptianE164(digits);
    }

    if (digits.length === 10 && /^(10|11|12|15)/.test(digits)) {
      return `+20${digits}`;
    }

    return `+${digits}`;
  }

  normalizePhone(raw: string): string {
    return FieldCryptoService.normalizePhone(raw);
  }

  /**
   * Normalizes emails: trims whitespace and lowercases.
   */
  static normalizeEmail(raw: string): string {
    return raw.trim().toLowerCase();
  }

  normalizeEmail(raw: string): string {
    return FieldCryptoService.normalizeEmail(raw);
  }
}
