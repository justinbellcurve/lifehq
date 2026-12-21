"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { createRemote } from "./remote";
import { useStored } from "./store";
import { addZoneOffsets, TRANSIT_ZONE, wallAt, zoneOffset, type Departure, type Ride, type TripDetail } from "./transitModel";
import { TRANSIT_SERVICE_IDS, TRANSIT_SERVICES, serviceById, type TransitService } from "./transitServices";
import {
  addableTabs,
  addStop,
  addTab,
  currentTab,
  migrateTransit,
  moveTab,
  removeStop,
  removeTab,
  renameStop,
  renameTab,
  reorderStops,
  reorderTabs,
  updateTab,
  visibleTabs,
  type FavoriteTrip,
  type SavedStop,
  type TabSettings,
  type TransitSettingsV2,
} from "./transitTabs";
import type { BusAlert, BusDay, BusNetwork, BusRouteView, BusStopView, TransitNetwork, TransitNetworkStation, TtcAlerts, TtcLive, TtcStationView } from "./transitTypes";

export type { FavoriteTrip, SavedStop };

/*
 * Client side of the Transit widget: the network (stations, lines), departures, trips and trips
 * between two stations from /api/transit, and the synced settings: the tabs (one per service, see
 * transitServices.ts) and each tab's home station, default view and favourite trips. Times are scheduled (from the published timetable), never live. Nearest station
 * is worked out here, on the device: the position is never sent anywhere.
 */

const networkRemote = createRemote<TransitNetwork>({ freshMs: 6 * 3_600_000 });
const departuresRemote = createRemote<{ departures: Departure[]; stale: string[] }>({ freshMs: 30 * 60_000 });
const tripRemote = createRemote<TripDetail>({ freshMs: 6 * 3_600_000 });
const ridesRemote = createRemote<{ rides: Ride[]; stale: string[] }>({ freshMs: 30 * 60_000 });
const ttcStationRemote = createRemote<TtcStationView>({ freshMs: 30 * 60_000 });
const ttcLiveRemote = createRemote<TtcLive>({ freshMs: 30_000, retryMs: 30_000, fast: true });
const ttcAlertsRemote = createRemote<TtcAlerts>({ freshMs: 60_000, retryMs: 60_000 });
const nextRemote = createRemote<NextTrains>({ freshMs: 10 * 60_000 });
// Buses: stops and routes for search (hours), and a stop's or route's live view every 30 s, only
// while it's on screen and the page is visible (the server shares one fetch of the feeds).
const busNetworkRemote = createRemote<BusNetwork>({ freshMs: 6 * 3_600_000 });
const busStopRemote = createRemote<BusStopView>({ freshMs: 30_000, retryMs: 30_000, fast: true });
const busDayRemote = createRemote<BusDay>({ freshMs: 6 * 3_600_000 });
const busRouteRemote = createRemote<BusRouteView>({ freshMs: 30_000, retryMs: 30_000, fast: true });
const busAlertsRemote = createRemote<{ alerts: BusAlert[] }>({ freshMs: 60_000, retryMs: 60_000 });

/** A bus agency's stops and routes (for search and Nearest, on this device). */
export function useBusNetwork(agency: string | null, today: string | null) {
  return busNetworkRemote.use(agency && today ? `/api/transit/bus/network?agency=${agency}&today=${today}` : null);
}
/** A stop's next buses (live where a bus is on its way), refreshed every 30 s while shown. */
export function useBusStop(stop: string | null) {
  return busStopRemote.use(stop ? `/api/transit/bus/stop?stop=${encodeURIComponent(stop)}` : null);
}
export function useBusDay(stop: string | null, date: string | null) {
  return busDayRemote.use(stop && date ? `/api/transit/bus/day?stop=${encodeURIComponent(stop)}&date=${date}` : null);
}
export function useBusRoute(route: string | null, today: string | null) {
  return busRouteRemote.use(route && today ? `/api/transit/bus/route?route=${encodeURIComponent(route)}&today=${today}` : null);
}
export function useBusAlerts(agency: string | null) {
  return busAlertsRemote.use(agency ? `/api/transit/bus/alerts?agency=${agency}` : null);
}

/** The next trains (from /api/transit/next): departures at a station, or trips between two. */
export interface NextTrains {
  departures?: Departure[];
  rides?: Ride[];
  /** Trips between two stations: whether any train links them at all (direct trains only). */
  direct?: boolean;
  /** How far ahead it looked. */
  days: number;
  stale: string[];
}

const QUARTER = 15 * 60_000;

/**
 * The next `limit` trains, up to 14 days out, in one request (trains days apart, holidays skipped).
 * Asks from the last quarter hour (so the answer caches) and drops what has left since.
 */
export function useNextTrains(q: { station?: string | null; from?: string | null; to?: string | null }, now: number | null, limit = 3) {
  const after = now === null ? null : Math.floor(now / QUARTER) * QUARTER;
  const url =
    after === null
      ? null
      : q.station
        ? `/api/transit/next?station=${encodeURIComponent(q.station)}&after=${after}&limit=${limit + 4}`
        : q.from && q.to && q.from !== q.to
          ? `/api/transit/next?from=${encodeURIComponent(q.from)}&to=${encodeURIComponent(q.to)}&after=${after}&limit=${limit + 4}`
          : null;
  const r = nextRemote.use(url);
  const data = useMemo(() => {
    if (!r.data || now === null) return r.data;
    const keep = <T extends { dep: number }>(xs?: T[]) => xs?.filter((x) => x.dep >= now - 30_000).slice(0, limit);
    return { ...r.data, departures: keep(r.data.departures), rides: keep(r.data.rides) };
  }, [r.data, now, limit]);
  return { ...r, data };
}

/** Today's date in Toronto (the schedule's zone), whatever the device's zone. */
export const transitToday = (now: Date) => wallAt(now.getTime(), TRANSIT_ZONE).date;

export function useNetwork(today: string | null) {
  const r = networkRemote.use(today ? `/api/transit/network?today=${today}` : null);
  // Before anything shows a time: the data's own zone offsets win over this device's (adding them again is a no-op).
  if (r.data) for (const a of Object.values(r.data.agencies)) addZoneOffsets(a.offsets);
  return r;
}

/** Only what a service's agencies run (a merged station can be served by others too). */
function useForAgencies<T extends { stale: string[] }, R extends { data: T | null }>(r: R, key: string, agencies: readonly string[]): R {
  const ids = agencies.join(",");
  const data = useMemo(() => {
    if (!r.data) return null;
    const keep = ids.split(",");
    return { ...r.data, [key]: ((r.data as Record<string, unknown>)[key] as { agency: string }[]).filter((x) => keep.includes(x.agency)), stale: r.data.stale.filter((a) => keep.includes(a)) } as T;
  }, [r.data, key, ids]);
  return { ...r, data };
}

export function useDepartures(station: string | null, date: string | null, agencies: readonly string[]) {
  const r = departuresRemote.use(station && date ? `/api/transit/departures?station=${encodeURIComponent(station)}&date=${date}` : null);
  return useForAgencies(r, "departures", agencies);
}

export function useTrip(ref: { agency: string; trip: string; service: string } | null) {
  return tripRemote.use(ref ? `/api/transit/trip?agency=${ref.agency}&trip=${encodeURIComponent(ref.trip)}&service=${ref.service}` : null);
}

export function useRides(from: string | null, to: string | null, date: string | null, agencies: readonly string[]) {
  const r = ridesRemote.use(from && to && date && from !== to ? `/api/transit/between?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&date=${date}` : null);
  return useForAgencies(r, "rides", agencies);
}

/** A TTC station's platforms and their service, yesterday to a week ahead (the device works out "now"). */
export function useTtcStation(station: string | null, today: string | null) {
  return ttcStationRemote.use(station && today ? `/api/transit/ttc/station?station=${encodeURIComponent(station)}&date=${today}` : null);
}

/** Live next trains at a TTC station (Lines 1, 2 and 4, where the feed can be trusted), every 30 s while shown. */
export function useTtcLive(station: string | null, today: string | null) {
  return ttcLiveRemote.use(station && today ? `/api/transit/ttc/live?station=${encodeURIComponent(station)}&today=${today}` : null);
}

/** TTC rapid transit alerts, every minute while shown. */
export function useTtcAlerts(today: string | null) {
  return ttcAlertsRemote.use(today ? `/api/transit/ttc/alerts?today=${today}` : null);
}

/**
 * The network as one service sees it: its agencies' stations (with only their stops and lines),
 * lines and schedules, and its hub (null when it has none: departures group by line + direction).
 */
export function serviceNetwork(net: TransitNetwork, service: TransitService): TransitNetwork {
  const own = (id: string) => service.agencies.includes(id.slice(0, id.indexOf(":")));
  const stations = net.stations
    .filter((s) => s.stops.some(own))
    .map((s) => ({ ...s, stops: s.stops.filter(own), lines: s.lines.filter(own) }));
  // (A network cached before per-agency hubs has only `hub`: that was the trains'.)
  const hubs = Object.fromEntries(Object.entries(net.hubs ?? Object.fromEntries(service.agencies.map((a) => [a, net.hub]))).filter(([a]) => service.agencies.includes(a)));
  return {
    hub: service.agencies.map((a) => hubs[a]).find((h) => h) ?? null,
    hubs,
    agencies: Object.fromEntries(Object.entries(net.agencies).filter(([a]) => service.agencies.includes(a))),
    lines: net.lines.filter((l) => service.agencies.includes(l.agency)),
    stations,
  };
}

// ---------- settings (synced "transit" key) ----------

/** "home", "nearest" or a favourite trip's id ("from>to"). */
export type TransitView = string;

export const favId = (f: FavoriteTrip) => `${f.from}>${f.to}`;
const KEY = "transit";

/** The saved settings, read as v2 (old single-set settings become the GO Transit tab, id "trains", until the first edit). */
function useTransitStore() {
  const [stored, setStored] = useStored<unknown>(KEY);
  const settings = useMemo(() => migrateTransit(stored), [stored]);
  return { settings, save: (next: TransitSettingsV2) => setStored(next) };
}

export interface ShownTab {
  id: string;
  /** On the card's tab bar: the user's name for it, else the service's short label ("GO"). */
  label: string;
  /** Whether the user renamed it. */
  custom: boolean;
  /** In settings: the operator's name, with a custom name beside it ("GO Transit (Commute)"). */
  title: string;
  service: TransitService;
}

/** The tabs, in order, and the changes Settings makes (one tab per service; none until the user adds one). */
export function useTransitTabs() {
  const { settings, save } = useTransitStore();
  const tabs: ShownTab[] = visibleTabs(settings, TRANSIT_SERVICE_IDS).map((t) => {
    const service = serviceById(t.id)!;
    return { id: t.id, label: t.label ?? service.label, custom: !!t.label, title: t.label ? `${service.name} (${t.label})` : service.name, service };
  });
  return {
    tabs,
    /** Services not shown as a tab: never added, or removed (added back with settings and name intact). */
    addable: addableTabs(settings, TRANSIT_SERVICE_IDS).map((id) => serviceById(id)!),
    snapshot: () => settings,
    restore: (s: TransitSettingsV2) => save(s),
    add: (id: string) => save(addTab(settings, id)),
    remove: (id: string) => save(removeTab(settings, id, TRANSIT_SERVICE_IDS)),
    move: (id: string, by: -1 | 1) => save(moveTab(settings, id, by, TRANSIT_SERVICE_IDS)),
    /** After a drop: the shown tabs in their new order. */
    reorder: (order: string[]) => save(reorderTabs(settings, order, TRANSIT_SERVICE_IDS)),
    rename: (id: string, label: string) => save(renameTab(settings, id, label)),
  };
}

/** One tab's own settings: home station, what the card shows first, favourite trips. */
export function useTransitSettings(tab: string) {
  const { settings, save } = useTransitStore();
  const own: TabSettings = settings.byTab[tab] ?? {};
  const favorites = own.favorites ?? [];
  const patch = (p: Partial<TabSettings>) => save(updateTab(settings, tab, p));
  return {
    home: own.home ?? null,
    view: own.view ?? "home",
    /** Whether the user chose what the card shows first (else each kind of service picks). */
    viewSet: own.view !== undefined,
    favorites,
    setHome: (home: string | null) => patch({ home: home ?? undefined }),
    setView: (view: TransitView) => patch({ view }),
    isFavorite: (f: FavoriteTrip) => favorites.some((x) => favId(x) === favId(f)),
    addFavorite: (f: FavoriteTrip) => (favorites.some((x) => favId(x) === favId(f)) ? undefined : patch({ favorites: [...favorites, f] })),
    removeFavorite: (f: FavoriteTrip) => patch({ favorites: favorites.filter((x) => favId(x) !== favId(f)), ...(own.view === favId(f) && { view: "home" }) }),
    /** The favourites and the card's first view, for Undo. */
    snapshot: () => ({ favorites, view: own.view }),
    restore: (s: { favorites: FavoriteTrip[]; view?: TransitView }) => patch({ favorites: s.favorites, view: s.view }),
    /** Bus tabs: saved stops, in order. */
    stops: own.stops ?? [],
    addStop: (id: string) => patch({ stops: addStop(own.stops ?? [], id) }),
    renameStop: (id: string, name: string) => patch({ stops: renameStop(own.stops ?? [], id, name) }),
    reorderStops: (order: string[]) => patch({ stops: reorderStops(own.stops ?? [], order) }),
    /** Removing the stop the card shows first goes back to the first saved stop. */
    removeStop: (id: string) => {
      const stops = removeStop(own.stops ?? [], id);
      patch({ stops: stops.length ? stops : undefined, ...(own.view === id && { view: undefined }) });
    },
    /** The saved stops and the card's first view, for Undo. */
    stopsSnapshot: () => ({ stops: own.stops, view: own.view }),
    restoreStops: (s: { stops?: SavedStop[]; view?: TransitView }) => patch({ stops: s.stops, view: s.view }),
  };
}

// A trip being looked at but not saved (intercity cards), per device and tab, until it's cleared.
// Not "lifehq:", which is synced: a favourite is the synced kind.
const tripKey = (tab: string) => `lifehq-transit-trip:${tab}`;
const tripListeners = new Set<() => void>();
const subscribeTrip = (l: () => void) => {
  tripListeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    tripListeners.delete(l);
    window.removeEventListener("storage", l);
  };
};

/** The unsaved trip shown on this device's card for a tab, and a setter (null clears it). */
export function useCurrentTrip(tab: string): [FavoriteTrip | null, (t: FavoriteTrip | null) => void] {
  const raw = useSyncExternalStore(
    subscribeTrip,
    () => {
      try {
        return localStorage.getItem(tripKey(tab));
      } catch {
        return null;
      }
    },
    () => null,
  );
  const trip = useMemo(() => {
    try {
      const t = raw ? (JSON.parse(raw) as FavoriteTrip) : null;
      return t && typeof t.from === "string" && typeof t.to === "string" ? t : null;
    } catch {
      return null;
    }
  }, [raw]);
  const set = useCallback(
    (t: FavoriteTrip | null) => {
      try {
        if (t) localStorage.setItem(tripKey(tab), JSON.stringify({ from: t.from, to: t.to }));
        else localStorage.removeItem(tripKey(tab));
      } catch {
        // Private mode: it lasts until the page closes.
      }
      for (const l of tripListeners) l();
    },
    [tab],
  );
  return [trip, set];
}

// The tab last used, per device (not "lifehq:": that prefix is synced and uploaded on first sign-in).
const TAB_KEY = "lifehq-transit-tab";
const tabListeners = new Set<() => void>();
const readTab = () => {
  try {
    return localStorage.getItem(TAB_KEY);
  } catch {
    return null;
  }
};
const subscribeTab = (l: () => void) => {
  tabListeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    tabListeners.delete(l);
    window.removeEventListener("storage", l);
  };
};

/** The tab to show on this device: the last one used if it's still there, else the first. */
export function useCurrentTab(): [ShownTab | null, (id: string) => void] {
  const { tabs } = useTransitTabs();
  const last = useSyncExternalStore(subscribeTab, readTab, () => null);
  const id = currentTab({ v: 2, tabs: tabs.map((t) => ({ id: t.id })), byTab: {} }, TRANSIT_SERVICE_IDS, last);
  const choose = (next: string) => {
    try {
      localStorage.setItem(TAB_KEY, next);
    } catch {}
    tabListeners.forEach((l) => l());
  };
  return [tabs.find((t) => t.id === id) ?? null, choose];
}

export { TRANSIT_SERVICES, serviceById };

// ---------- helpers ----------

/** The closest station to a position, by straight-line distance (on the device). */
export function nearestStation(stations: TransitNetworkStation[], lat: number, lon: number): { station: TransitNetworkStation; km: number } | null {
  let best: { station: TransitNetworkStation; km: number } | null = null;
  const rad = Math.PI / 180;
  for (const s of stations) {
    const dLat = (s.lat - lat) * rad;
    const dLon = (s.lon - lon) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * rad) * Math.cos(s.lat * rad) * Math.sin(dLon / 2) ** 2;
    const km = 12_742 * Math.asin(Math.sqrt(a));
    if (!best || km < best.km) best = { station: s, km };
  }
  return best;
}

const timeFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TRANSIT_ZONE, hour: "numeric", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TRANSIT_ZONE, weekday: "short" });
const dateFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });

/** "7:04 a.m." in Toronto time. */
export const clock = (ms: number) => timeFmt.format(ms);
/** "Thu" */
export const weekday = (ms: number) => dayFmt.format(ms);
/** "Thu, Dec 17" for a date key. */
export const dateLabel = (date: string) => dateFmt.format(new Date(`${date}T12:00:00Z`));

/** "now", "3 min", "1 h 5 min" until a departure. */
export function minutesAway(ms: number, now: number) {
  const m = Math.max(0, Math.round((ms - now) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
}

// ---------- local times (intercity: each station's own zone) ----------

/** A station's zone: its own, else its agency's (from the network), else Toronto's. */
export function stationZone(net: TransitNetwork, id: string | null | undefined): string {
  const s = id ? net.stations.find((x) => x.id === id) : null;
  if (s?.tz) return s.tz;
  const agency = s?.stops[0]?.split(":")[0];
  return (agency && net.agencies[agency]?.zone) || TRANSIT_ZONE;
}

// Wall clocks come from zoneOffset (the data's own offsets, else the device's), formatted as UTC, so a
// device with an older tz database still shows the published times. Only the zone's name is the device's.
const utcClock = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", hour: "numeric", minute: "2-digit" });
const utcDay = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
const wall = (ms: number, zone: string) => ms + zoneOffset(ms, zone) * 60_000;
const names = new Map<string, Intl.DateTimeFormat>();

/** "8:00 a.m." in that zone. */
export const clockIn = (ms: number, zone: string) => utcClock.format(wall(ms, zone));
/** "Fri, Dec 19" in that zone. */
export const dayIn = (ms: number, zone: string) => utcDay.format(wall(ms, zone));
/** "PT", "ET", "CT", "MT", "AT" (Saskatchewan: "CST"). */
export function zoneAbbr(ms: number, zone: string) {
  let f = names.get(zone);
  if (!f) names.set(zone, (f = new Intl.DateTimeFormat("en-CA", { timeZone: zone, timeZoneName: "shortGeneric" })));
  return f.formatToParts(ms).find((p) => p.type === "timeZoneName")?.value ?? "";
}
/** The date in that zone ("2026-12-19"). */
export const dateIn = (ms: number, zone: string) => wallAt(ms, zone).date;

/** "32 min", "1 h 37 min" */
export const duration = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`);

/** Long trips in days: "3 d 22 h 5 min" (a day is 24 h of real time). */
export const longDuration = (minutes: number) => (minutes < 1440 ? duration(minutes) : `${Math.floor(minutes / 1440)} d ${duration(minutes % 1440)}`.replace(/ 0 min$/, ""));

export { TRANSIT_DISCLAIMER, TRANSIT_LEGEND } from "./transitServices";
