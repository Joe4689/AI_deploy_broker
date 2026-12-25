const CAIRO_WALL_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hourCycle: 'h23',
});

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;
const ACTIVE_WINDOW_START_HOUR = 8;
// 06:00 UTC is 08:00 or 09:00 Cairo, well away from Egypt's midnight DST switches
const OFFSET_PROBE_HOUR_UTC = 6;

/** Africa/Cairo UTC offset in ms at the given instant. */
function cairoOffsetMs(instantMs: number): number {
  const parts = CAIRO_WALL_FORMATTER.formatToParts(instantMs);
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)!.value);
  const wallMs = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return wallMs - Math.floor(instantMs / 1000) * 1000;
}

/**
 * Computes whole minutes in [from, to) whose Africa/Cairo wall-clock time falls in [08:00, 24:00).
 * Clock is paused 00:00–08:00 Cairo time every day (no weekend exception).
 */
export function activeMinutesBetween(from: Date, to: Date): number {
  const fromMs = from.getTime();
  const toMs = to.getTime();
  // Cairo midnight as wall-clock ms (UTC fields hold Cairo fields), starting on from's Cairo day
  let dayWallMs =
    Math.floor((fromMs + cairoOffsetMs(fromMs)) / MS_PER_DAY) * MS_PER_DAY;
  let dayOffsetMs = cairoOffsetMs(
    dayWallMs + OFFSET_PROBE_HOUR_UTC * MS_PER_HOUR,
  );
  let activeMs = 0;

  for (;;) {
    const windowStartMs =
      dayWallMs + ACTIVE_WINDOW_START_HOUR * MS_PER_HOUR - dayOffsetMs;
    if (windowStartMs >= toMs) {
      break;
    }
    const nextDayWallMs = dayWallMs + MS_PER_DAY;
    const nextOffsetMs = cairoOffsetMs(
      nextDayWallMs + OFFSET_PROBE_HOUR_UTC * MS_PER_HOUR,
    );
    // Egypt switches at midnight, so the day ends at the later 24:00: the smaller offset of the two days
    const windowEndMs = nextDayWallMs - Math.min(dayOffsetMs, nextOffsetMs);
    activeMs += Math.max(
      0,
      Math.min(toMs, windowEndMs) - Math.max(fromMs, windowStartMs),
    );
    dayWallMs = nextDayWallMs;
    dayOffsetMs = nextOffsetMs;
  }

  return Math.floor(activeMs / MS_PER_MINUTE);
}
