/* eslint-disable no-control-regex */
/**
 * Sanitizes an uploaded document's original fileName for safe storage/display:
 * - Strips control characters (\x00-\x1F, \x7F-\x9F)
 * - Strips path separators (/ and \) and leading traversal dots
 * - Preserves Unicode letters (e.g. Arabic names)
 * - Collapses consecutive whitespace
 * - Truncates to max 120 characters
 * - Falls back to 'contract' if empty or invalid
 */
export function sanitizeFileName(rawName?: string | null): string {
  if (!rawName || typeof rawName !== 'string') {
    return 'contract';
  }

  // Strip control characters
  let sanitized = rawName.replace(/[\x00-\x1F\x7F-\x9F]/g, '');

  // Strip path separators
  sanitized = sanitized.replace(/[/\\]+/g, '');

  // Strip leading dots to prevent directory traversal artifacts or hidden files
  sanitized = sanitized.replace(/^\.+/, '');

  // Collapse consecutive whitespace into single spaces
  sanitized = sanitized.replace(/\s+/g, ' ').trim();

  // Enforce max length of 120
  if (sanitized.length > 120) {
    sanitized = sanitized.slice(0, 120).trim();
  }

  // Fallback to 'contract' if empty or contains only dots/spaces
  if (!sanitized || sanitized.replace(/\./g, '').trim() === '') {
    return 'contract';
  }

  return sanitized;
}
