export const MAGIC_NUMBERS: Record<string, Buffer> = {
  'application/pdf': Buffer.from('%PDF-'),
  'image/jpeg': Buffer.from([0xff, 0xd8, 0xff]),
  'image/png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
};

export const ALLOWED_CONTENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const;

export type AllowedContentType = (typeof ALLOWED_CONTENT_TYPES)[number];

export function getExtensionFromContentType(contentType: string): string {
  switch (contentType) {
    case 'application/pdf':
      return 'pdf';
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    default:
      return 'bin';
  }
}

/**
 * Validates that the initial bytes match the expected file signature (magic number)
 * for the declared content type.
 */
export function verifyMagicBytes(buffer: Buffer, contentType: string): boolean {
  const expectedMagic = MAGIC_NUMBERS[contentType];
  if (!buffer || !expectedMagic || buffer.length < expectedMagic.length) {
    return false;
  }

  return buffer.subarray(0, expectedMagic.length).equals(expectedMagic);
}
