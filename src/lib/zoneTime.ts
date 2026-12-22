/*
 * Wall times and dates in an IANA zone, from instants (pure; Intl does the zone rules). Shared by the
 * reminder rules, the time zone prompts and the check-in, so the server can use them too.
 *
 * A LifeHQ day ends at 3:00 a.m. (DAY_END_HOUR): closing out at 12:30 a.m. counts for the day before.
 */

export const DAY_END_HOUR = 3;

export interface Wall {
  /** YYYY-MM-DD (the calendar date, not the 3 a.m. day). */
  date: string;
  hour: number;
  minute: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(zone: string) {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(zone, f);
  }
  return f;
}

function parts(ms: number, zone: string) {
  const p: Record<string, string> = {};
  for (const x of formatter(zone).formatToParts(new Date(ms))) p[x.type] = x.value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
}

/** The wall clock in `zone` at instant `ms`. */
export function wallIn(ms: number, zone: string): Wall {
  const { y, mo, d, h, mi } = parts(ms, zone);
  return { date: `${y}-${pad(mo)}-${pad(d)}`, hour: h, minute: mi };
}

/** The zone's UTC offset in minutes at instant `ms` (Toronto in winter: -300). */
export function offsetIn(ms: number, zone: string): number {
  const { y, mo, d, h, mi, s } = parts(ms, zone);
  return Math.round((Date.UTC(y, mo - 1, d, h, mi, s) - Math.floor(ms / 1000) * 1000) / 60_000);
}

/** Whether the zone is one this runtime knows. */
export function isZone(zone: string): boolean {
  try {
    formatter(zone);
    return true;
  } catch {
    return false;
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A YYYY-MM-DD date moved by `n` days. */
export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Days from `a` to `b` (both YYYY-MM-DD). */
export function daysFrom(a: string, b: string): number {
  const ms = (k: string) => {
    const [y, m, d] = k.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The LifeHQ day (YYYY-MM-DD) for a wall clock: before 3:00 a.m. it's still the day before. */
export function dayOfWall(w: Wall): string {
  return w.hour < DAY_END_HOUR ? addDays(w.date, -1) : w.date;
}

/** The LifeHQ day at instant `ms` in `zone`. */
export const dayIn = (ms: number, zone: string) => dayOfWall(wallIn(ms, zone));

/** The instant a wall time (`hour`:`minute`) on calendar date `date` happens in `zone`. */
export function instantAt(date: string, hour: number, zone: string, minute = 0): number {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  const first = guess - offsetIn(guess, zone) * 60_000;
  return guess - offsetIn(first, zone) * 60_000;
}

/** Minutes since the LifeHQ day began (3:00 a.m. = 0, 2:59 a.m. the next morning = 1439). */
export function minutesIntoDay(hour: number, minute: number): number {
  return (((hour - DAY_END_HOUR) * 60 + minute) % 1440 + 1440) % 1440;
}

/** "19:00" → [19, 0]; null if it isn't a valid HH:MM. */
export function parseTime(t: string): [number, number] | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return [+m[1], +m[2]];
}

/** "19:00" → "7:00 p.m." (Canadian style). */
export function formatTime(t: string): string {
  const [h, m] = parseTime(t) ?? [0, 0];
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "a.m." : "p.m."}`;
}

/**
 * Whether two zones show the same clock now and for the next `days` days (Toronto and New York:
 * yes; Toronto and Winnipeg, or zones whose daylight saving starts on different dates: no).
 */
export function sameClock(a: string, b: string, fromMs: number, days = 120): boolean {
  if (a === b) return true;
  for (let t = fromMs; t <= fromMs + days * 86_400_000; t += 6 * 3_600_000) {
    if (offsetIn(t, a) !== offsetIn(t, b)) return false;
  }
  return true;
}

/** "America/Argentina/Buenos_Aires" → "Buenos Aires". */
export function zoneCity(zone: string): string {
  return (zone.split("/").at(-1) ?? zone).replace(/_/g, " ");
}
