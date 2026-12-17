import "server-only";
import {
  departuresOn,
  groupArrivals,
  indexLive,
  liveStatus,
  mergeLive,
  servicesByDate,
  upcomingArrivals,
  type BusIndex,
  type BusLiveFeed,
  type BusRouteFile,
  type BusStopFile,
  type LiveIndex,
  type LiveStatus,
  type LiveVehicle,
} from "@/lib/busModel";
import { decodeBusFeed } from "@/lib/gtfsRealtime";
import { addDays, pickSchedule, scheduleCoverage, TRANSIT_ZONE, wallAt, type ScheduleEntry } from "@/lib/transitModel";
import type { BusAlert, BusDay, BusNetwork, BusRouteView, BusStopView } from "@/lib/transitTypes";
import { alertTiming, type RawAlert } from "@/lib/ttcModel";
import { fetchDataFile } from "./scheduleFiles";

/*
 * Buses (MiWay; TTC and GO buses can be added the same way): the schedule as small files (busModel.ts)
 * read one stop or route at a time, plus GTFS-realtime fetched on the server only, shared by everyone
 * for 30 s, and only when someone asks (the card and panel poll only while open and visible).
 */

interface BusAgency {
  /** GTFS-realtime feeds. `RT_ENV`, when set, replaces their base (tests): `<base>/trips`, `/vehicles`, `/alerts`. */
  rt: { trips: string; vehicles: string; alerts: string };
  env: string;
}

export const BUS_AGENCIES: Record<string, BusAgency> = {
  miway: {
    rt: {
      trips: "https://www.miapp.ca/GTFS_RT/TripUpdate/TripUpdates.pb",
      vehicles: "https://www.miapp.ca/GTFS_RT/Vehicle/VehiclePositions.pb",
      alerts: "https://www.miapp.ca/gtfs_rt/Alerts/Alerts.pb",
    },
    env: "MIWAY_RT_URL",
  },
};

const rtUrl = (agency: string, kind: keyof BusAgency["rt"]) => {
  const a = BUS_AGENCIES[agency];
  const base = process.env[a.env];
  return base ? `${base.replace(/\/$/, "")}/${kind}` : a.rt[kind];
};

// ---------- schedule files ----------

const LIST_FRESH_MS = 60 * 60_000;
const lists = new Map<string, { entries: ScheduleEntry[]; at: number }>();
const listPending = new Map<string, Promise<ScheduleEntry[]>>();

/** The agency's schedule folders (refreshed hourly; the last good list is kept through failures). */
async function entries(agency: string): Promise<ScheduleEntry[]> {
  const had = lists.get(agency);
  if (had && Date.now() - had.at < LIST_FRESH_MS) return had.entries;
  let p = listPending.get(agency);
  if (!p) {
    p = fetchDataFile(`${agency}.json`)
      .then((json) => {
        const list = (json as { schedules?: ScheduleEntry[] }).schedules;
        if (!Array.isArray(list)) throw new Error("unknown format");
        const valid = list.filter((e) => typeof e.file === "string" && /^[a-z]+-[\w.-]+$/.test(e.file) && Array.isArray(e.dates));
        lists.set(agency, { entries: valid, at: Date.now() });
        return valid;
      })
      .catch((e) => {
        console.error(`Transit ${agency} schedule list failed:`, e instanceof Error ? e.message : "unknown error");
        if (had) had.at = Date.now() - LIST_FRESH_MS + 5 * 60_000; // retry in 5 minutes
        return had?.entries ?? [];
      })
      .finally(() => listPending.delete(agency));
    listPending.set(agency, p);
  }
  return p;
}

// Files never change once published (folder names carry their content's hash), so they're kept.
const indexes = new Map<string, Promise<BusIndex>>();
function loadIndex(folder: string): Promise<BusIndex> {
  let p = indexes.get(folder);
  if (!p) {
    p = fetchDataFile(`${folder}/index.json`).then((j) => {
      const ix = j as BusIndex;
      if (ix.v !== 1 || !Array.isArray(ix.stops)) throw new Error(`${folder} index has an unknown format`);
      return ix;
    });
    p.catch(() => indexes.delete(folder));
    indexes.set(folder, p);
  }
  return p;
}

const byDates = new WeakMap<BusIndex, Map<string, string[]>>();
const servicesOn = (ix: BusIndex) => byDates.get(ix) ?? (byDates.set(ix, servicesByDate(ix)), byDates.get(ix)!);

/** For stops and routes: the schedule covering today, else the next to start, else the newest. */
async function currentEntry(agency: string, today: string) {
  const all = await entries(agency);
  const next = all.filter((e) => e.dates.some((d) => d > today)).sort((a, b) => a.dates[0].localeCompare(b.dates[0]))[0];
  return pickSchedule(all, today) ?? next ?? all.toSorted((a, b) => b.generated.localeCompare(a.generated))[0] ?? null;
}

const MAX_FILES = 600;
const files = new Map<string, unknown>();
const lastGood = new Map<string, unknown>();
/**
 * A stop or route file: kept once loaded (the most recent 600); a failed or rate-limited download is
 * retried once, then the last copy of that stop or route from any schedule is used. Only when there's
 * none does it fail, and the card says the schedule isn't available (never "no buses").
 */
async function dataFile<T>(agency: string, folder: string, path: string): Promise<T> {
  const key = `${folder}/${path}`;
  if (files.has(key)) {
    const v = files.get(key);
    files.delete(key);
    files.set(key, v); // most recently used last
    return v as T;
  }
  try {
    const v = await fetchDataFile(key);
    files.set(key, v);
    lastGood.set(`${agency}/${path}`, v);
    if (files.size > MAX_FILES) files.delete(files.keys().next().value!);
    return v as T;
  } catch (e) {
    const old = lastGood.get(`${agency}/${path}`);
    if (old) return old as T;
    throw e;
  }
}

const EMPTY_STOP = (stop: string): BusStopFile => ({ v: 1, stop, groups: [] });

// ---------- live ----------

interface LiveState {
  feed: LiveIndex | null;
  vehicles: LiveVehicle[];
  /** When we last fetched (ms), and whether that fetch failed. */
  at: number;
  failed: boolean;
}
const live = new Map<string, LiveState>();
const livePending = new Map<string, Promise<LiveState>>();
const LIVE_FRESH_MS = 30_000;

async function fetchPb(url: string): Promise<Uint8Array> {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`responded ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Trip updates and vehicle positions, fetched at most every 30 s and shared; the last good copy is kept. */
async function busLive(agency: string): Promise<LiveState> {
  const had = live.get(agency);
  if (had && Date.now() - had.at < LIVE_FRESH_MS) return had;
  let p = livePending.get(agency);
  if (!p) {
    p = Promise.all([fetchPb(rtUrl(agency, "trips")), fetchPb(rtUrl(agency, "vehicles")).catch(() => null)])
      .then(([trips, vehicles]): LiveState => {
        const t = decodeBusFeed(trips);
        const v = vehicles ? decodeBusFeed(vehicles).vehicles : [];
        const feed: BusLiveFeed = { timestamp: t.timestamp, trips: t.trips, vehicles: v };
        return { feed: indexLive(feed), vehicles: v, at: Date.now(), failed: false };
      })
      .catch((e): LiveState => {
        console.error(`Transit ${agency} live feed failed:`, e instanceof Error ? e.message : "unknown error");
        return { feed: had?.feed ?? null, vehicles: had?.vehicles ?? [], at: Date.now(), failed: true };
      })
      .then((s) => {
        live.set(agency, s);
        return s;
      })
      .finally(() => livePending.delete(agency));
    livePending.set(agency, p);
  }
  return p;
}

/** "ok", or "failed" (the last fetch failed) / "stale" (over 2 min old): then scheduled times are shown, and it says so. */
const statusOf = (s: LiveState, nowS: number): LiveStatus => (s.failed ? "failed" : liveStatus(s.feed, nowS));

const alertCache = new Map<string, { list: RawAlert[]; at: number }>();
async function rawAlerts(agency: string): Promise<RawAlert[] | null> {
  const had = alertCache.get(agency);
  if (had && Date.now() - had.at < 60_000) return had.list;
  try {
    const list = decodeBusFeed(await fetchPb(rtUrl(agency, "alerts"))).alerts;
    alertCache.set(agency, { list, at: Date.now() });
    return list;
  } catch (e) {
    console.error(`Transit ${agency} alerts failed:`, e instanceof Error ? e.message : "unknown error");
    return had?.list ?? null;
  }
}

const alertRoutes = (a: RawAlert) => [...new Set([...a.routes, ...a.stops.map((s) => s.route).filter((r): r is string => !!r)])];

/** Current and planned alerts (past ones dropped), current first; null when the feed can't be read. */
export async function busAlerts(agency: string): Promise<BusAlert[] | null> {
  const raw = await rawAlerts(agency);
  if (!raw) return null;
  const now = Math.floor(Date.now() / 1000);
  const out: BusAlert[] = [];
  for (const a of raw) {
    const timing = alertTiming(a, now);
    if (timing === "past") continue;
    const p = a.periods.find((x) => (x.end ?? Infinity) > now);
    out.push({ id: a.id, header: a.header, description: a.description, effect: a.effect, routes: alertRoutes(a), stops: a.stops.map((s) => s.stop), timing, ...(p?.start && { start: p.start * 1000 }), ...(p?.end && { end: p.end * 1000 }) });
  }
  return out.sort((x, y) => (x.timing === y.timing ? 0 : x.timing === "current" ? -1 : 1) || x.header.localeCompare(y.header, "en", { numeric: true }));
}

// ---------- what the routes answer ----------

const ns = (agency: string, id: string) => `${agency}:${id}`;

/** Stops (for search and Nearest, on the device) and routes, from the schedule covering today. */
export async function busNetwork(agency: string, today: string): Promise<BusNetwork | null> {
  const e = await currentEntry(agency, today);
  if (!e) return null;
  const ix = await loadIndex(e.file);
  const cover = scheduleCoverage(await entries(agency), today);
  return { agency, generated: ix.generated, covers: cover.covers, starts: cover.starts, last: cover.last, stops: ix.stops.map((s) => [ns(agency, s[0]), ...s.slice(1)] as BusNetwork["stops"][number]), routes: ix.routes };
}

/** A stop's next buses per route and direction (live where a bus is on its way), and its alerts. */
export async function busStop(agency: string, stop: string, nowMs: number): Promise<BusStopView | null> {
  const today = wallAt(nowMs).date;
  const e = await currentEntry(agency, today);
  if (!e) return null;
  const ix = await loadIndex(e.file);
  const row = ix.stops.find((s) => s[0] === stop);
  if (!row) return null;
  const zone = ix.zone ?? TRANSIT_ZONE;
  const [state, alerts] = await Promise.all([busLive(agency), busAlerts(agency)]);
  const nowS = Math.floor(nowMs / 1000);
  const status = statusOf(state, nowS);

  // The next 24 hours; when nothing runs in that time, look further (up to a week) for the next bus.
  const all = await entries(agency);
  const collect = async (to: number) => {
    const out = [];
    for (let d = addDays(wallAt(nowMs - 60_000, zone).date, -1); d <= wallAt(to, zone).date; d = addDays(d, 1)) {
      const entry = pickSchedule(all, d);
      if (!entry) continue;
      const dix = entry.file === e.file ? ix : await loadIndex(entry.file);
      const file = row[6] ? await dataFile<BusStopFile>(agency, entry.file, `stops/${stop}.json`) : EMPTY_STOP(stop);
      out.push(...departuresOn(file, servicesOn(dix).get(d) ?? [], d, zone).filter((x) => x.at >= nowMs - 60_000 && x.at < to));
    }
    return out;
  };
  let deps = await collect(nowMs + 24 * 3_600_000);
  if (!deps.length && row[6]) deps = await collect(nowMs + 7 * 24 * 3_600_000);
  const arrivals = upcomingArrivals(mergeLive(deps, status === "ok" ? state.feed : null, nowS, stop), nowMs);
  const groups = groupArrivals(arrivals, 3);
  const routes = new Set(groups.map((g) => g.route));
  return {
    stop: { id: ns(agency, row[0]), code: row[1], name: row[2], dirs: row[5], boarding: row[6] === 1 },
    now: nowMs,
    live: { status, ...(state.feed && { updated: state.feed.timestamp * 1000 }) },
    groups,
    alerts: alerts === null ? null : alerts.filter((a) => a.timing === "current" && (a.stops.includes(stop) || a.routes.some((r) => routes.has(r)))),
  };
}

/** One date's scheduled departures at a stop (the stop timetable), grouped like the card. */
export async function busStopDay(agency: string, stop: string, date: string): Promise<BusDay | null> {
  const entry = pickSchedule(await entries(agency), date);
  if (!entry) return { date, groups: [], runs: false };
  const ix = await loadIndex(entry.file);
  const row = ix.stops.find((s) => s[0] === stop);
  if (!row) return null;
  const file = row[6] ? await dataFile<BusStopFile>(agency, entry.file, `stops/${stop}.json`) : EMPTY_STOP(stop);
  const deps = departuresOn(file, servicesOn(ix).get(date) ?? [], date, ix.zone ?? TRANSIT_ZONE);
  const groups = groupArrivals(
    deps.map((d) => ({ ...d, time: d.at, live: false, cancelled: false, skipped: false })),
    Infinity,
  );
  return { date, groups: groups.map((g) => ({ title: g.title, label: g.label, dir: g.dir, route: g.route, head: g.head, times: g.arrivals.map((a) => a.at) })), runs: true };
}

/** A route: its stops in order per label and direction, the shape, and its buses on the road now. */
export async function busRoute(agency: string, route: string, today: string): Promise<BusRouteView | null> {
  const e = await currentEntry(agency, today);
  if (!e) return null;
  const ix = await loadIndex(e.file);
  const summary = ix.routes.find((r) => r.id === route);
  if (!summary) return null;
  const [file, state, alerts] = await Promise.all([dataFile<BusRouteFile>(agency, e.file, `routes/${route}.json`), busLive(agency), busAlerts(agency)]);
  const status = statusOf(state, Math.floor(Date.now() / 1000));
  const names = new Map(ix.stops.map((s) => [s[0], s]));
  return {
    route: summary,
    variants: file.variants.map((v) => ({
      ...v,
      stops: v.stops.map((id) => {
        const s = names.get(id);
        return { id: ns(agency, id), code: s?.[1] ?? "", name: s?.[2] ?? id, lat: s?.[3] ?? 0, lon: s?.[4] ?? 0, boarding: s?.[6] === 1 };
      }),
    })),
    live: { status, ...(state.feed && { updated: state.feed.timestamp * 1000 }) },
    vehicles: status === "ok" ? state.vehicles.filter((v) => v.route === route).map(({ lat, lon, bearing }) => ({ lat, lon, ...(bearing !== undefined && { bearing }) })) : [],
    alerts: alerts === null ? null : alerts.filter((a) => a.routes.includes(route)),
  };
}
