"use client";

import { config } from "@/config";
import { useMemo } from "react";
import { useStored } from "./store";
import { daysBetween } from "./useNow";

/*
 * Trips: data model, storage and the date logic the card, focus view and weather share.
 * Everything below useTrips() is pure so it can move to a server job or React Native later.
 *
 * Times are local wall-clock at the stop, as typed: "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm".
 * They compare as plain strings, which is right for day-level logic across time zones.
 */

export type StopType = "flight" | "stay" | "activity";

export interface Place {
  name: string;
  region?: string;
  country?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  /** Set when the place came from the airport picker: its IATA code and airport name. */
  iata?: string;
  airport?: string;
}

export interface Contact {
  name: string;
  phone: string;
  /** e.g. "WhatsApp" (adds a WhatsApp link). */
  note?: string;
}

export interface Stop {
  id: string;
  type: StopType;
  title: string;
  /** Flights: departure. "" = not scheduled yet. */
  start: string;
  /** Flights: arrival. Stays: check-out. */
  end?: string;
  /** UTC offset of start/end, e.g. "-05:00", when known (imported flights). */
  startOffset?: string;
  endOffset?: string;
  notes?: string;
  /** The stop's city. Flights: the arrival city. */
  place: Place | null;
  address?: string;
  contacts?: Contact[];
  /** Flights only. */
  from?: string;
  to?: string;
  fromPlace?: Place | null;
  fromTerminal?: string;
  toTerminal?: string;
  flightNumber?: string;
  airline?: string;
  trackerUrl?: string;
  /** Imported flights (Flighty): the source's flight id, also the stop id, so re-imports update in place. */
  externalId?: string;
  fromGate?: string;
  toGate?: string;
  /** Actual gate departure / arrival (local wall time, same zones as start / end). */
  actualStart?: string;
  actualEnd?: string;
  aircraft?: string;
  tail?: string;
  seat?: string;
  cabin?: string;
  /** Booking reference. Private: hidden until revealed, never exported unless chosen. */
  pnr?: string;
}

/** Flight fields that only come from imports; the stop form keeps them as they are. */
export const IMPORTED_FLIGHT_FIELDS = [
  "externalId",
  "fromGate",
  "toGate",
  "actualStart",
  "actualEnd",
  "aircraft",
  "tail",
  "seat",
  "cabin",
  "pnr",
] as const satisfies readonly (keyof Stop)[];

export interface Trip {
  id: string;
  title: string;
  stops: Stop[];
}

// ---------- storage ----------

/** The single-trip shape stored under "trip" before multiple trips existed. */
interface LegacyTrip {
  title: string;
  legs: { date: string; title: string }[];
}

/** Old legs become activity stops without a city (add one to get weather). */
export function migrateLegacy(old: LegacyTrip): Trip[] {
  return [
    {
      id: "legacy",
      title: old.title,
      stops: (old.legs ?? []).map((leg, i) => ({
        id: `legacy-${i}`,
        type: "activity",
        title: leg.title,
        start: leg.date ?? "",
        place: null,
      })),
    },
  ];
}

/**
 * All trips. Data saved before multiple trips is read through migrateLegacy until the first
 * edit writes "trips"; the old "trip" key is left untouched as a backup.
 */
export function useTrips() {
  const [stored, save] = useStored<Trip[]>("trips");
  const [legacy] = useStored<LegacyTrip>("trip");
  const trips = useMemo(() => stored ?? (legacy ? migrateLegacy(legacy) : []), [stored, legacy]);

  const saveTrip = (trip: Trip) =>
    save(trips.some((t) => t.id === trip.id) ? trips.map((t) => (t.id === trip.id ? trip : t)) : [...trips, trip]);
  const deleteTrip = (id: string) => save(trips.filter((t) => t.id !== id));
  /** Undo a delete: put the trip back where it was (order decides which undated trip the card shows). */
  const restoreTrip = (trip: Trip, index: number) => {
    const rest = trips.filter((t) => t.id !== trip.id);
    save([...rest.slice(0, index), trip, ...rest.slice(index)]);
  };
  const saveStop = (tripId: string, stop: Stop) => {
    const trip = trips.find((t) => t.id === tripId);
    if (!trip) return;
    const exists = trip.stops.some((s) => s.id === stop.id);
    saveTrip({ ...trip, stops: exists ? trip.stops.map((s) => (s.id === stop.id ? stop : s)) : [...trip.stops, stop] });
  };
  const deleteStop = (tripId: string, stopId: string) => {
    const trip = trips.find((t) => t.id === tripId);
    if (trip) saveTrip({ ...trip, stops: trip.stops.filter((s) => s.id !== stopId) });
  };

  return { trips, saveTrip, deleteTrip, restoreTrip, saveStop, deleteStop };
}

export const newId = () => crypto.randomUUID();

// ---------- dates ----------

export const datePart = (s: string) => s.slice(0, 10);
export const timePart = (s: string) => (s.length > 10 ? s.slice(11, 16) : "");

// Date-only stops (e.g. a stay's check-in) sort after timed ones on the same day ("~" > any digit).
const sortKey = (s: Stop) => (!s.start ? "9999" : s.start.length === 10 ? `${s.start}T~` : s.start);
// Plain code-point comparison: localeCompare would sort "~" before digits.
const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export const sortStops = (stops: Stop[]) => [...stops].sort((a, b) => byKey(sortKey(a), sortKey(b)));

/** The moment a stop time happens: exact when its UTC offset is known, else in this device's zone. */
export function instant(wall: string, offset?: string): number {
  const t = wall.length === 10 ? `${wall}T23:59` : wall;
  return Date.parse(offset ? `${t}:00${offset}` : t);
}

const lastDay = (s: Stop) => datePart(s.end && s.end > s.start ? s.end : s.start);

/** First and last day of a trip, or null when nothing is dated yet. */
export function tripDates(trip: Trip): { start: string; end: string } | null {
  const dated = trip.stops.filter((s) => s.start);
  if (!dated.length) return null;
  return {
    start: dated.map((s) => datePart(s.start)).sort()[0],
    end: dated.map(lastDay).sort().at(-1)!,
  };
}

export type TripPhase = "upcoming" | "current" | "past" | "unscheduled";

export function tripPhase(trip: Trip, today: string): TripPhase {
  const d = tripDates(trip);
  if (!d) return "unscheduled";
  if (today < d.start) return "upcoming";
  if (today > d.end) return "past";
  return "current";
}

/** The trip the card shows: the current one, else the next, else the newest undated one. */
export function pickTrip(trips: Trip[], today: string): Trip | null {
  const byStart = (phase: TripPhase) =>
    trips
      .filter((t) => tripPhase(t, today) === phase)
      .sort((a, b) => tripDates(a)!.start.localeCompare(tripDates(b)!.start))[0];
  return (
    byStart("current") ??
    byStart("upcoming") ??
    trips.filter((t) => tripPhase(t, today) === "unscheduled").at(-1) ??
    null
  );
}

/** "3 days to go", "Day 2 of 9", or null. */
export function countdown(trip: Trip, today: string): string | null {
  const d = tripDates(trip);
  if (!d) return null;
  if (today < d.start) {
    const n = daysBetween(today, d.start);
    return `${n} ${n === 1 ? "day" : "days"} to go`;
  }
  if (today <= d.end) return `Day ${daysBetween(d.start, today) + 1} of ${daysBetween(d.start, d.end) + 1}`;
  return null;
}

export interface TripSection {
  id: "now" | "upcoming" | "unscheduled" | "past";
  title: string;
  trips: Trip[];
}

/** Trips for the list: Now and Upcoming soonest first, then undated, then Past most recent first. Empty sections are left out. */
export function tripSections(trips: Trip[], today: string): TripSection[] {
  const of = (phase: TripPhase) => trips.filter((t) => tripPhase(t, today) === phase);
  const start = (t: Trip) => tripDates(t)!.start;
  const end = (t: Trip) => tripDates(t)!.end;
  const sections: TripSection[] = [
    { id: "now", title: "Now", trips: of("current").sort((a, b) => byKey(start(a), start(b))) },
    { id: "upcoming", title: "Upcoming", trips: of("upcoming").sort((a, b) => byKey(start(a), start(b))) },
    { id: "unscheduled", title: "No dates yet", trips: of("unscheduled") },
    { id: "past", title: "Past", trips: of("past").sort((a, b) => byKey(end(b), end(a))) },
  ];
  return sections.filter((s) => s.trips.length);
}

/**
 * "YYZ → SJO → PTY → MBJ": the flights' airports in order (code, else city). A trip without
 * flights lists its stops' cities instead. Repeats in a row are merged.
 */
export function routeSummary(trip: Trip): string {
  const stops = sortStops(trip.stops);
  const flights = stops.filter((s) => s.type === "flight");
  const points = flights.length
    ? flights.flatMap((f) => [f.from || f.fromPlace?.name, f.to || f.place?.name])
    : stops.map((s) => s.place?.name);
  return points
    .filter((p): p is string => !!p)
    .filter((p, i, all) => i === 0 || p !== all[i - 1])
    .join(" → ");
}

/** The next flight that hasn't landed yet (a date-only flight counts until the end of its day). */
export function nextFlight(trip: Trip, now: Date): Stop | undefined {
  const landed = (s: Stop) => (s.end ? instant(s.end, s.endOffset) : instant(s.start, s.startOffset));
  return sortStops(trip.stops).find((s) => s.type === "flight" && s.start && landed(s) >= now.getTime());
}

/** Same city: same name, or within ~30 km (an airport and its city count as one). */
export const samePlace = (a: Place, b: Place) =>
  a.name === b.name || (Math.abs(a.latitude - b.latitude) < 0.3 && Math.abs(a.longitude - b.longitude) < 0.3);

/** Where the trip is today: the latest stop with a city that covers today, else the last one before today. */
export function stopToday(trip: Trip, today: string): Stop | undefined {
  const placed = sortStops(trip.stops).filter((s) => s.start && s.place);
  const covering = placed.filter((s) => datePart(s.start) <= today && today <= lastDay(s));
  return covering.at(-1) ?? placed.filter((s) => datePart(s.start) <= today).at(-1);
}

/** The city a trip's photo shows: where it is today while it runs, else its first destination. */
export function destinationPlace(trip: Trip, today: string): Place | null {
  if (tripPhase(trip, today) === "current") {
    const here = stopToday(trip, today)?.place;
    if (here) return here;
  }
  return sortStops(trip.stops).find((s) => s.place)?.place ?? null;
}

export interface CitySegment {
  place: Place;
  /** First and last day in this city (YYYY-MM-DD): arrival to the day of the next leg out. */
  start: string;
  end: string;
  /** The flight into this city, if any. */
  flight?: Stop;
}

/** Shorter than this between landing and the next flight out of the same city = a connection. */
const CONNECTION_MS = 12 * 3_600_000;

/** A flight whose city is only a connection: the next stop is a flight out of there within 12 hours. */
export function isConnection(flight: Stop, next: Stop | undefined): boolean {
  if (flight.type !== "flight" || next?.type !== "flight" || !flight.place || !next.fromPlace || !next.start) return false;
  if (!samePlace(flight.place, next.fromPlace)) return false;
  const landed = instant(flight.end || flight.start, flight.end ? flight.endOffset : flight.startOffset);
  const leaves = instant(next.start, next.startOffset);
  return leaves >= landed - 3_600_000 && leaves - landed < CONNECTION_MS;
}

/**
 * The trip as a run of cities in order (a flight belongs to the city it lands in). Consecutive stops
 * in the same city merge. Left out: connections, `home` (e.g. the flight back), and a return to the
 * city the trip started from.
 */
export function citySegments(trip: Trip, home?: Place): CitySegment[] {
  const segments: CitySegment[] = [];
  const stops = sortStops(trip.stops).filter((s) => s.place && s.start);
  stops.forEach((s, i) => {
    const place = s.place!;
    const last = segments.at(-1);
    if (last && samePlace(last.place, place)) {
      if (lastDay(s) > last.end) last.end = lastDay(s);
      if (s.type === "flight" && !last.flight) last.flight = s;
      return;
    }
    if (last && datePart(s.start) > last.end) last.end = datePart(s.start); // there until the next leg leaves
    if (isConnection(s, stops[i + 1])) return;
    // A flight's city starts the day it lands (an overnight flight arrives the next day).
    const arrive = s.type === "flight" ? lastDay(s) : datePart(s.start);
    segments.push({ place, start: arrive, end: lastDay(s), ...(s.type === "flight" && { flight: s }) });
  });
  const origin = stops[0]?.type === "flight" ? stops[0].fromPlace : null;
  return segments.filter(
    (g, i) => !(home && samePlace(g.place, home)) && !(origin && i === segments.length - 1 && i > 0 && samePlace(g.place, origin)),
  );
}

/** The segment to show first: where the trip is today, else the next one, else the first. */
export function currentSegment(segments: CitySegment[], today: string): number {
  const here = segments.findLastIndex((g) => g.start <= today && today <= g.end);
  if (here >= 0) return here;
  const next = segments.findIndex((g) => g.start > today);
  return next >= 0 ? next : 0;
}

/** Home (config), left out of a trip's cities: the flight back isn't a destination. */
export const HOME: Place = { name: config.home.city, latitude: config.home.latitude, longitude: config.home.longitude };

/** Trips happening now or coming up, soonest first. */
export function activeTrips(trips: Trip[], today: string): Trip[] {
  return tripSections(trips, today)
    .filter((s) => s.id === "now" || s.id === "upcoming")
    .flatMap((s) => s.trips);
}

/** A trip's headline city: where it is today, else the next city, else its first place. */
export function mainPlace(trip: Trip, today: string): Place | null {
  const segments = citySegments(trip, HOME);
  return segments.length ? segments[currentSegment(segments, today)].place : destinationPlace(trip, today);
}

/** "Dec 12 – Dec 14" (no weekdays). */
export function shortRange(start: string, end: string) {
  const day = (k: string) => formatDay(k, { weekday: undefined });
  return start === end ? day(start) : `${day(start)} – ${day(end)}`;
}

/** The next stop after today that's in a different city. */
export function nextCityStop(trip: Trip, today: string, here: Place): Stop | undefined {
  return sortStops(trip.stops).find((s) => s.place && s.start && datePart(s.start) > today && !samePlace(s.place, here));
}

export interface DayGroup {
  day: string; // YYYY-MM-DD, or "" for unscheduled
  stops: Stop[];
}

/** Itinerary grouped by start day, with unscheduled stops last. */
export function groupByDay(trip: Trip): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const stop of sortStops(trip.stops)) {
    const day = stop.start ? datePart(stop.start) : "";
    const last = groups.at(-1);
    if (last && last.day === day) last.stops.push(stop);
    else groups.push({ day, stops: [stop] });
  }
  return groups;
}

// ---------- formatting ----------

const toDate = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const formatDay = (key: string, opts: Intl.DateTimeFormatOptions = {}) =>
  toDate(key).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", ...opts });

export const formatTime = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" });
};

export function formatRange(start: string, end: string) {
  if (start === end) return formatDay(start);
  return `${formatDay(start)} – ${formatDay(end)}`;
}

export const placeLabel = (p: Place) => [p.name, p.country].filter(Boolean).join(", ");

/** "6:00 p.m. Toronto time" (falls back to the UTC offset when the city isn't known). */
export function localTime(wall: string, place?: Place | null, offset?: string) {
  const t = timePart(wall);
  if (!t) return "";
  const zone = place ? `${place.name} time` : offset ? `UTC${offset === "+00:00" ? "" : offset.replace(/^([+-])0?(\d+):00$/, "$1$2")}` : "";
  return [formatTime(t), zone].filter(Boolean).join(" ");
}

/** tel: link target (keeps + and digits). */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
/** wa.me link for contacts noted as WhatsApp, else null. */
export const whatsappHref = (c: Contact) => (/whatsapp/i.test(c.note ?? "") ? `https://wa.me/${c.phone.replace(/\D/g, "")}` : null);

/** "YYZ → SJO", or the title for non-flights. */
export const stopTitle = (s: Stop) =>
  s.title || (s.type === "flight" && (s.from || s.to) ? `${s.from || "?"} → ${s.to || "?"}` : "Untitled");
