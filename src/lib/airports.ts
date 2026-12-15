"use client";

import { useEffect, useState } from "react";
import { config } from "@/config";
import { readStored, updateStored, useStored, useSyncState } from "./store";
import { sortStops, type Place, type Stop, type Trip } from "./trips";

/*
 * Airports from OurAirports (public domain), trimmed by scripts/build-airports.mjs to those with an IATA
 * code and scheduled service. The list is its own chunk, loaded the first time it's needed.
 */

export interface Airport {
  iata: string;
  name: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  large: boolean;
  /** IANA time zone, e.g. "America/Toronto". */
  tz: string;
}

type Row = [string, string, string, string, number, number, number, string];

let loading: Promise<Airport[]> | null = null;
export function loadAirports(): Promise<Airport[]> {
  loading ??= import("@/data/airports.json")
    .then((m) =>
      (m.default as Row[]).map(([iata, name, city, country, lat, lon, large, tz]) => ({ iata, name, city, country, lat, lon, large: !!large, tz })),
    )
    .catch((e) => {
      loading = null; // try again next time
      throw e;
    });
  return loading;
}

/** The airport list once loaded; starts loading when `load` is true. */
export function useAirports(load = true): Airport[] | null {
  const [list, setList] = useState<Airport[] | null>(null);
  useEffect(() => {
    if (!load || list) return;
    let live = true;
    loadAirports()
      .then((l) => live && setList(l))
      .catch((e) => console.warn("Airport list failed to load:", e));
    return () => {
      live = false;
    };
  }, [load, list]);
  return list;
}

const fold = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Matches for a typed code, city or airport name: exact code first, then city, then airport name. */
export function searchAirports(list: Airport[], query: string, limit = 8): Airport[] {
  const q = fold(query.trim());
  if (!q) return [];
  const words = (v: string) => fold(v).split(/[^a-z0-9]+/);
  const rank = (a: Airport) => {
    if (q.length === 3 && a.iata.toLowerCase() === q) return 0;
    const city = fold(a.city);
    if (city === q) return 1;
    if (city.startsWith(q)) return 2;
    if (words(a.city).some((w) => w.startsWith(q))) return 3;
    const name = fold(a.name);
    if (name.startsWith(q) || words(a.name).some((w) => w.startsWith(q))) return 4;
    if (name.includes(q) || city.includes(q)) return 5;
    return -1;
  };
  return list
    .map((a) => ({ a, r: rank(a) }))
    .filter((x) => x.r >= 0)
    .sort((x, y) => x.r - y.r || Number(y.a.large) - Number(x.a.large)) // stable: list order breaks ties
    .slice(0, limit)
    .map((x) => x.a);
}

export const findAirport = (list: Airport[], code: string) => list.find((a) => a.iata === code.toUpperCase());

/** The nearest airport to a point (great-circle distance). */
export function nearestAirport(list: Airport[], lat: number, lon: number): Airport | undefined {
  const rad = Math.PI / 180;
  const dist = (a: Airport) => {
    const dLat = (a.lat - lat) * rad;
    const dLon = (a.lon - lon) * rad;
    return Math.sin(dLat / 2) ** 2 + Math.cos(lat * rad) * Math.cos(a.lat * rad) * Math.sin(dLon / 2) ** 2;
  };
  let best: Airport | undefined;
  for (const a of list) if (!best || dist(a) < dist(best)) best = a;
  return best;
}

/** The place a flight stores: the airport's city (weather, photos) plus its code and name. */
export const airportPlace = (a: Airport): Place => ({
  name: a.city,
  country: a.country,
  latitude: a.lat,
  longitude: a.lon,
  timezone: a.tz,
  iata: a.iata,
  airport: a.name,
});

/** "YYZ · Toronto Pearson" */
export const airportLabel = (p: Place) => [p.iata, p.airport].filter(Boolean).join(" · ");

/** One side of a flight whose code and city didn't come from the picker (old or imported data). */
const unverified = (code: string | undefined, place: Place | null | undefined) => !!(code || place) && (!place?.iata || place.iata !== code);

/** Flights with an airport the app couldn't match (shown with a "pick the airport" flag). */
export const unmatchedAirports = (s: Stop) =>
  s.type === "flight" ? { from: unverified(s.from, s.fromPlace), to: unverified(s.to, s.place) } : { from: false, to: false };

/** The last flight's arrival airport, for prefilling the next flight's From. */
export function lastArrival(trip: Trip): Place | null {
  const flights = sortStops(trip.stops).filter((s) => s.type === "flight" && s.place?.iata && s.place.iata === s.to);
  return flights.at(-1)?.place ?? null;
}

/** Fills in airport, city, country and coordinates for flights whose stored code is a known airport. */
function matchStoredCodes(trips: Trip[], list: Airport[]): Trip[] | null {
  let changed = false;
  const fix = (code: string | undefined, place: Place | null | undefined) => {
    if (!code || !unverified(code, place)) return place;
    const a = findAirport(list, code);
    if (!a) return place; // unknown code: left as is, flagged in the UI
    changed = true;
    return airportPlace(a);
  };
  const next = trips.map((t) => ({
    ...t,
    stops: t.stops.map((s) => (s.type === "flight" ? { ...s, fromPlace: fix(s.from, s.fromPlace), place: fix(s.to, s.place) ?? null } : s)),
  }));
  return changed ? next : null;
}

/**
 * Keeps saved flights consistent with the airport list: a flight with a known code but a typed (or
 * imported) city gets the airport's city and coordinates. Runs after the first sync pull.
 */
export function useAirportMatching() {
  const [trips] = useStored<Trip[]>("trips");
  const { ready } = useSyncState();
  const pending = !!trips?.some((t) => t.stops.some((s) => s.type === "flight" && ((s.from && unverified(s.from, s.fromPlace)) || (s.to && unverified(s.to, s.place)))));
  useEffect(() => {
    if (!ready || !pending) return;
    let live = true;
    loadAirports()
      .then((list) => {
        if (!live) return;
        const latest = readStored<Trip[]>("trips");
        if (latest && matchStoredCodes(latest, list)) updateStored<Trip[]>("trips", (v) => (v && matchStoredCodes(v, list)) || v);
      })
      .catch((e) => console.warn("Airport matching skipped:", e));
    return () => {
      live = false;
    };
  }, [ready, pending, trips]);
}

/**
 * Home airports (synced setting, a list of airport places): trips start and end at these, and the
 * first is a new trip's default From. Until set: an earlier single "homeAirport", then config's codes.
 */
export function useHomeAirports() {
  const [list, save] = useStored<Place[]>("homeAirports");
  const [legacy] = useStored<Place>("homeAirport");
  const codes = list
    ? list.map((p) => p.iata!).filter(Boolean)
    : [...new Set([legacy?.iata, ...config.homeAirports].filter((c): c is string => !!c))];
  return { codes, places: list, save: (places: Place[]) => save(places) };
}
