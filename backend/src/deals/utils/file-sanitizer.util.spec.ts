import { sanitizeFileName } from './file-sanitizer.util';

describe('file-sanitizer.util', () => {
  it('preserves clean filenames', () => {
    expect(sanitizeFileName('contract-agreement.pdf')).toBe(
      'contract-agreement.pdf',
    );
  });

  it('preserves Arabic unicode letters', () => {
    expect(sanitizeFileName('عقد-بيع-فيلا-الشيخ-زايد.pdf')).toBe(
      'عقد-بيع-فيلا-الشيخ-زايد.pdf',
    );
    expect(sanitizeFileName('استمارة حجز وحدة B12.jpg')).toBe(
      'استمارة حجز وحدة B12.jpg',
    );
  });

  it('strips path separators (/ and \\)', () => {
    expect(sanitizeFileName('folder/subfolder/file.pdf')).toBe(
      'foldersubfolderfile.pdf',
    );
    expect(sanitizeFileName('c:\\documents\\scans\\file.jpg')).toBe(
      'c:documentsscansfile.jpg',
    );
  });

  it('strips directory traversal (../ and ..\\)', () => {
    expect(sanitizeFileName('../../../etc/passwd')).toBe('etcpasswd');
    expect(sanitizeFileName('..\\..\\windows\\system32\\cmd.exe')).toBe(
      'windowssystem32cmd.exe',
    );
    expect(sanitizeFileName('../../contract.pdf')).toBe('contract.pdf');
  });

  it('strips ASCII and Unicode control characters', () => {
    expect(sanitizeFileName('\x00contract\x1f-v1\x7f.pdf')).toBe(
      'contract-v1.pdf',
    );
    expect(sanitizeFileName('\x08\x0Bscan\x0C.png')).toBe('scan.png');
  });

  it('collapses consecutive whitespace and trims', () => {
    expect(sanitizeFileName('   signed    contract    scan   .pdf   ')).toBe(
      'signed contract scan .pdf',
    );
  });

  it('truncates names exceeding 120 characters', () => {
    const longName = 'a'.repeat(150) + '.pdf';
    const result = sanitizeFileName(longName);
    expect(result.length).toBe(120);
    expect(result).toBe('a'.repeat(120));
  });

  it('falls back to "contract" for empty, whitespace, or invalid inputs', () => {
    expect(sanitizeFileName('')).toBe('contract');
    expect(sanitizeFileName('   ')).toBe('contract');
    expect(sanitizeFileName(null)).toBe('contract');
    expect(sanitizeFileName(undefined)).toBe('contract');
    expect(sanitizeFileName('...')).toBe('contract');
    expect(sanitizeFileName('/ / /')).toBe('contract');
  });
});
