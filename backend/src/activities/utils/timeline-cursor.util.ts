import { BadRequestException } from '@nestjs/common';

export interface TimelineCursorData {
  occurredAt: Date;
  createdAt: Date;
  id: string;
}

export function encodeTimelineCursor(activity: {
  occurredAt?: Date;
  createdAt?: Date;
  id: string;
}): string {
  const date = activity.occurredAt ?? activity.createdAt;
  if (!date) {
    throw new Error('Either occurredAt or createdAt must be provided');
  }
  const payload = JSON.stringify({
    occurredAt: date.toISOString(),
    id: activity.id,
  });
  return Buffer.from(payload, 'utf8').toString('base64url');
}

export function decodeTimelineCursor(cursor: string): TimelineCursorData {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid cursor payload');
    }
    const dateStr = parsed.occurredAt ?? parsed.createdAt;
    const { id } = parsed;
    if (
      typeof dateStr !== 'string' ||
      typeof id !== 'string' ||
      !id.trim()
    ) {
      throw new Error('Missing or invalid cursor fields');
    }
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) {
      throw new Error('Invalid cursor date');
    }
    return { occurredAt: date, createdAt: date, id };
  } catch {
    throw new BadRequestException('Invalid pagination cursor');
  }
}
