"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { config } from "@/config";
import { loadAirports, nearestAirport } from "./airports";
import { readStored, updateStored, useStored } from "./store";
import { accessToken } from "./sync";
import { activeTrips, citySegments, currentSegment, HOME as TRIP_HOME, samePlace, tripPhase, type Place, type Trip } from "./trips";
import type { WeatherResponse } from "./weatherModel";

/*
 * Client side of the weather widget: a shared cache of /api/weather responses (so the card, the
 * list and the detail don't fetch the same city twice), saved cities in the synced "weatherCities"
 * key, and opt-in current location (asked for only when chosen; remembered per device).
 */

// ---------- forecast cache ----------

/** How long a response is used before fetching again (the server caches 10–15 min too). */
const FRESH_MS = 10 * 60_000;
const RETRY_MS = 60_000;

interface Entry {
  data: WeatherResponse | null;
  error: boolean;
  at: number;
}
const cache = new Map<string, Entry>();
const inFlight = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export interface Coords {
  latitude: number;
  longitude: number;
}
const cacheKey = (c: Coords) => `${c.latitude.toFixed(2)},${c.longitude.toFixed(2)}`;

async function load(key: string, c: Coords) {
  if (inFlight.has(key)) return;
  inFlight.add(key);
  try {
    const token = await accessToken();
    const params = new URLSearchParams({ lat: c.latitude.toFixed(2), lon: c.longitude.toFixed(2) });
    const res = await fetch(`/api/weather?${params}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new Error(`Weather failed (${res.status})`);
    cache.set(key, { data: (await res.json()) as WeatherResponse, error: false, at: Date.now() });
  } catch {
    const prev = cache.get(key);
    cache.set(key, { data: prev?.data ?? null, error: true, at: Date.now() });
  } finally {
    inFlight.delete(key);
    emit();
  }
}

function refresh(key: string, c: Coords) {
  const e = cache.get(key);
  if (!e || Date.now() - e.at > (e.error ? RETRY_MS : FRESH_MS)) load(key, c);
}

/** Weather for a place: kept fresh every 10 minutes while shown. `data` is null until loaded. */
export function useWeather(coords: Coords | null | undefined) {
  const key = coords ? cacheKey(coords) : null;
  const entry = useSyncExternalStore(
    subscribe,
    () => (key ? cache.get(key) : undefined),
    () => undefined,
  );
  const lat = coords?.latitude;
  const lon = coords?.longitude;
  useEffect(() => {
    if (!key || lat === undefined || lon === undefined) return;
    const c = { latitude: lat, longitude: lon };
    const check = () => document.visibilityState === "visible" && refresh(key, c);
    check();
    const id = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [key, lat, lon]);
  return { data: entry?.data ?? null, error: !!entry?.error && !entry.data };
}

// ---------- saved cities ----------

export interface WeatherCity {
  id: string;
  name: string;
  region?: string;
  country?: string;
  latitude: number;
  longitude: number;
  /** IANA zone (Open-Meteo geocoding). */
  timezone?: string;
}

const CITIES = "weatherCities";

export function useWeatherCities() {
  const [stored] = useStored<WeatherCity[]>(CITIES);
  const cities = Array.isArray(stored) ? stored : [];
  const add = useCallback((p: Place) => {
    const city: WeatherCity = {
      id: crypto.randomUUID(),
      name: p.name,
      region: p.region,
      country: p.country,
      latitude: p.latitude,
      longitude: p.longitude,
      timezone: p.timezone,
    };
    const list = readStored<WeatherCity[]>(CITIES) ?? [];
    const existing = list.find((c) => samePlace(c, p));
    if (existing) return existing.id;
    updateStored<WeatherCity[]>(CITIES, (v) => [...(v ?? []), city]);
    return city.id;
  }, []);
  const remove = useCallback((id: string) => {
    const list = readStored<WeatherCity[]>(CITIES) ?? [];
    const index = list.findIndex((c) => c.id === id);
    if (index < 0) return null;
    updateStored<WeatherCity[]>(CITIES, (v) => (v ?? []).filter((c) => c.id !== id));
    return { city: list[index], index };
  }, []);
  const restore = useCallback((city: WeatherCity, index: number) => {
    updateStored<WeatherCity[]>(CITIES, (v) => {
      const list = (v ?? []).filter((c) => c.id !== city.id);
      list.splice(Math.min(index, list.length), 0, city);
      return list;
    });
  }, []);
  return { cities, add, remove, restore };
}

// ---------- current location (opt-in, per device) ----------

const LOCATION_KEY = "lifehq-weather-location"; // not "lifehq:": stays on this device, never synced
const readOptIn = () => {
  try {
    return localStorage.getItem(LOCATION_KEY) === "on";
  } catch {
    return false;
  }
};
const writeOptIn = (on: boolean) => {
  try {
    if (on) localStorage.setItem(LOCATION_KEY, "on");
    else localStorage.removeItem(LOCATION_KEY);
  } catch {}
  optInListeners.forEach((l) => l());
};
const optInListeners = new Set<() => void>();
const subscribeOptIn = (l: () => void) => {
  optInListeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    optInListeners.delete(l);
    window.removeEventListener("storage", l);
  };
};

export type LocationStatus = "off" | "locating" | "on" | "denied" | "unavailable";

interface Located {
  coords: Coords;
  /** Nearest airport's city: a name without sending the position anywhere. */
  near?: string;
  at: number;
}
interface LocState {
  located: Located | null;
  locating: boolean;
  error: "denied" | "unavailable" | null;
}
let loc: LocState = { located: null, locating: false, error: null };
const locListeners = new Set<() => void>();
const subscribeLoc = (l: () => void) => {
  locListeners.add(l);
  return () => locListeners.delete(l);
};
const getLoc = () => loc;
const setLoc = (patch: Partial<LocState>) => {
  loc = { ...loc, ...patch };
  locListeners.forEach((l) => l());
};

const LOCATION_FRESH_MS = 15 * 60_000;

function locate(force = false) {
  if (loc.locating || (!force && loc.located && Date.now() - loc.located.at < LOCATION_FRESH_MS)) return;
  if (!("geolocation" in navigator)) return setLoc({ error: "unavailable" });
  setLoc({ locating: true });
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      const located: Located = { coords, at: Date.now(), near: loc.located?.near };
      setLoc({ located, locating: false, error: null });
      const near = nearestAirport(await loadAirports(), coords.latitude, coords.longitude)?.city;
      if (loc.located === located) setLoc({ located: { ...located, near } });
    },
    (err) => setLoc({ locating: false, error: err.code === err.PERMISSION_DENIED ? "denied" : "unavailable" }),
    { maximumAge: 10 * 60_000, timeout: 15_000 },
  );
}

/** Current location, only after opting in (`enable`). Until then, and if it fails, `coords` is null. */
export function useCurrentLocation() {
  const optedIn = useSyncExternalStore(subscribeOptIn, readOptIn, () => false);
  const state = useSyncExternalStore(subscribeLoc, getLoc, getLoc);
  useEffect(() => {
    if (!optedIn) return;
    locate();
    const onVisible = () => document.visibilityState === "visible" && locate();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [optedIn]);
  const status: LocationStatus = !optedIn
    ? "off"
    : state.located
      ? "on"
      : state.locating
        ? "locating"
        : (state.error ?? "locating");
  return {
    status,
    coords: optedIn ? (state.located?.coords ?? null) : null,
    near: state.located?.near,
    enable: () => {
      writeOptIn(true);
      locate(true);
    },
    disable: () => writeOptIn(false),
  };
}

// ---------- what the widget shows ----------

export type EntryKind = "location" | "home" | "trip" | "saved";

export interface WeatherEntry {
  id: string;
  kind: EntryKind;
  name: string;
  /** Second line: "My Location", "Trip city", region/country. */
  detail?: string;
  coords: Coords;
  timezone?: string;
  /** The saved city behind this entry (it can be removed). */
  savedId?: string;
}

const HOME_PLACE: Place = { ...TRIP_HOME, timezone: config.home.timezone, region: "Home" };

/** Today's city on a current trip (connections skipped), if any. */
export function tripCity(trips: Trip[], today: string): Place | null {
  const trip = activeTrips(trips, today).find((t) => tripPhase(t, today) === "current");
  if (!trip) return null;
  const segments = citySegments(trip, TRIP_HOME);
  return segments.length ? segments[currentSegment(segments, today)].place : null;
}

const regionOf = (c: { region?: string; country?: string }) => [c.region, c.country].filter(Boolean).join(", ") || undefined;

/**
 * Current location (or Home when it's off or unavailable), then today's trip city (even if not
 * saved), then saved cities A–Z. A saved city that's also the trip city shows once, as the trip city.
 */
export function weatherEntries(opts: {
  location: { coords: Coords | null; near?: string };
  trip: Place | null;
  saved: WeatherCity[];
}): WeatherEntry[] {
  const { location, trip, saved } = opts;
  const out: WeatherEntry[] = [];
  if (location.coords) {
    out.push({ id: "location", kind: "location", name: location.near ?? "My Location", detail: "My Location", coords: location.coords });
  } else {
    out.push({ id: "home", kind: "home", name: HOME_PLACE.name, detail: "Home", coords: HOME_PLACE, timezone: HOME_PLACE.timezone });
  }
  const tripSaved = trip ? saved.find((c) => samePlace(c, trip)) : undefined;
  if (trip) {
    out.push({
      id: `trip:${trip.name}:${trip.latitude.toFixed(2)}`,
      kind: "trip",
      name: trip.name,
      detail: "Trip city",
      coords: trip,
      timezone: trip.timezone,
      savedId: tripSaved?.id,
    });
  }
  const rest = saved
    .filter((c) => c !== tripSaved)
    .sort((a, b) => a.name.localeCompare(b.name) || (regionOf(a) ?? "").localeCompare(regionOf(b) ?? ""));
  for (const c of rest) {
    out.push({ id: c.id, kind: "saved", name: c.name, detail: regionOf(c), coords: c, timezone: c.timezone, savedId: c.id });
  }
  return out;
}

/** The entries list for the current state (location, trips, saved cities). */
export function useWeatherEntries(trips: Trip[], today: string | null) {
  const location = useCurrentLocation();
  const { cities, add, remove, restore } = useWeatherCities();
  const trip = today ? tripCity(trips, today) : null;
  const entries = weatherEntries({ location, trip, saved: cities });
  return { entries, location, add, remove, restore };
}

export { HOME_PLACE };
