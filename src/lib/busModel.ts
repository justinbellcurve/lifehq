/*
 * Buses (MiWay first; TTC and GO buses can reuse it): the shapes of the stop-based schedule files and
 * the pure logic. The daily build (scripts/build-transit.mjs), the server and `npm test` share it.
 *
 * The schedule is far too big to load whole (MiWay: 1.8 M stop times), so the build splits it: an
 * index (stops, routes, service dates), one small file per stop (the departures you can board there,
 * on every date) and one per route (its stops per direction and a simplified shape). A request reads
 * only the stop or route it needs.
 *
 * Live: GTFS-realtime trip updates and vehicle positions, merged with the schedule here. A time is
 * "live" only when its trip has a bus on the road (in vehicle positions): trip updates also list trips
 * that haven't started, at their scheduled times. Cancellations and skipped stops count on every trip.
 * Each departure is keyed by trip + service date + stop_sequence: a trip can pass the same stop twice.
 */
import { addDays, instantOf, wallAt, TRANSIT_ZONE } from "./transitModel.ts";

// ---------- files ----------

/** Times at one stop for one service_id, in departure order. */
export interface BusTimes {
  /** Departure minutes from the service day's midnight (may pass 1440), delta-encoded. */
  t: number[];
  /** trip_id of each (when any isn't a plain number). */
  i?: string[];
  /** trip_id of each as numbers, delta-encoded (when every one is a plain number: half the size). */
  n?: number[];
  /** stop_sequence of each (a trip can call at the same stop twice). */
  q: number[];
}

/** One route label + direction + headsign at a stop. */
export interface BusGroup {
  /** route_id */
  r: string;
  /** What riders see: the route's short name, or the headsign's branch ("14A"). */
  l: string;
  /** Direction letter from the headsign: N, S, E, W, L (loop), or "". */
  d: string;
  /** The feed's headsign, as published. */
  h: string;
  /** Per service_id. */
  s: Record<string, BusTimes>;
}

/** stops/<id>.json: only departures you can board (pickup_type 1 never appears). */
export interface BusStopFile {
  v: 1;
  stop: string;
  groups: BusGroup[];
}

/** [id, sign number, name, lat, lon, directions served ("E", "NS"), 1 = boarding, 0 = drop-off only] */
export type BusStopRow = [string, string, string, number, number, string, 0 | 1];

export interface BusRouteVariant {
  /** Label and direction letter, as in BusGroup. */
  l: string;
  d: string;
  /** The most common headsign. */
  h: string;
  /** Its stops in order (the pattern most trips run). */
  stops: string[];
  /** A simplified shape: [lat, lon][], 5 decimals. */
  shape: [number, number][];
}

export interface BusRouteSummary {
  id: string;
  /** route_short_name */
  short: string;
  /** route_long_name */
  name: string;
  color: string;
  text: string;
  /** Label + direction pairs, e.g. 14 E, 14 W, 14A E. */
  variants: { l: string; d: string; h: string }[];
}

/** index.json */
export interface BusIndex {
  v: 1;
  agency: string;
  generated: string;
  zone?: string;
  dates: string[];
  /** service_id → indexes into `dates`. */
  services: Record<string, number[]>;
  routes: BusRouteSummary[];
  stops: BusStopRow[];
}

/** routes/<id>.json */
export interface BusRouteFile {
  v: 1;
  route: string;
  variants: BusRouteVariant[];
}

// ---------- names ----------

/** The direction letter of a headsign ("23 E Lakeshore To Long Branch Go" → "E"); "" when it has none. */
export function directionOf(headsign: string): string {
  return headsign.trim().match(/^\S+\s+([NSEWL])\s/)?.[1] ?? "";
}

/**
 * What a bus is called: the headsign's own label when it's a branch of the route ("14A …" on route 14),
 * else the route's short name. A branch goes a different way, so it's never grouped with the main route.
 */
export function busLabel(short: string, headsign: string): string {
  const first = headsign.trim().split(/\s+/)[0] ?? "";
  return first !== short && first.toUpperCase().startsWith(short.toUpperCase()) && /^[A-Za-z]+$/.test(first.slice(short.length)) ? first : short;
}

/** "Eastbound", "Loop", or "" (no letter: the headsign says where it goes). */
export function boundName(d: string): string {
  return ({ N: "Northbound", S: "Southbound", E: "Eastbound", W: "Westbound", L: "Loop" } as Record<string, string>)[d] ?? "";
}

/** Where it's going, from the headsign: "23 E Lakeshore To Long Branch Go" → "Lakeshore To Long Branch Go". */
export function destinationOf(headsign: string): string {
  return headsign.trim().replace(/^\S+\s+(?:[NSEWL]\s+)?/, "");
}

/** "23 Eastbound", "14A Westbound", "16 Malton To Westwood" (no letter: the destination instead). */
export const groupTitle = (l: string, d: string, h: string) => `${l} ${boundName(d) || destinationOf(h)}`;

// ---------- encoding ----------

export const deltas = (xs: number[]) => xs.map((x, k) => (k ? x - xs[k - 1] : x));
export const undeltas = (xs: number[]) => {
  const out: number[] = [];
  for (const x of xs) out.push((out.at(-1) ?? 0) + x);
  return out;
};

/** Trip IDs as delta-encoded numbers when every one is a plain number (no leading zeros), else as they are. */
export function encodeTrips(ids: string[]): Pick<BusTimes, "i" | "n"> {
  return ids.every((x) => /^(0|[1-9]\d{0,14})$/.test(x)) ? { n: deltas(ids.map(Number)) } : { i: ids };
}
export const tripIds = (t: BusTimes): string[] => t.i ?? undeltas(t.n ?? []).map(String);

// ---------- scheduled departures ----------

export interface BusDeparture {
  /** trip + service date + stop_sequence: unique, even when a trip passes the stop twice. */
  key: string;
  trip: string;
  /** Service date. */
  date: string;
  seq: number;
  route: string;
  label: string;
  dir: string;
  head: string;
  /** Scheduled departure (ms). */
  at: number;
}

export const depKey = (trip: string, date: string, seq: number) => `${trip}@${date}#${seq}`;

/** The service_ids running on each date of the index. */
export function servicesByDate(ix: Pick<BusIndex, "dates" | "services">): Map<string, string[]> {
  const out = new Map<string, string[]>(ix.dates.map((d) => [d, []]));
  for (const [svc, idx] of Object.entries(ix.services)) for (const i of idx) out.get(ix.dates[i])?.push(svc);
  return out;
}

/** A stop's scheduled departures on one service date. */
export function departuresOn(file: BusStopFile, services: readonly string[], date: string, zone = TRANSIT_ZONE): BusDeparture[] {
  const out: BusDeparture[] = [];
  for (const g of file.groups)
    for (const svc of services) {
      const t = g.s[svc];
      if (!t) continue;
      const ids = tripIds(t);
      undeltas(t.t).forEach((m, k) =>
        out.push({ key: depKey(ids[k], date, t.q[k]), trip: ids[k], date, seq: t.q[k], route: g.r, label: g.l, dir: g.d, head: g.h, at: instantOf(date, m, zone) }),
      );
    }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * Scheduled departures between two instants: every service date that can have buses then (the day
 * before, for after-midnight trips past 24:00, through the last day).
 */
export function departuresBetween(file: BusStopFile, byDate: Map<string, string[]>, from: number, to: number, zone = TRANSIT_ZONE): BusDeparture[] {
  const first = addDays(wallAt(from, zone).date, -1);
  const last = wallAt(to, zone).date;
  const out: BusDeparture[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) out.push(...departuresOn(file, byDate.get(d) ?? [], d, zone).filter((x) => x.at >= from && x.at < to));
  return out.sort((a, b) => a.at - b.at);
}

// ---------- live ----------

export interface LiveStopUpdate {
  seq?: number;
  stop: string;
  /** Epoch seconds (arrival, else departure). */
  time?: number;
  skipped: boolean;
}

export interface LiveTrip {
  trip: string;
  /** Service date ("2026-12-17") from start_date, when given. */
  date?: string;
  canceled: boolean;
  stops: LiveStopUpdate[];
}

export interface LiveVehicle {
  trip: string;
  route?: string;
  lat: number;
  lon: number;
  bearing?: number;
  /** Epoch seconds. */
  time?: number;
}

export interface BusLiveFeed {
  /** Epoch seconds the trip updates were generated. */
  timestamp: number;
  trips: LiveTrip[];
  vehicles: LiveVehicle[];
}

/** How the live data stands: "ok", or why scheduled times are shown instead. */
export type LiveStatus = "ok" | "stale" | "failed";

/** Trip updates older than this are ignored: scheduled times are shown, and the card says so. */
export const LIVE_MAX_AGE_S = 120;

export interface BusArrival extends BusDeparture {
  /** When it leaves: the live prediction, else the scheduled time (ms). */
  time: number;
  /** A fresh prediction for a bus on the road. */
  live: boolean;
  cancelled: boolean;
  skipped: boolean;
}

/** Lookups for one decoded feed (built once per fetch). */
export interface LiveIndex {
  timestamp: number;
  trips: Map<string, LiveTrip>;
  onRoad: Set<string>;
}

export function indexLive(feed: BusLiveFeed): LiveIndex {
  const trips = new Map<string, LiveTrip>();
  for (const t of feed.trips) {
    trips.set(t.date ? `${t.trip}|${t.date}` : t.trip, t);
    if (!trips.has(t.trip)) trips.set(t.trip, t); // updates without a start date match the trip itself
  }
  return { timestamp: feed.timestamp, trips, onRoad: new Set(feed.vehicles.map((v) => v.trip)) };
}

/** Whether a feed can be used at `now` (seconds): fresh enough. */
export const liveStatus = (live: LiveIndex | null, now: number, failed = false): LiveStatus =>
  !live ? (failed ? "failed" : "stale") : now - live.timestamp > LIVE_MAX_AGE_S ? "stale" : "ok";

/**
 * Scheduled departures with live data: cancelled trips and skipped stops are marked on every trip;
 * the time is live only when the trip's bus is on the road and the feed predicts this very stop call
 * (matched by stop_sequence; by stop ID only when the trip calls there once). A stale or missing feed
 * leaves everything scheduled.
 */
export function mergeLive(deps: readonly BusDeparture[], live: LiveIndex | null, now: number, stop: string): BusArrival[] {
  const usable = live && liveStatus(live, now) === "ok" ? live : null;
  // How often each trip (on its date) calls here: a stop ID alone can't tell two passes apart.
  const calls = new Map<string, number>();
  for (const d of deps) calls.set(`${d.trip}|${d.date}`, (calls.get(`${d.trip}|${d.date}`) ?? 0) + 1);
  return deps.map((d) => {
    const base: BusArrival = { ...d, time: d.at, live: false, cancelled: false, skipped: false };
    if (!usable) return base;
    const byDate = usable.trips.get(`${d.trip}|${d.date}`);
    const plain = usable.trips.get(d.trip);
    const t = byDate ?? (plain && !plain.date ? plain : undefined);
    if (!t) return base;
    if (t.canceled) return { ...base, cancelled: true };
    const u = t.stops.find((s) => s.seq === d.seq) ?? (calls.get(`${d.trip}|${d.date}`) === 1 ? t.stops.find((s) => s.seq === undefined && s.stop === stop) : undefined);
    if (!u) return base;
    if (u.skipped) return { ...base, skipped: true };
    if (u.time && usable.onRoad.has(d.trip)) return { ...base, time: u.time * 1000, live: true };
    return base;
  });
}

/** Arrivals still to come (a bus "due" stays 30 s), soonest first. */
export const upcomingArrivals = (list: readonly BusArrival[], nowMs: number) => list.filter((a) => a.time >= nowMs - 30_000).sort((a, b) => a.time - b.time);

export interface ArrivalGroup {
  /** "23 Eastbound" */
  title: string;
  label: string;
  dir: string;
  route: string;
  /** The next bus's destination. */
  head: string;
  arrivals: BusArrival[];
}

/** One group per label + direction (a branch never joins its main route), soonest group first. A cancelled bus or skipped stop doesn't use up one of a group's places. */
export function groupArrivals(list: readonly BusArrival[], perGroup = 3): ArrivalGroup[] {
  const groups = new Map<string, ArrivalGroup>();
  for (const a of list) {
    const k = `${a.label}|${a.dir || a.head}`;
    const g = groups.get(k) ?? groups.set(k, { title: groupTitle(a.label, a.dir, a.head), label: a.label, dir: a.dir, route: a.route, head: destinationOf(a.head), arrivals: [] }).get(k)!;
    // The next `perGroup` buses you can catch, with any cancelled or skipped among them (marked).
    if (g.arrivals.filter((x) => !x.cancelled && !x.skipped).length < perGroup) g.arrivals.push(a);
  }
  return [...groups.values()].sort((x, y) => (x.arrivals.find((a) => !a.cancelled)?.time ?? Infinity) - (y.arrivals.find((a) => !a.cancelled)?.time ?? Infinity));
}

/** "now", "4", "19" (minutes, for "4, 19, 34 min"). */
export const minutesUntil = (ms: number, nowMs: number) => Math.max(0, Math.round((ms - nowMs) / 60_000));

// ---------- stop search ----------

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Stops by sign number (digits: exact first, then starting with them), or by name and intersection:
 * every word typed must start a word of the stop's name ("hurontario eglinton").
 */
export function searchStops(stops: readonly BusStopRow[], query: string, limit = 12): BusStopRow[] {
  const q = fold(query);
  if (!q) return [];
  if (/^\d+$/.test(q)) {
    const exact = stops.filter((s) => s[1] === q || s[1].replace(/^0+/, "") === q.replace(/^0+/, ""));
    const starts = stops.filter((s) => !exact.includes(s) && s[1].startsWith(q));
    return [...exact, ...starts].slice(0, limit);
  }
  const words = q.split(" ");
  const scored: [BusStopRow, number][] = [];
  for (const s of stops) {
    const name = fold(s[2]).split(" ");
    if (!words.every((w) => name.some((n) => n.startsWith(w)))) continue;
    scored.push([s, name[0].startsWith(words[0]) ? 0 : 1]);
  }
  return scored.sort((a, b) => a[1] - b[1] || a[0][2].localeCompare(b[0][2])).slice(0, limit).map(([s]) => s);
}

/** "Eastbound", "Northbound and Southbound" for a stop's directions ("NS"). */
export const stopDirections = (dirs: string) => {
  const names = [...dirs].map(boundName).filter(Boolean);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
};

// ---------- the nearest stop (on the device) ----------

/** The nearest stops you can board at, by straight-line distance (km). */
export function nearestStops(stops: readonly BusStopRow[], lat: number, lon: number, n = 3): { stop: BusStopRow; km: number }[] {
  const rad = Math.PI / 180;
  return stops
    .filter((s) => s[6] === 1)
    .map((s) => {
      const a = Math.sin(((s[3] - lat) * rad) / 2) ** 2 + Math.cos(lat * rad) * Math.cos(s[3] * rad) * Math.sin(((s[4] - lon) * rad) / 2) ** 2;
      return { stop: s, km: 12_742 * Math.asin(Math.sqrt(a)) };
    })
    .sort((a, b) => a.km - b.km)
    .slice(0, n);
}

// ---------- shapes ----------

/** Douglas–Peucker on lat/lon (tolerance in degrees; ~0.00005 ≈ 5 m). */
export function simplify(points: [number, number][], tol = 0.00005): [number, number][] {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const len = Math.hypot(bx - ax, by - ay) || 1e-12;
    let far = -1;
    let dmax = tol;
    for (let k = a + 1; k < b; k++) {
      const d = Math.abs((by - ay) * points[k][0] - (bx - ax) * points[k][1] + bx * ay - by * ax) / len;
      if (d > dmax) {
        dmax = d;
        far = k;
      }
    }
    if (far > 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  return points.filter((_, k) => keep[k]);
}
