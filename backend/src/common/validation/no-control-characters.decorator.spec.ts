import { validate } from 'class-validator';
import {
  NoControlCharacters,
  isNoControlCharacters,
} from './no-control-characters.decorator';

class TestSingleDto {
  @NoControlCharacters()
  text!: string;
}

class TestMultilineDto {
  @NoControlCharacters({ allowNewlines: true })
  text!: string;
}

class TestArrayDto {
  @NoControlCharacters()
  areas!: string[];
}

describe('NoControlCharacters Decorator and Utility', () => {
  describe('isNoControlCharacters', () => {
    it('returns true for clean strings', () => {
      expect(isNoControlCharacters('Hello world 123! Cairo, Egypt.')).toBe(true);
      expect(isNoControlCharacters('شقة في القاهرة الجديدة')).toBe(true);
    });

    it('returns false for control characters in strict mode', () => {
      expect(isNoControlCharacters('Hello\x00World')).toBe(false);
      expect(isNoControlCharacters('Hello\x07World')).toBe(false);
      expect(isNoControlCharacters('Hello\x1FWorld')).toBe(false);
      expect(isNoControlCharacters('Hello\x7FWorld')).toBe(false);
      expect(isNoControlCharacters('Line1\nLine2')).toBe(false);
      expect(isNoControlCharacters('Line1\rLine2')).toBe(false);
      expect(isNoControlCharacters('Tab\tSeparated')).toBe(false);
    });

    it('allows newlines, carriage returns, and tabs when allowNewlines is true', () => {
      expect(isNoControlCharacters('Line1\nLine2', { allowNewlines: true })).toBe(true);
      expect(isNoControlCharacters('Line1\r\nLine2', { allowNewlines: true })).toBe(true);
      expect(isNoControlCharacters('Tab\tSeparated', { allowNewlines: true })).toBe(true);
      // But still rejects null bytes, bells, escape characters, etc.
      expect(isNoControlCharacters('Line1\x00Line2', { allowNewlines: true })).toBe(false);
      expect(isNoControlCharacters('Line1\x07Line2', { allowNewlines: true })).toBe(false);
      expect(isNoControlCharacters('Line1\x1bLine2', { allowNewlines: true })).toBe(false);
    });

    it('returns false for non-string values', () => {
      expect(isNoControlCharacters(123)).toBe(false);
      expect(isNoControlCharacters({})).toBe(false);
    });
  });

  describe('Validation class integration', () => {
    it('validates clean text successfully', async () => {
      const dto = new TestSingleDto();
      dto.text = 'Normal valid search';
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('fails when text contains null byte', async () => {
      const dto = new TestSingleDto();
      dto.text = 'Invalid\0Search';
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].constraints?.noControlCharacters).toBeDefined();
    });

    it('allows newlines in multiline DTO', async () => {
      const dto = new TestMultilineDto();
      dto.text = 'First line\nSecond line\nThird line';
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('fails multiline DTO if it contains null bytes', async () => {
      const dto = new TestMultilineDto();
      dto.text = 'First line\0Second line';
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
    });

    it('validates array of strings', async () => {
      const dto = new TestArrayDto();
      dto.areas = ['New Cairo', 'Sheikh Zayed'];
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('fails array if any element contains control characters', async () => {
      const dto = new TestArrayDto();
      dto.areas = ['New Cairo', 'Sheikh\x07Zayed'];
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
    });
  });
});
