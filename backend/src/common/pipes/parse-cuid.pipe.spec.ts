import { BadRequestException } from '@nestjs/common';
import { ParseCuidPipe } from './parse-cuid.pipe';

describe('ParseCuidPipe', () => {
  let pipe: ParseCuidPipe;

  beforeEach(() => {
    pipe = new ParseCuidPipe();
  });

  it('passes for valid CUID v1 (25 chars starting with c)', () => {
    const validCuidV1 = 'cjld2cyuq0000t3rmniod1foy';
    expect(pipe.transform(validCuidV1)).toBe(validCuidV1);
  });

  it('passes for valid CUID v2 (24-32 alphanumeric chars)', () => {
    const validCuidV2 = 'ck0123456789012345678901';
    expect(pipe.transform(validCuidV2)).toBe(validCuidV2);
  });

  it('throws BadRequestException for invalid strings', () => {
    expect(() => pipe.transform('12345')).toThrow(BadRequestException);
    expect(() => pipe.transform('invalid-id')).toThrow(BadRequestException);
    expect(() => pipe.transform('550e8400-e29b-41d4-a716-446655440000')).toThrow(
      BadRequestException,
    );
    expect(() => pipe.transform('')).toThrow(BadRequestException);
    expect(() => pipe.transform(null as any)).toThrow(BadRequestException);
  });
});
