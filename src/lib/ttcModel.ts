/*
 * The TTC tab's pure logic (no imports): shared by the data build (scripts/build-transit.mjs), the
 * server and `npm test`. Rapid transit only (subway and LRT lines). The schedule is stored as how often
 * trains run, per station platform, service pattern and time of day, plus each day's first and last
 * train; live arrivals and alerts come from GTFS-realtime (gtfsRealtime.ts).
 */

// ---------- stored data ----------

/** [band start (minutes from the service day's midnight), low, typical, high] gap in minutes. */
export type Band = [start: number, lo: number, mid: number, hi: number];

export interface PlatformService {
  /** First and last departure, minutes from the service day's midnight (past 24:00 after midnight). */
  first: number;
  last: number;
  bands: Band[];
}

export interface TtcPlatform {
  /** Its key in `service` ("<stop>:<line>:<dir>"). */
  key: string;
  /** The feed's stop_id (changes between schedule files: never saved anywhere). */
  stop: string;
  line: string;
  dir: number;
  /** "Finch" */
  toward: string;
}

export interface TtcStation {
  /** A slug of the name ("sheppard-yonge"): stable across schedule files, so settings can keep it. */
  id: string;
  name: string;
  lat: number;
  lon: number;
  platforms: TtcPlatform[];
}

export interface TtcLine {
  /** "1" */
  id: string;
  /** "Line 1 Yonge-University" */
  name: string;
  color: string;
  text: string;
  /** Station ids in order (direction 0's way). */
  stations: string[];
}

export interface TtcData {
  v: 1;
  kind: "frequency";
  agency: "ttc";
  generated: string;
  dates: string[];
  /** Which service pattern runs on each date (index into each platform's `service`). */
  datePattern: number[];
  /** Each pattern's service_ids, for reference ("1", "6+506+…"). */
  patterns: string[];
  lines: TtcLine[];
  stations: TtcStation[];
  /** service[stop][pattern]: null when that platform has no trains in that pattern. */
  service: Record<string, (PlatformService | null)[]>;
}

// ---------- station names ----------

/**
 * A platform's station name: "Sheppard-Yonge Station - Eastbound Platform" → "Sheppard-Yonge",
 * "Union Station - Northbound Platform Towards Finch" → "Union", "York University - Southbound
 * Platform" → "York University", "Finch West Station LRT Platform" → "Finch West".
 */
export function ttcStationName(stopName: string): string {
  return stopName
    .replace(/\s*-?\s*(North|South|East|West)bound Platform\b.*$/i, "")
    .replace(/\s*-?\s*(LRT|Subway) Platform\b.*$/i, "")
    .replace(/\s+Station$/i, "")
    .trim();
}

/** "towards Vaughan Metropolitan Centre Station" → "Vaughan Metropolitan Centre" */
export function towardFromHeadsign(headsign: string): string {
  const m = headsign.match(/towards\s+(.+)$/i);
  return ttcStationName(m ? m[1] : headsign);
}

export const stationSlug = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

// ---------- how often ----------

/** Times of day a frequency is given for (from each band's start to the next). */
export const BANDS: readonly { start: number; label: string }[] = [
  { start: 0, label: "Early" },
  { start: 7 * 60, label: "Morning rush" },
  { start: 9 * 60, label: "Midday" },
  { start: 15 * 60, label: "Afternoon rush" },
  { start: 19 * 60, label: "Evening" },
  { start: 22 * 60, label: "Late" },
];

/** The band a time falls in (times past 24:00 count as late). */
export function bandIndex(minutes: number): number {
  let i = 0;
  for (let b = 0; b < BANDS.length; b++) if (minutes >= BANDS[b].start) i = b;
  return i;
}

/**
 * The middle 80% of gaps (one odd gap doesn't stretch the range): the 10th and 90th percentile and
 * the median, rounded to minutes.
 */
export function middleGaps(gaps: readonly number[]): { lo: number; mid: number; hi: number } | null {
  if (!gaps.length) return null;
  const s = [...gaps].sort((a, b) => a - b);
  const q = (p: number) => {
    const i = (s.length - 1) * p;
    const a = Math.floor(i);
    return s[a] + (s[Math.min(a + 1, s.length - 1)] - s[a]) * (i - a);
  };
  return { lo: Math.round(q(0.1)), mid: Math.round(q(0.5)), hi: Math.round(q(0.9)) };
}

/** One platform's day, from its departure times (minutes from the service day's midnight). */
export function platformService(departures: readonly number[]): PlatformService | null {
  if (!departures.length) return null;
  const d = [...departures].sort((a, b) => a - b);
  const gapsByBand = new Map<number, number[]>();
  for (let i = 1; i < d.length; i++) {
    const b = bandIndex(d[i - 1]);
    (gapsByBand.get(b) ?? gapsByBand.set(b, []).get(b)!).push(d[i] - d[i - 1]);
  }
  const bands: Band[] = [];
  for (const [b, gaps] of [...gapsByBand].sort((x, y) => x[0] - y[0])) {
    const g = middleGaps(gaps);
    if (g) bands.push([BANDS[b].start, Math.max(1, g.lo), Math.max(1, g.mid), Math.max(1, g.hi)]);
  }
  return { first: d[0], last: d.at(-1)!, bands };
}

/** "Every 4 min" (a range of a minute or less shows one number) or "Every 4–6 min". */
export function everyLabel(band: Band): string {
  const [, lo, mid, hi] = band;
  return hi - lo <= 1 ? `Every ${mid} min` : `Every ${lo}–${hi} min`;
}

// ---------- a station right now ----------

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** One platform's service on a date, or null if none (or the date isn't in this schedule). */
export function serviceOn(data: TtcData, stop: string, date: string): PlatformService | null {
  const i = data.dates.indexOf(date);
  if (i < 0) return null;
  return data.service[stop]?.[data.datePattern[i]] ?? null;
}

/** Late in the evening: the last train is worth showing. */
export const LAST_TRAIN_FROM = 21 * 60;

export type DirectionNow =
  | { state: "open"; band: Band; serviceDate: string; last: number; showLast: boolean }
  | { state: "closed"; next: { serviceDate: string; minutes: number } | null };

/**
 * A platform at a wall-clock time (Toronto date + minutes): running (how often, and the actual last
 * train of that service day), or closed with the next first train. After midnight the previous day's
 * service counts while it still runs. `lookup` gives a date's service (it may come from another
 * schedule file, matched by the platform's station and direction, never by stop_id).
 */
export function directionNow(lookup: (serviceDate: string) => PlatformService | null, date: string, minutes: number): DirectionNow {
  const yesterday = addDays(date, -1);
  const y = lookup(yesterday);
  if (y && minutes + 1440 <= y.last && minutes + 1440 >= y.first) return open(y, yesterday, minutes + 1440);
  const t = lookup(date);
  if (t && minutes >= t.first && minutes <= t.last) return open(t, date, minutes);
  if (t && minutes < t.first) return { state: "closed", next: { serviceDate: date, minutes: t.first } };
  for (let i = 1; i <= 7; i++) {
    const d = addDays(date, i);
    const s = lookup(d);
    if (s) return { state: "closed", next: { serviceDate: d, minutes: s.first } };
  }
  return { state: "closed", next: null };
}

function open(s: PlatformService, serviceDate: string, m: number): DirectionNow {
  let band = s.bands[0];
  for (const b of s.bands) if (m >= b[0]) band = b;
  return { state: "open", band, serviceDate, last: s.last, showLast: m >= LAST_TRAIN_FROM };
}

// ---------- live arrivals ----------

export interface LiveArrival {
  route: string;
  stop: string;
  /** Epoch seconds. */
  time: number;
}

/** Live predictions only for these lines (Lines 5 and 6 were stale or missing in the feed). */
export const LIVE_LINES = ["1", "2", "4"] as const;
export const LIVE_MAX_AGE_S = 120;
export const LIVE_HORIZON_S = 60 * 60;
export const LIVE_MIN_TRAINS = 2;

/**
 * The next trains at a platform from the live feed, or null when the feed can't be trusted (older
 * than 2 minutes) or has fewer than 2 trains there: use the scheduled frequency then. Drops passed
 * times and any over an hour away.
 */
export function liveAt(feed: { timestamp: number; arrivals: readonly LiveArrival[] } | null, route: string, stop: string, nowS: number, count = 3): number[] | null {
  if (!feed || !(LIVE_LINES as readonly string[]).includes(route)) return null;
  if (nowS - feed.timestamp > LIVE_MAX_AGE_S) return null;
  const times = feed.arrivals
    .filter((a) => a.route === route && a.stop === stop && a.time >= nowS && a.time - nowS <= LIVE_HORIZON_S)
    .map((a) => a.time)
    .sort((a, b) => a - b);
  const next = [...new Set(times)].slice(0, count);
  // The feed covers some platforms thinly (polled Dec 2026: Line 4 often had one train or none): with
  // fewer than 2 trains it's not enough to go on, so the schedule is shown instead.
  return next.length >= LIVE_MIN_TRAINS ? next : null;
}

// ---------- alerts ----------

export interface RawAlert {
  id: string;
  periods: { start?: number; end?: number }[];
  routes: string[];
  stops: { route?: string; stop: string }[];
  effect: string;
  header: string;
  description: string;
  url?: string;
}

export interface LineAlert {
  id: string;
  line: string;
  /** "No service: St George to Broadview" */
  summary: string;
  header: string;
  description: string;
  url?: string;
  /** Epoch seconds; absent when open-ended. */
  start?: number;
  end?: number;
  /** Stations affected, in line order (for the map). */
  stations: string[];
  /** Closed between stations (drawn on the map). */
  closure: boolean;
}

const EFFECT: Record<string, string> = {
  NO_SERVICE: "No service",
  REDUCED_SERVICE: "Reduced service",
  SIGNIFICANT_DELAYS: "Delays",
  DETOUR: "Detour",
  MODIFIED_SERVICE: "Service change",
  STOP_MOVED: "Stop moved",
  ADDITIONAL_SERVICE: "More service",
};

/** When an alert applies: now, later, or over. */
export function alertTiming(a: { periods: { start?: number; end?: number }[] }, nowS: number): "current" | "planned" | "past" {
  if (!a.periods.length) return "current";
  if (a.periods.some((p) => (p.start ?? 0) <= nowS && (p.end ?? Infinity) > nowS)) return "current";
  if (a.periods.some((p) => (p.start ?? 0) > nowS)) return "planned";
  return "past";
}

/**
 * The card's status rows: lines with a current alert keep their own row (listed first, in line
 * order); the others share one "No alerts" row. Planned alerts don't count until they start.
 */
export function splitLineStatus<L extends { id: string }>(
  lines: readonly L[],
  alerts: readonly { line: string; timing: string }[],
): { affected: L[]; clear: L[] } {
  const hit = new Set(alerts.filter((a) => a.timing === "current").map((a) => a.line));
  return { affected: lines.filter((l) => hit.has(l.id)), clear: lines.filter((l) => !hit.has(l.id)) };
}

/**
 * Per line, a short summary: the effect, then the stations it covers in line order ("No service:
 * St George to Broadview", "Reduced service at Bloor-Yonge") or, without stations, the alert's own
 * headline without its "Line 1 Yonge-University:" prefix.
 */
export function lineAlerts(raw: readonly RawAlert[], data: Pick<TtcData, "lines" | "stations">): LineAlert[] {
  const stationOf = new Map<string, TtcStation>();
  for (const s of data.stations) for (const p of s.platforms) stationOf.set(p.stop, s);
  const out: LineAlert[] = [];
  for (const a of raw) {
    const lines = [...new Set([...a.routes, ...a.stops.map((s) => s.route).filter((r): r is string => !!r)])].filter((r) => data.lines.some((l) => l.id === r));
    for (const line of lines) {
      const order = data.lines.find((l) => l.id === line)!.stations;
      const ids = [...new Set(a.stops.filter((s) => !s.route || s.route === line).map((s) => stationOf.get(s.stop)?.id).filter((x): x is string => !!x))];
      const stations = ids.filter((id) => order.includes(id)).sort((x, y) => order.indexOf(x) - order.indexOf(y));
      const name = (id: string) => data.stations.find((s) => s.id === id)!.name;
      const effect = EFFECT[a.effect] ?? "Alert";
      const where = stations.length > 1 ? `: ${name(stations[0])} to ${name(stations.at(-1)!)}` : stations.length === 1 ? ` at ${name(stations[0])}` : null;
      const headline = (a.header || a.description).replace(/^Line\s*\d+[^:]*:\s*/i, "").trim();
      out.push({
        id: `${a.id}:${line}`,
        line,
        summary: where ? `${effect}${where}` : headline.length > 90 ? `${headline.slice(0, 88).trimEnd()}…` : headline || effect,
        header: a.header,
        description: a.description,
        ...(a.url && { url: a.url }),
        ...(a.periods[0]?.start !== undefined && { start: Math.min(...a.periods.map((p) => p.start ?? Infinity)) }),
        ...(a.periods.length && a.periods.every((p) => p.end !== undefined) && { end: Math.max(...a.periods.map((p) => p.end!)) }),
        stations,
        closure: a.effect === "NO_SERVICE" && stations.length > 1,
      });
    }
  }
  return out;
}

// ---------- display ----------

const luminance = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};

/** Black or white, whichever reads better on a line's colour (the feed's text colour fails on some). */
export function badgeText(color: string): "#000000" | "#ffffff" {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return "#ffffff";
  const l = luminance(color);
  return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? "#000000" : "#ffffff";
}

/** Minutes from a service day's midnight (past 24:00 after midnight) → "1:34 a.m." */
export function clockMinutes(m: number): string {
  const h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "a.m." : "p.m."}`;
}
