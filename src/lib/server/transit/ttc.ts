import "server-only";
import { decodeFeed, type DecodedFeed } from "@/lib/gtfsRealtime";
import { alertTiming, lineAlerts, liveAt, serviceOn, type LineAlert, type PlatformService, type TtcData } from "@/lib/ttcModel";
import type { TtcAlerts, TtcLive, TtcStationView } from "@/lib/transitTypes";
import { scheduleSet } from "./scheduleFiles";

/*
 * The TTC tab (subway and LRT): how often trains run from the daily build, plus GTFS-realtime alerts
 * and live arrivals (Lines 1, 2 and 4). Station IDs are slugs of the name ("ttc:sheppard-yonge"):
 * stable across schedule files, unlike the feed's stop IDs, which are only ever used within one file.
 */

const RAPID = new Set(["1", "2", "3", "4", "5", "6"]);
const set = scheduleSet<TtcData>("ttc", (json, file) => {
  const data = json as TtcData;
  if (data.v !== 1 || data.kind !== "frequency" || !Array.isArray(data.stations)) throw new Error(`schedule ${file} has an unknown format`);
  return data;
});

export const ttcCurrent = (today: string) => set.current(today);
export const ttcCoverage = (today: string) => set.coverage(today);

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * A station's platforms with their service from yesterday (after-midnight trains) to a week ahead,
 * each day from the file that has it, matched by station and direction (never by stop ID). The
 * device works out "now" from it with its own clock.
 */
export async function ttcStation(slug: string, date: string): Promise<TtcStationView | null> {
  const data = await set.current(date);
  const station = data?.stations.find((s) => s.id === slug);
  if (!data || !station) return null;
  const days = Array.from({ length: 9 }, (_, i) => addDays(date, i - 1));
  const files = await Promise.all(days.map((d) => set.forDate(d)));
  const { starts, covers } = await set.coverage(date);
  return {
    station: { id: `ttc:${station.id}`, name: station.name },
    platforms: station.platforms.map((p) => ({
      line: p.line,
      dir: p.dir,
      toward: p.toward,
      days: Object.fromEntries(
        days.map((d, i): [string, PlatformService | null] => {
          const f = files[i];
          const same = f?.stations.find((s) => s.id === slug)?.platforms.find((q) => q.line === p.line && q.dir === p.dir);
          return [d, f && same ? serviceOn(f, same.key, d) : null];
        }),
      ),
    })),
    covers,
    starts,
  };
}

// ---------- realtime ----------

const RT_BASE = () => (process.env.TTC_RT_URL ?? "https://gtfsrt.ttc.ca").replace(/\/$/, "");

async function fetchFeed(path: string): Promise<DecodedFeed> {
  const res = await fetch(`${RT_BASE()}/${path}?format=binary`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`${path} responded ${res.status}`);
  return decodeFeed(new Uint8Array(await res.arrayBuffer()));
}

/**
 * Live arrivals, fetched at most every 30 s. About one reply in four came back empty when we polled
 * it (Dec 2026): an empty reply never replaces the last good one, which still expires after 2 minutes
 * by its own timestamp (liveAt), and then the schedule is shown.
 */
let trips: { feed: DecodedFeed; at: number } | null = null;
let tripsPending: Promise<DecodedFeed | null> | null = null;
async function liveFeed(): Promise<DecodedFeed | null> {
  if (trips && Date.now() - trips.at < 30_000) return trips.feed;
  tripsPending ??= fetchFeed("trips/subway")
    .then((feed) => {
      if (feed.arrivals.length) trips = { feed, at: Date.now() };
      else if (trips) trips.at = Date.now() - 20_000; // try again in 10 s
      return trips?.feed ?? null;
    })
    .catch((e) => {
      console.error("TTC live arrivals failed:", e instanceof Error ? e.message : "unknown error");
      return trips?.feed ?? null;
    })
    .finally(() => {
      tripsPending = null;
    });
  return tripsPending;
}

export async function ttcLive(slug: string, today: string): Promise<TtcLive> {
  const [data, feed] = await Promise.all([set.current(today), liveFeed()]);
  const station = data?.stations.find((s) => s.id === slug);
  const now = Math.floor(Date.now() / 1000);
  const trains: TtcLive["trains"] = [];
  for (const p of station?.platforms ?? []) {
    const times = liveAt(feed, p.line, p.stop, now);
    if (times) trains.push({ line: p.line, dir: p.dir, times });
  }
  return { now, trains };
}

/** Alerts for the rapid transit lines (subway feed, plus the streetcar feed for the LRT lines), cached 60 s. */
let alerts: { value: TtcAlerts; at: number } | null = null;
let alertsPending: Promise<TtcAlerts> | null = null;
export async function ttcAlerts(today: string): Promise<TtcAlerts> {
  if (alerts && Date.now() - alerts.at < 60_000) return alerts.value;
  alertsPending ??= (async () => {
    const [subway, streetcar, data] = await Promise.all([fetchFeed("alerts/subway"), fetchFeed("alerts/streetcar"), set.current(today)]);
    if (!data) throw new Error("no TTC schedule");
    const now = Math.floor(Date.now() / 1000);
    const raw = [...subway.alerts, ...streetcar.alerts].filter((a) => [...a.routes, ...a.stops.map((s) => s.route ?? "")].some((r) => RAPID.has(r)));
    const seen = new Set<string>();
    const list: (LineAlert & { timing: "current" | "planned" })[] = [];
    for (const a of lineAlerts(raw, data)) {
      const timing = alertTiming(raw.find((r) => a.id.startsWith(`${r.id}:`))!, now);
      if (timing === "past" || seen.has(a.id)) continue;
      seen.add(a.id);
      list.push({ ...a, timing });
    }
    list.sort((x, y) => Number(x.line) - Number(y.line) || (x.timing === y.timing ? (x.start ?? 0) - (y.start ?? 0) : x.timing === "current" ? -1 : 1));
    const value: TtcAlerts = { updated: now, lines: data.lines.map(({ id, name, color, text }) => ({ id, name, color, text })), alerts: list };
    alerts = { value, at: Date.now() };
    return value;
  })().finally(() => {
    alertsPending = null;
  });
  return alertsPending;
}
