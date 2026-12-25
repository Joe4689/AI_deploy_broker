import {
  getExtensionFromContentType,
  verifyMagicBytes,
} from './magic-number.util';

describe('magic-number.util', () => {
  it('correctly identifies valid PDF magic bytes (%PDF-)', () => {
    const validPdfBuffer = Buffer.from('%PDF-1.7\nSample content');
    expect(verifyMagicBytes(validPdfBuffer, 'application/pdf')).toBe(true);
  });

  it('correctly identifies valid JPEG magic bytes (FF D8 FF)', () => {
    const validJpgBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    expect(verifyMagicBytes(validJpgBuffer, 'image/jpeg')).toBe(true);
  });

  it('correctly identifies valid PNG magic bytes (89 50 4E 47 0D 0A 1A 0A)', () => {
    const validPngBuffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
    ]);
    expect(verifyMagicBytes(validPngBuffer, 'image/png')).toBe(true);
  });

  it('rejects mismatched magic bytes (e.g. executable MZ declared as PDF)', () => {
    const exeBuffer = Buffer.from('MZ\x90\x00\x03\x00\x00\x00');
    expect(verifyMagicBytes(exeBuffer, 'application/pdf')).toBe(false);
    expect(verifyMagicBytes(exeBuffer, 'image/jpeg')).toBe(false);
    expect(verifyMagicBytes(exeBuffer, 'image/png')).toBe(false);
  });

  it('rejects cross-type mismatches (JPEG bytes declared as PNG or PDF)', () => {
    const jpgBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    expect(verifyMagicBytes(jpgBuffer, 'application/pdf')).toBe(false);
    expect(verifyMagicBytes(jpgBuffer, 'image/png')).toBe(false);
  });

  it('rejects buffers shorter than the required magic number', () => {
    const shortPdf = Buffer.from('%PD');
    expect(verifyMagicBytes(shortPdf, 'application/pdf')).toBe(false);

    const empty = Buffer.alloc(0);
    expect(verifyMagicBytes(empty, 'application/pdf')).toBe(false);
  });

  it('rejects unsupported content types', () => {
    const buffer = Buffer.from('test');
    expect(verifyMagicBytes(buffer, 'application/zip')).toBe(false);
    expect(verifyMagicBytes(buffer, 'text/plain')).toBe(false);
  });

  it('returns correct file extensions for content types', () => {
    expect(getExtensionFromContentType('application/pdf')).toBe('pdf');
    expect(getExtensionFromContentType('image/jpeg')).toBe('jpg');
    expect(getExtensionFromContentType('image/png')).toBe('png');
    expect(getExtensionFromContentType('unknown/type')).toBe('bin');
  });
});
