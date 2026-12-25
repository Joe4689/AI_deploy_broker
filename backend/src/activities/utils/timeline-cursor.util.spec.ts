import { BadRequestException } from '@nestjs/common';
import {
  decodeTimelineCursor,
  encodeTimelineCursor,
} from './timeline-cursor.util';

describe('timeline-cursor.util', () => {
  it('roundtrips cursor encoding and decoding correctly', () => {
    const original = {
      occurredAt: new Date('2026-10-24T10:30:00.000Z'),
      id: 'clh1activity0000000000001',
    };

    const encoded = encodeTimelineCursor(original);
    expect(typeof encoded).toBe('string');
    expect(encoded.length).toBeGreaterThan(0);

    const decoded = decodeTimelineCursor(encoded);
    expect(decoded.occurredAt.toISOString()).toBe(original.occurredAt.toISOString());
    expect(decoded.id).toBe(original.id);
  });

  it('roundtrips cursor with createdAt correctly', () => {
    const original = {
      createdAt: new Date('2026-10-24T10:30:00.000Z'),
      id: 'cnotif0000000000000000001',
    };

    const encoded = encodeTimelineCursor(original);
    const decoded = decodeTimelineCursor(encoded);
    expect(decoded.createdAt.toISOString()).toBe(original.createdAt.toISOString());
    expect(decoded.id).toBe(original.id);
  });

  it('throws BadRequestException for invalid base64 or non-JSON cursor', () => {
    expect(() => decodeTimelineCursor('not-valid-base64-json@@@')).toThrow(
      BadRequestException,
    );
  });

  it('throws BadRequestException for JSON without required fields', () => {
    const invalidJson = Buffer.from(JSON.stringify({ onlyId: '123' })).toString(
      'base64url',
    );
    expect(() => decodeTimelineCursor(invalidJson)).toThrow(BadRequestException);
  });

  it('throws BadRequestException for JSON with invalid date string', () => {
    const invalidDateJson = Buffer.from(
      JSON.stringify({ occurredAt: 'not-a-date', id: '123' }),
    ).toString('base64url');
    expect(() => decodeTimelineCursor(invalidDateJson)).toThrow(
      BadRequestException,
    );
  });
});
