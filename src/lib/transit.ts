"use client";

import { createRemote } from "./remote";
import { useStored } from "./store";
import { TRANSIT_ZONE, wallAt, type Departure, type Ride, type TripDetail } from "./transitModel";
import type { TransitNetwork, TransitNetworkStation } from "./transitTypes";

/*
 * Client side of the Transit widget: the network (stations, lines), departures, trips and trips
 * between two stations from /api/transit, and the synced settings (home station, default view,
 * favourite trips). Times are scheduled (from the published timetable), never live. Nearest station
 * is worked out here, on the device: the position is never sent anywhere.
 */

const networkRemote = createRemote<TransitNetwork>({ freshMs: 6 * 3_600_000 });
const departuresRemote = createRemote<{ departures: Departure[]; stale: string[] }>({ freshMs: 30 * 60_000 });
const tripRemote = createRemote<TripDetail>({ freshMs: 6 * 3_600_000 });
const ridesRemote = createRemote<{ rides: Ride[]; stale: string[] }>({ freshMs: 30 * 60_000 });

/** Today's date in Toronto (the schedule's zone), whatever the device's zone. */
export const transitToday = (now: Date) => wallAt(now.getTime(), TRANSIT_ZONE).date;

export function useNetwork(today: string | null) {
  return networkRemote.use(today ? `/api/transit/network?today=${today}` : null);
}

export function useDepartures(station: string | null, date: string | null) {
  return departuresRemote.use(station && date ? `/api/transit/departures?station=${encodeURIComponent(station)}&date=${date}` : null);
}

export function useTrip(ref: { agency: string; trip: string; service: string } | null) {
  return tripRemote.use(ref ? `/api/transit/trip?agency=${ref.agency}&trip=${encodeURIComponent(ref.trip)}&service=${ref.service}` : null);
}

export function useRides(from: string | null, to: string | null, date: string | null) {
  return ridesRemote.use(from && to && date && from !== to ? `/api/transit/between?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&date=${date}` : null);
}

// ---------- settings (synced "transit" key) ----------

export interface FavoriteTrip {
  from: string;
  to: string;
}
/** "home", "nearest" or a favourite trip's id ("from>to"). */
export type TransitView = string;
export interface TransitSettings {
  home?: string;
  view?: TransitView;
  favorites?: FavoriteTrip[];
}

export const favId = (f: FavoriteTrip) => `${f.from}>${f.to}`;
const KEY = "transit";

export function useTransitSettings() {
  const [stored, setStored] = useStored<TransitSettings>(KEY);
  const settings: TransitSettings = stored && typeof stored === "object" ? stored : {};
  const favorites = Array.isArray(settings.favorites) ? settings.favorites.filter((f) => f && f.from && f.to && f.from !== f.to) : [];
  const save = (patch: Partial<TransitSettings>) => setStored({ ...settings, ...patch });
  return {
    home: settings.home ?? null,
    view: settings.view ?? "home",
    favorites,
    setHome: (home: string | null) => save({ home: home ?? undefined }),
    setView: (view: TransitView) => save({ view }),
    isFavorite: (f: FavoriteTrip) => favorites.some((x) => favId(x) === favId(f)),
    addFavorite: (f: FavoriteTrip) => (favorites.some((x) => favId(x) === favId(f)) ? undefined : save({ favorites: [...favorites, f] })),
    removeFavorite: (f: FavoriteTrip) =>
      save({ favorites: favorites.filter((x) => favId(x) !== favId(f)), ...(settings.view === favId(f) && { view: "home" }) }),
  };
}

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

/** "32 min", "1 h 37 min" */
export const duration = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`);

/** The Access and Use Agreement's required legend (Section 3) and disclaimer (Section 5), verbatim. */
export const TRANSIT_LEGEND =
  "Data used in this product or service is provided with the permission of Metrolinx. Metrolinx makes no representations or warranties of any kind, express or implied, with respect to the Data and assumes no responsibility for the accuracy or currency of the data used in this product or service.";
export const TRANSIT_DISCLAIMER =
  "The Data is provided on an “as is” and “as available” basis. You acknowledge that the Data provided may not be cleansed, completed or reconciled to ensure its accuracy and that any use, reproduction or redistribution of the Data shall be at your own risk. Metrolinx makes no representations or warranties of any kind, express or implied, with respect to the Data and hereby disclaims all warranties, express or implied, including but not limited to implied warranties of merchantability, fitness for a particular purpose, accuracy and non-infringement.";
