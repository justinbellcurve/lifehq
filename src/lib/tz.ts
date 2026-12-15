/* UTC offsets for local wall times in an IANA zone (no library: Intl does the zone rules). */

const formatters = new Map<string, Intl.DateTimeFormat>();
function zoneMinutes(utcMs: number, tz: string): number {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - utcMs) / 60_000);
}

/** The UTC offset ("-05:00") of a wall time ("2026-02-10T22:15") in a zone; undefined if the zone is unknown. */
export function offsetAt(wall: string, tz: string | undefined): string | undefined {
  if (!tz || wall.length < 16) return undefined;
  const [y, m, d] = wall.slice(0, 10).split("-").map(Number);
  const [h, min] = wall.slice(11, 16).split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, min);
  try {
    const off = zoneMinutes(guess - zoneMinutes(guess, tz) * 60_000, tz);
    const a = Math.abs(off);
    return `${off < 0 ? "-" : "+"}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
  } catch {
    return undefined; // zone not supported by this browser
  }
}
