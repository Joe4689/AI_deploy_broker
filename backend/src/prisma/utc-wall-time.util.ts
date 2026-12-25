import { Prisma } from '@prisma/client';

/**
 * Raw-SQL time bound. Timestamp columns hold UTC wall time (timestamp without time zone), so a
 * bound must be converted explicitly; binding a JS Date lets the driver and the session time
 * zone decide, which shifts results by the server's UTC offset.
 */
export function utcWallTime(date: Date): Prisma.Sql {
  return Prisma.sql`(${date.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
}
