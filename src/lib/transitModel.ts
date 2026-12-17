/*
 * Transit: the shapes and the pure logic (dates, through trains, express trains, timetables, trips
 * between two stations). No imports, so the data build script (scripts/build-transit.mjs), the
 * server and `node --test` all use this same file. Times are scheduled, never live.
 *
 * GTFS times count minutes from the service day's midnight in the agency's zone and can pass 24:00
 * ("25:10:00" is 1:10 the next morning; VIA's Canadian reaches Vancouver at "106:00"). Service dates
 * "YYYY-MM-DD" are in the agency's zone (`TransitData.zone`, America/Toronto unless the feed says
 * otherwise), whatever zone the device is in. Times are shown in each station's own zone.
 */

/** The agency zone when a schedule doesn't name one (GO, UP and the TTC). */
export const TRANSIT_ZONE = "America/Toronto";

// ---------- the published data (one file per agency, see scripts/build-transit.mjs) ----------

export interface TransitLine {
  /** The agency's short name for it ("LW"). Stable across feeds, unlike GTFS route IDs. */
  id: string;
  name: string;
  /** "#rrggbb" */
  color: string;
  text: string;
}

export interface TransitStation {
  /** The agency's stop ID. Agencies that share a station use the same ID (see `shared`). */
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** IANA zone for showing its times (GTFS stop_timezone), when it differs from the agency's. */
  tz?: string;
  /** Its ID on the agency's ticketing site (GTFS ticketing_stop_id), when the feed has one. */
  tk?: string;
}

/** Per-stop flags of a trip (`TransitTrip.f`): boarding, getting off, and stops made only on request. */
export const NO_PICKUP = 1;
export const NO_DROP_OFF = 2;
export const ON_REQUEST = 4;

export interface TransitTrip {
  /** Key, unique in this file (the train number, with a suffix if it repeats). */
  k: string;
  /** Line ID. */
  l: string;
  /** GTFS direction_id. */
  d: number;
  /** Where it ends, cleaned up ("Aldershot"). */
  h: string;
  /** Index into `patterns`: the stations it calls at, in order. */
  p: number;
  /** Departure time at each station, in minutes from the service day's midnight. */
  t: number[];
  /** Arrival times, only when any differs from the departure. */
  a?: number[];
  /** Index into `dates` for each date it runs. */
  s: number[];
  /** Stations it passes without stopping (express), if any. */
  x?: string[];
  /** Flags per stop (NO_PICKUP, NO_DROP_OFF, ON_REQUEST), only when any is set. */
  f?: number[];
  /** Its ID on the agency's ticketing site (GTFS ticketing_trip_id, "VIA66"), when the feed has one. */
  b?: string;
}

export interface TransitData {
  v: 1;
  agency: string;
  generated: string;
  /** The agency's zone, which its times count in (default TRANSIT_ZONE). */
  zone?: string;
  /** Each zone's UTC offsets over the file's dates, when its stations span zones (see ZoneOffsets). */
  offsets?: ZoneOffsets;
  /** The tz database the offsets came from ("2026e"). */
  tzdata?: string;
  /** The ticketing deep link (GTFS ticketing_deep_links web_url): see bookingUrl. */
  book?: string;
  /** Every service date in the feed, sorted. */
  dates: string[];
  /**
   * The station where lines meet and through trains change line (Union), or null for a network
   * without one (a subway or bus network): directions then come from the feed's direction_id.
   */
  hub: string | null;
  lines: TransitLine[];
  stations: TransitStation[];
  patterns: string[][];
  trips: TransitTrip[];
  /**
   * Through trains: [from trip, to trip, date indexes]. The first trip ends at the hub and the
   * train carries on as the second, on another line, on those dates.
   */
  links: [number, number, number[]][];
}

// ---------- dates and times ----------

export const gtfsMinutes = (time: string): number => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const formatters = new Map<string, Intl.DateTimeFormat>();
function intlParts(ms: number, zone: string) {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    formatters.set(zone, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: +p.hour * 60 + +p.minute };
}

/** The zone's UTC offset (minutes east) at an instant, from this machine's own tz database. */
function intlOffset(ms: number, zone: string): number {
  const at = Math.floor(ms / 60_000) * 60_000;
  const p = intlParts(at, zone);
  const [y, m, d] = p.date.split("-").map(Number);
  return (Date.UTC(y, m - 1, d, Math.floor(p.minutes / 60), p.minutes % 60) - at) / 60_000;
}

/*
 * Zone offsets shipped with the data. Times are only as right as the tz database that turns them into
 * wall clocks, and devices and servers don't all have the same one: in tzdata 2026e Manitoba, Alberta
 * and BC keep one offset all year, and a device that hasn't caught up would show Vancouver's trains an
 * hour off in winter. So a data file whose stations span zones carries each zone's offsets, worked
 * out when it was built, and those win wherever they cover; the local database is only the fallback.
 */
export interface ZoneOffsets {
  /** Covered up to here (ms). */
  until: number;
  /** Per zone: [from instant (ms), minutes east of UTC], in order; the first entry starts the coverage. */
  zones: Record<string, [number, number][]>;
}

const shipped = new Map<string, { list: [number, number][]; until: number }[]>();

/** Uses a data file's zone offsets from now on, in this process or tab. Adding the same table again does nothing. */
export function addZoneOffsets(o: ZoneOffsets | undefined | null) {
  if (!o) return;
  for (const [zone, list] of Object.entries(o.zones)) {
    if (!list.length) continue;
    const tables = shipped.get(zone) ?? [];
    if (tables.some((t) => t.until === o.until && t.list[0][0] === list[0][0])) continue;
    shipped.set(zone, [{ list, until: o.until }, ...tables]); // the newest first
  }
}

/** Forgets every shipped table (tests). */
export const clearZoneOffsets = () => shipped.clear();

function shippedOffset(ms: number, zone: string): number | undefined {
  for (const t of shipped.get(zone) ?? []) {
    if (ms < t.list[0][0] || ms >= t.until) continue;
    let off = t.list[0][1];
    for (const [from, o] of t.list) {
      if (from > ms) break;
      off = o;
    }
    return off;
  }
  return undefined;
}

/** The zone's UTC offset (minutes east) at an instant: the data's own where it covers, else this machine's. */
export const zoneOffset = (ms: number, zone: string): number => shippedOffset(ms, zone) ?? intlOffset(ms, zone);

/**
 * The offsets of each zone from `from` to `until`, from this machine's tz database (the build's): one
 * entry to start, then one per change, to the minute.
 */
export function zoneOffsetsFor(zones: Iterable<string>, from: number, until: number): ZoneOffsets {
  const out: ZoneOffsets = { until, zones: {} };
  const HOUR = 3_600_000;
  for (const zone of new Set(zones)) {
    const list: [number, number][] = [[from, intlOffset(from, zone)]];
    for (let t = from + HOUR; t < until; t += HOUR) {
      const off = intlOffset(t, zone);
      if (off === list.at(-1)![1]) continue;
      // Changed within the last hour: find the minute.
      let lo = t - HOUR;
      let hi = t;
      while (hi - lo > 60_000) {
        const mid = lo + Math.floor((hi - lo) / 120_000) * 60_000;
        if (intlOffset(mid, zone) === off) hi = mid;
        else lo = mid;
      }
      list.push([hi, off]);
    }
    out.zones[zone] = list;
  }
  return out;
}

function parts(ms: number, zone: string) {
  const off = shippedOffset(ms, zone);
  if (off === undefined) return intlParts(ms, zone);
  const d = new Date(Math.floor(ms / 60_000) * 60_000 + off * 60_000);
  return { date: d.toISOString().slice(0, 10), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

/** The wall date and minutes after midnight at an instant, in the zone. */
export const wallAt = (ms: number, zone = TRANSIT_ZONE) => parts(ms, zone);

/**
 * The instant of a scheduled time: `minutes` after the start of service date `date` (minutes may
 * pass 1440). Resolved as a wall time in the zone, so a 7:00 train is 7:00 in Toronto on DST days too.
 */
export function instantOf(date: string, minutes: number, zone = TRANSIT_ZONE): number {
  const day = addDays(date, Math.floor(minutes / 1440));
  const m = ((minutes % 1440) + 1440) % 1440;
  const [y, mo, d] = day.split("-").map(Number);
  const guess = Date.UTC(y, mo - 1, d, Math.floor(m / 60), m % 60);
  // The zone's offset near that moment, then corrected once (handles DST changes).
  const offset = (ms: number) => {
    const p = parts(ms, zone);
    const [py, pm, pd] = p.date.split("-").map(Number);
    return (Date.UTC(py, pm - 1, pd, Math.floor(p.minutes / 60), p.minutes % 60) - ms) / 60_000;
  };
  const first = guess - offset(guess) * 60_000;
  return guess - offset(first) * 60_000;
}

/** How a feed's dates cover `today`: `covers` false = out of date (or not started). */
export function coverage(dates: readonly string[], today: string) {
  const last = dates.at(-1) ?? null;
  const covers = dates.includes(today);
  return { covers, first: dates[0] ?? null, last, daysLeft: last ? daysBetween(today, last) + 1 : 0 };
}

// ---------- data checks (the daily build) ----------

export interface FeedSummary {
  agency: string;
  dates: string[];
  lines: string[];
  trips: number;
  stations: { id: string; lat: number; lon: number }[];
}

/**
 * Whether a freshly built feed is safe to publish. Errors keep the last good copy; warnings are only
 * reported. Each agency is checked on its own, so one bad feed never blocks another. A feed that
 * starts later is fine (agencies publish the next schedule early): it's kept beside the current one
 * (see pruneSchedules). One that has already ended is not.
 */
export function checkFeed(feed: FeedSummary, today: string, previousLines: readonly string[] = []): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!feed.trips) errors.push("no trips");
  if (!feed.stations.length) errors.push("no stations");
  const bad = feed.stations.filter((s) => !Number.isFinite(s.lat) || !Number.isFinite(s.lon) || (s.lat === 0 && s.lon === 0));
  if (bad.length) errors.push(`stations without coordinates: ${bad.map((s) => s.id).join(", ")}`);
  const c = coverage(feed.dates, today);
  if (!c.last || c.last < today) errors.push(`has already ended (dates ${c.first ?? "none"} to ${c.last ?? "none"})`);
  else if (!c.covers && c.first && c.first > today) warnings.push(`starts ${c.first} (kept beside the current schedule)`);
  else if (!c.covers) warnings.push(`doesn't run today (${today}); dates ${c.first} to ${c.last}`);
  else if (c.daysLeft < 7) warnings.push(`only ${c.daysLeft} day${c.daysLeft === 1 ? "" : "s"} left (ends ${c.last})`);
  const missing = previousLines.filter((l) => !feed.lines.includes(l));
  if (missing.length) warnings.push(`lines missing since the last copy: ${missing.join(", ")}`);
  return { errors, warnings };
}

// ---------- schedules side by side ----------

/**
 * One published schedule file of an agency. Agencies publish the next schedule before the current one
 * ends, so several are kept side by side and picked by date. Stop IDs can change between files, so
 * a query never mixes two files.
 */
export interface ScheduleEntry {
  file: string;
  /** When it was built: for a date in several files, the newest wins. */
  generated: string;
  dates: string[];
}

/** The schedule for a service date: the newest file that has it. */
export function pickSchedule<T extends ScheduleEntry>(entries: readonly T[], date: string): T | null {
  let best: T | null = null;
  for (const e of entries) if (e.dates.includes(date) && (!best || e.generated > best.generated)) best = e;
  return best;
}

/**
 * Drop a file only once it has nothing left to give: every date from today on is past or comes from a
 * newer file. (A daily feed replaces yesterday's copy; next month's file sits beside this month's
 * until this month ends.)
 */
export function pruneSchedules<T extends ScheduleEntry>(entries: readonly T[], today: string): T[] {
  return entries.filter((e) => e.dates.some((d) => d >= today && pickSchedule(entries, d) === e));
}

/** All dates across the files, and the first date of a schedule that starts after today (if today has none). */
export function scheduleCoverage(entries: readonly ScheduleEntry[], today: string) {
  const dates = [...new Set(entries.flatMap((e) => e.dates))].sort();
  const c = coverage(dates, today);
  return { ...c, starts: c.covers ? null : (dates.find((d) => d > today) ?? null) };
}

// ---------- through trains ----------

export interface RawTrip {
  id: string;
  service: string;
  block: string;
  line: string;
  firstStop: string;
  firstDep: number;
  lastStop: string;
  lastArr: number;
}

/**
 * Through trains: in the feeds no trip runs past the hub; a train that does is two trips with the
 * same service and block, the second leaving the hub within `maxGap` minutes of the first arriving.
 * Linked only when the line changes (a train turning back on its own line is not a through train).
 * Each trip links to at most one next trip and from at most one previous one.
 */
export function linkThroughTrips(trips: readonly RawTrip[], hub: string, maxGap = 15): [string, string][] {
  const byBlock = new Map<string, RawTrip[]>();
  for (const t of trips) {
    if (!t.block) continue;
    const k = `${t.service}\u0000${t.block}`;
    byBlock.set(k, [...(byBlock.get(k) ?? []), t]);
  }
  const out: [string, string][] = [];
  for (const group of byBlock.values()) {
    const arriving = group.filter((t) => t.lastStop === hub).sort((a, b) => a.lastArr - b.lastArr);
    const leaving = group.filter((t) => t.firstStop === hub);
    const used = new Set<string>();
    for (const a of arriving) {
      const next = leaving
        .filter((d) => !used.has(d.id) && d.id !== a.id && d.firstDep - a.lastArr >= 0 && d.firstDep - a.lastArr <= maxGap)
        .sort((x, y) => x.firstDep - y.firstDep)[0];
      if (!next || next.line === a.line) continue;
      used.add(next.id);
      out.push([a.id, next.id]);
    }
  }
  return out;
}

// ---------- express trains ----------

/**
 * For each stop pattern, the stations it passes without stopping: a station another pattern stops
 * at between the same two consecutive stops. Only patterns that also run from one stop to the next
 * count, so a train taking another branch (Hamilton Centre vs West Harbour) doesn't "skip" it.
 */
export function skippedStops(patterns: readonly (readonly string[])[]): string[][] {
  // For every pair (a, b) that some pattern visits in that order: the stops some pattern makes between them.
  const between = new Map<string, Set<string>>();
  for (const p of patterns) {
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 2; j < p.length; j++) {
        const k = `${p[i]}>${p[j]}`;
        const set = between.get(k) ?? new Set<string>();
        for (let m = i + 1; m < j; m++) set.add(p[m]);
        between.set(k, set);
      }
    }
  }
  return patterns.map((p) => {
    const skipped: string[] = [];
    for (let i = 0; i + 1 < p.length; i++) {
      for (const s of between.get(`${p[i]}>${p[i + 1]}`) ?? []) if (!p.includes(s) && !skipped.includes(s)) skipped.push(s);
    }
    return skipped;
  });
}

// ---------- names ----------

/**
 * Station and destination names without the agency's brand (its trademarks can't be used with the
 * data): "Hamilton GO Centre" → "Hamilton Centre", "Weston GO/UP" → "Weston",
 * "UP Express Union Station" → "Union Station", "LW - Union Station GO" → "Union Station".
 */
export function cleanName(name: string): string {
  return name
    .replace(/^[A-Z0-9]{1,3} - /, "")
    .replace(/^UP Express /i, "")
    .replace(/\s+GO\/UP\b/g, "")
    .replace(/\s+GO\b/g, "")
    .replace(/\s+UP\b/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// ---------- queries ----------

export type Direction = "in" | "out";

export interface Departure {
  /** "go:15730@2026-12-16" (agency, trip key, service date) */
  id: string;
  agency: string;
  trip: string;
  service: string;
  line: string;
  dest: string;
  /** Epoch ms. */
  dep: number;
  /** Toward the hub, or away from it (with no hub: direction_id 1 is "in", 0 is "out"). */
  dir: Direction;
  /** GTFS direction_id, for grouping a line's departures when there's no hub. */
  dirId: number;
  express: boolean;
  /** The train carries on past the hub as another line. */
  continues?: { line: string; dest: string };
}

export interface TripStop {
  station: string;
  /** Epoch ms; arrival is absent at the first stop, departure at the last. */
  arr?: number;
  dep?: number;
  /** Stops only on request (tell the crew, or wave it down). */
  request?: boolean;
  /** Boarding only, or getting off only. */
  noPickup?: boolean;
  noDropOff?: boolean;
}

export interface TripDetail {
  agency: string;
  trip: string;
  service: string;
  line: string;
  dest: string;
  express: boolean;
  stops: TripStop[];
  /** Where it becomes another line, when it's a through train. */
  continuesAt?: { station: string; line: string; dest: string; trip: string };
}

export interface Ride {
  id: string;
  agency: string;
  trip: string;
  service: string;
  line: string;
  dest: string;
  dep: number;
  arr: number;
  minutes: number;
  express: boolean;
  /** Through trains: it becomes this line on the way. */
  via?: string;
  /** A ticket search for this train on the agency's site, when the feed has every ID it needs. */
  book?: string;
}

/**
 * The agency's ticket search for one train between two stops (GTFS ticketing deep links): each
 * parameter a URL-encoded JSON array with one value, the times in UTC. `date` is the local date at the
 * boarding station, not the day the train started: VIA's site searches by it (train 1 boarding in
 * Winnipeg on Monday is found with Monday's date, not Sunday's), whatever Google's spec says.
 */
export function bookingUrl(web: string, p: { trip: string; from: string; to: string; dep: number; arr: number; date: string }): string {
  const utc = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "+00:00");
  const q = [
    ["service_date", p.date.replaceAll("-", "")],
    ["ticketing_trip_id", p.trip],
    ["from_ticketing_stop_time_id", p.from],
    ["to_ticketing_stop_time_id", p.to],
    ["boarding_time", utc(p.dep)],
    ["arrival_time", utc(p.arr)],
  ].map(([k, v]) => `${k}=${encodeURIComponent(JSON.stringify([v]))}`);
  return `${web}${web.includes("?") ? "&" : "?"}${q.join("&")}`;
}

/** Lookups built once per loaded file. */
export interface TransitIndex {
  data: TransitData;
  dateIndex: Map<string, number>;
  /** Trips calling at each station: [trip index, position in its pattern]. */
  atStation: Map<string, [number, number][]>;
  byKey: Map<string, number>;
  /** next[trip] = [next trip, date indexes]; prev the other way. */
  next: Map<number, [number, Set<number>][]>;
  prev: Map<number, [number, Set<number>][]>;
  /** Per line and direction_id: toward the hub or away, when a trip doesn't pass it. */
  lineDir: Map<string, Direction>;
  /** The agency's zone, and each station's own (for showing and for "which day"). */
  zone: string;
  stationZone: Map<string, string>;
  /** Service days to look back so no trip still running is missed: the longest trip's days, plus one. */
  lookBack: number;
  /** Each station's ticketing ID, where the feed has them. */
  ticket: Map<string, string>;
}

export function indexData(data: TransitData): TransitIndex {
  const dateIndex = new Map(data.dates.map((d, i) => [d, i]));
  const atStation = new Map<string, [number, number][]>();
  const byKey = new Map<string, number>();
  data.trips.forEach((t, i) => {
    byKey.set(t.k, i);
    data.patterns[t.p].forEach((s, pos) => atStation.set(s, [...(atStation.get(s) ?? []), [i, pos]]));
  });
  const next = new Map<number, [number, Set<number>][]>();
  const prev = new Map<number, [number, Set<number>][]>();
  for (const [a, b, ds] of data.links) {
    next.set(a, [...(next.get(a) ?? []), [b, new Set(ds)]]);
    prev.set(b, [...(prev.get(b) ?? []), [a, new Set(ds)]]);
  }
  // Majority vote per line + direction_id from the trips that do pass the hub.
  const votes = new Map<string, number>();
  for (const t of data.trips) {
    const p = data.patterns[t.p];
    const h = data.hub === null ? -1 : p.indexOf(data.hub);
    if (h < 0) continue;
    const k = `${t.l}:${t.d}`;
    votes.set(k, (votes.get(k) ?? 0) + (h === p.length - 1 ? 1 : h === 0 ? -1 : 0));
  }
  const lineDir = new Map([...votes].map(([k, v]) => [k, (v >= 0 ? "in" : "out") as Direction]));
  const zone = data.zone ?? TRANSIT_ZONE;
  const stationZone = new Map(data.stations.map((s) => [s.id, s.tz ?? zone]));
  const ticket = new Map(data.stations.filter((s) => s.tk).map((s) => [s.id, s.tk!]));
  addZoneOffsets(data.offsets);
  return { data, dateIndex, atStation, byKey, next, prev, lineDir, zone, stationZone, lookBack: lookBackDays(data), ticket };
}

/**
 * How many service days before a date can still have trains on it: the longest trip's days (the
 * Canadian runs four), plus one for a station east of the agency's zone (its clock is later).
 * 1 for a feed whose trips all end the day they start, as before.
 */
export function lookBackDays(data: Pick<TransitData, "trips">): number {
  let max = 0;
  for (const t of data.trips) max = Math.max(max, t.t.at(-1) ?? 0, t.a?.at(-1) ?? 0);
  return Math.floor(max / 1440) + 1;
}

const runsOn = (t: TransitTrip, di: number | undefined) => di !== undefined && t.s.includes(di);
const flag = (t: TransitTrip, pos: number, f: number) => !!t.f && (t.f[pos] & f) === f;
const arrival = (t: TransitTrip, pos: number) => (t.a ? t.a[pos] : t.t[pos]);
const linkOn = (links: [number, Set<number>][] | undefined, di: number) => links?.find(([, ds]) => ds.has(di))?.[0];

function directionAt(ix: TransitIndex, trip: number, pos: number, di: number): Direction {
  const t = ix.data.trips[trip];
  const p = ix.data.patterns[t.p];
  if (ix.data.hub === null) return t.d === 1 ? "in" : "out";
  const h = p.indexOf(ix.data.hub);
  if (h >= 0 && h !== pos) return h > pos ? "in" : "out";
  if (h === pos) return "out"; // leaving the hub
  if (linkOn(ix.next.get(trip), di) !== undefined) return "in";
  if (linkOn(ix.prev.get(trip), di) !== undefined) return "out";
  return ix.lineDir.get(`${t.l}:${t.d}`) ?? "in";
}

/** Departures from a station on one service date (not from a trip's last stop), sorted. */
export function departuresFor(ix: TransitIndex, station: string, service: string, zone = ix.zone): Departure[] {
  const di = ix.dateIndex.get(service);
  if (di === undefined) return [];
  const out: Departure[] = [];
  for (const [ti, pos] of ix.atStation.get(station) ?? []) {
    const t = ix.data.trips[ti];
    const p = ix.data.patterns[t.p];
    if (pos === p.length - 1 || !runsOn(t, di) || flag(t, pos, NO_PICKUP)) continue;
    const n = linkOn(ix.next.get(ti), di);
    const nt = n !== undefined ? ix.data.trips[n] : undefined;
    out.push({
      id: `${ix.data.agency}:${t.k}@${service}`,
      agency: ix.data.agency,
      trip: t.k,
      service,
      line: t.l,
      dest: t.h,
      dep: instantOf(service, t.t[pos], zone),
      dir: directionAt(ix, ti, pos, di),
      dirId: t.d,
      express: !!t.x?.length,
      ...(nt && { continues: { line: nt.l, dest: nt.h } }),
    });
  }
  return out.sort((a, b) => a.dep - b.dep);
}

/** Every stop of a trip on a service date, with where it continues as another line. */
export function tripDetail(ix: TransitIndex, key: string, service: string, zone = ix.zone): TripDetail | null {
  const ti = ix.byKey.get(key);
  const di = ix.dateIndex.get(service);
  if (ti === undefined || di === undefined) return null;
  const t = ix.data.trips[ti];
  const p = ix.data.patterns[t.p];
  const n = linkOn(ix.next.get(ti), di);
  const nt = n !== undefined ? ix.data.trips[n] : undefined;
  return {
    agency: ix.data.agency,
    trip: t.k,
    service,
    line: t.l,
    dest: t.h,
    express: !!t.x?.length,
    stops: p.map((station, i) => ({
      station,
      ...(i > 0 && { arr: instantOf(service, arrival(t, i), zone) }),
      ...(i < p.length - 1 && { dep: instantOf(service, t.t[i], zone) }),
      ...(flag(t, i, ON_REQUEST) && { request: true }),
      ...(i > 0 && i < p.length - 1 && flag(t, i, NO_PICKUP) && { noPickup: true }),
      ...(i > 0 && i < p.length - 1 && flag(t, i, NO_DROP_OFF) && { noDropOff: true }),
    })),
    ...(nt && { continuesAt: { station: p.at(-1)!, line: nt.l, dest: nt.h, trip: nt.k } }),
  };
}

/**
 * Trains from one station to another on a service date: only trains that stop at both (express
 * trains that pass either don't count), including through trains that change line at the hub.
 */
export function ridesFor(ix: TransitIndex, from: string, to: string, service: string, zone = ix.zone): Ride[] {
  const di = ix.dateIndex.get(service);
  if (di === undefined || from === to) return [];
  const out: Ride[] = [];
  for (const [ti, fpos] of ix.atStation.get(from) ?? []) {
    const t = ix.data.trips[ti];
    if (!runsOn(t, di)) continue;
    const p = ix.data.patterns[t.p];
    if (fpos === p.length - 1 || flag(t, fpos, NO_PICKUP)) {
      continue;
    }
    const dep = instantOf(service, t.t[fpos], zone);
    const base = { agency: ix.data.agency, trip: t.k, service, line: t.l, dep, express: !!t.x?.length, id: `${ix.data.agency}:${t.k}@${service}` };
    const tpos = p.indexOf(to, fpos + 1);
    if (tpos > fpos && flag(t, tpos, NO_DROP_OFF)) continue;
    if (tpos > fpos) {
      const arr = instantOf(service, arrival(t, tpos), zone);
      const [tf, tt] = [ix.ticket.get(from), ix.ticket.get(to)];
      const book = ix.data.book && t.b && tf && tt ? bookingUrl(ix.data.book, { trip: t.b, from: tf, to: tt, dep, arr, date: localDate(dep, ix.stationZone.get(from) ?? zone) }) : undefined;
      out.push({ ...base, dest: t.h, arr, minutes: Math.round((arr - dep) / 60_000), ...(book && { book }) });
      continue;
    }
    // Through train: this trip ends at the hub and the train carries on as the next one.
    const n = linkOn(ix.next.get(ti), di);
    if (n === undefined) continue;
    const nt = ix.data.trips[n];
    const np = ix.data.patterns[nt.p];
    const npos = np.indexOf(to, 1);
    if (npos < 1) continue;
    const arr = instantOf(service, arrival(nt, npos), zone);
    out.push({ ...base, dest: nt.h, arr, minutes: Math.round((arr - dep) / 60_000), express: base.express || !!nt.x?.length, via: nt.l });
  }
  return out.sort((a, b) => a.dep - b.dep);
}

/**
 * What a query shows for a wall date in `zone` (the station's): every service date that can have
 * trains on it, keeping only those on the wall date itself. That's `back` days before (yesterday's
 * after-midnight trains; four days for a train like the Canadian) and `ahead` days after (a late
 * train out west is already past midnight in the agency's zone). The defaults are a same-day network's.
 */
export function onWallDate<T>(date: string, run: (service: string) => T[], at: (item: T) => number, zone = TRANSIT_ZONE, back = 1, ahead = 0): T[] {
  const out: T[] = [];
  for (let i = -back; i <= ahead; i++) out.push(...run(addDays(date, i)));
  return out.filter((item) => wallAt(at(item), zone).date === date).sort((a, b) => at(a) - at(b));
}

/**
 * The next `limit` items at or after `after`, within `days` days: one pass over every service date
 * that can have a train in that window (`back` days before its first, `ahead` after its last; dates
 * in `zone`, the agency's). For trains days apart, holidays included: cancelled dates just have none.
 */
export function upcoming<T>(after: number, days: number, limit: number, run: (service: string) => T[], at: (item: T) => number, zone = TRANSIT_ZONE, back = 1, ahead = 1): T[] {
  const until = after + days * 86_400_000;
  const first = wallAt(after, zone).date;
  const out: T[] = [];
  for (let i = -back; i <= days + ahead; i++) out.push(...run(addDays(first, i)).filter((x) => at(x) >= after && at(x) < until));
  return out.sort((a, b) => at(a) - at(b)).slice(0, limit);
}

/** Whether any trip in the schedule takes you from one station to the other (boarding and getting off allowed). */
export function hasDirectTrain(ix: TransitIndex, from: string, to: string): boolean {
  for (const [ti, fpos] of ix.atStation.get(from) ?? []) {
    const t = ix.data.trips[ti];
    const tpos = ix.data.patterns[t.p].indexOf(to, fpos + 1);
    if (tpos > fpos && !flag(t, fpos, NO_PICKUP) && !flag(t, tpos, NO_DROP_OFF)) return true;
  }
  return false;
}

// ---------- local times (each station's own zone) ----------

/** The wall date at an instant in a zone. */
export const localDate = (ms: number, zone: string) => wallAt(ms, zone).date;

/** "+N days" after a departure: arrival's local date (its zone) minus departure's (its zone). 0 = same day. */
export const extraDays = (dep: number, depZone: string, arr: number, arrZone: string) => daysBetween(localDate(dep, depZone), localDate(arr, arrZone));

/** "+1 day", "+3 days", or "" */
export const plusDays = (n: number) => (n > 0 ? `+${n} day${n === 1 ? "" : "s"}` : "");

/** Whether two zones show different clocks at that instant (a trip crossing zones shows each time's zone). */
export const differentClocks = (ms: number, a: string, b: string) => wallAt(ms, a).minutes !== wallAt(ms, b).minutes || wallAt(ms, a).date !== wallAt(ms, b).date;

// ---------- search ----------

/** For matching: no accents, no case, no punctuation ("Montréal" and "montreal" match; "Québec" → "quebec"). */
export const foldName = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Stations matching a search, best first: a name starting with it, then a word starting with it, then
 * containing it. Accents and case don't matter.
 */
export function searchStations<S extends { name: string }>(stations: readonly S[], query: string, limit = 8): S[] {
  const q = foldName(query);
  if (!q) return [];
  const scored: [S, number][] = [];
  for (const s of stations) {
    const n = foldName(s.name);
    const score = n.startsWith(q) ? 0 : ` ${n}`.includes(` ${q}`) ? 1 : n.includes(q) ? 2 : -1;
    if (score >= 0) scored.push([s, score]);
  }
  return scored.sort((a, b) => a[1] - b[1] || a[0].name.localeCompare(b[0].name)).slice(0, limit).map(([s]) => s);
}

/**
 * A line as a tree of stations from the hub outward, from its all-stops trains (express trains
 * skip stations). Branches show where it splits (e.g. one branch to West Harbour and on, one to
 * Hamilton Centre). Returns parent → children; the root is the hub (or the line's busiest end).
 */
export function lineTree(data: TransitData, line: string): { root: string; children: Record<string, string[]> } | null {
  const outbound: string[][] = [];
  for (const t of data.trips) {
    // With no hub, one direction is enough to draw the line (from its busiest end).
    if (t.l !== line || t.x?.length || (data.hub === null && t.d !== 0)) continue;
    const p = data.patterns[t.p];
    const h = data.hub === null ? -1 : p.indexOf(data.hub);
    if (h === p.length - 1) outbound.push([...p].reverse());
    else outbound.push(h > 0 ? p.slice(h) : [...p]);
  }
  if (!outbound.length) return null;
  const starts = new Map<string, number>();
  for (const p of outbound) starts.set(p[0], (starts.get(p[0]) ?? 0) + 1);
  const root = data.hub !== null && starts.has(data.hub) ? data.hub : [...starts].sort((a, b) => b[1] - a[1])[0][0];
  const children: Record<string, string[]> = {};
  const seen = new Set([root]);
  // Longest first, so the trunk is laid down before short trips that end early.
  for (const p of outbound.filter((p) => p[0] === root).sort((a, b) => b.length - a.length)) {
    for (let i = 1; i < p.length; i++) {
      if (seen.has(p[i])) continue;
      seen.add(p[i]);
      (children[p[i - 1]] ??= []).push(p[i]);
    }
  }
  return { root, children };
}
