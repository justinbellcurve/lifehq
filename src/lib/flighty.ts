import { airlineFromIcao, normalizeFlightNumber } from "./airlines";
import { airportPlace, findAirport, type Airport } from "./airports";
import { HOME, citySegments, datePart, instant, samePlace, type Stop, type Trip } from "./trips";
import { offsetAt } from "./tz";

/*
 * Flighty CSV export → flights → proposed trips. Runs entirely in the browser: the file is never sent
 * anywhere. Booking refs (PNR) are carried into the flights but never into messages or logs.
 */

export interface ImportedFlight {
  stop: Stop;
  /** "AC 1908 · Feb 10 · YYZ → MAD": for lists (never includes the booking ref). */
  label: string;
  dep: number;
  arr: number;
}

export interface FlightyParse {
  flights: ImportedFlight[];
  canceled: string[];
  /** Codes not in the airport list (those flights keep the code and are flagged). */
  unknownAirports: string[];
  /** Rows that couldn't be read (row number + reason, no row content). */
  problems: string[];
}

const REQUIRED = ["Date", "Airline", "Flight", "From", "To", "Flight Flighty ID"];

/** RFC 4180-ish CSV: quoted fields, doubled quotes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim()));
}

/** "2026-02-10T22:15:00" → "2026-02-10T22:15" (local wall time). */
const wall = (v: string | undefined) => {
  const m = v?.trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  return m ? `${m[1]}T${m[2]}` : "";
};
const dayLabel = (d: string) =>
  new Date(`${d}T12:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Parse a Flighty export. Throws (with a message safe to show) if it isn't one. */
export function parseFlighty(text: string, airports: Airport[]): FlightyParse {
  const [head, ...rows] = parseCsv(text);
  if (!head) throw new Error("The file is empty.");
  const col = Object.fromEntries(head.map((h, i) => [h.trim(), i]));
  const missing = REQUIRED.filter((k) => !(k in col));
  if (missing.length) throw new Error(`This doesn't look like a Flighty export (missing ${missing.join(", ")}).`);
  const get = (r: string[], k: string) => (k in col ? (r[col[k]] ?? "").trim() : "");

  const out: FlightyParse = { flights: [], canceled: [], unknownAirports: [], problems: [] };
  const unknown = new Set<string>();
  const seen = new Set<string>();
  rows.forEach((r, i) => {
    const rowNo = i + 2;
    const id = get(r, "Flight Flighty ID");
    const airline = airlineFromIcao(get(r, "Airline"));
    const flightNumber = normalizeFlightNumber(`${airline.code}${get(r, "Flight")}`);
    const from = get(r, "From").toUpperCase();
    const diverted = get(r, "Diverted To").toUpperCase();
    const scheduledTo = get(r, "To").toUpperCase();
    const to = diverted || scheduledTo;
    const date = get(r, "Date");
    const label = `${flightNumber} · ${/^\d{4}-\d{2}-\d{2}$/.test(date) ? dayLabel(date) : "no date"} · ${from} → ${to}`;
    if (/^(true|yes|1)$/i.test(get(r, "Canceled"))) return void out.canceled.push(label);
    if (!id) return void out.problems.push(`Row ${rowNo}: no Flighty ID.`);
    if (seen.has(id)) return void out.problems.push(`Row ${rowNo}: repeats an earlier flight.`);
    if (!from || !to) return void out.problems.push(`Row ${rowNo}: missing airport.`);
    seen.add(id);

    const fromA = findAirport(airports, from);
    const toA = findAirport(airports, to);
    if (!fromA) unknown.add(from);
    if (!toA) unknown.add(to);
    const start =
      wall(get(r, "Gate Departure (Scheduled)")) || wall(get(r, "Take off (Scheduled)")) || wall(get(r, "Gate Departure (Actual)")) || date;
    const end = wall(get(r, "Gate Arrival (Scheduled)")) || wall(get(r, "Landing (Scheduled)")) || wall(get(r, "Gate Arrival (Actual)"));
    if (!/^\d{4}-\d{2}-\d{2}/.test(start)) return void out.problems.push(`Row ${rowNo}: no date.`);
    const startOffset = offsetAt(start, fromA?.tz);
    const endOffset = end ? offsetAt(end, toA?.tz) : undefined;
    const opt = (v: string) => v || undefined;

    const stop: Stop = {
      id: `flighty-${id}`,
      externalId: id,
      type: "flight",
      title: "",
      start,
      end: end || undefined,
      startOffset,
      endOffset,
      from,
      to,
      fromPlace: fromA ? airportPlace(fromA) : null,
      place: toA ? airportPlace(toA) : null,
      flightNumber,
      airline: airline.name,
      fromTerminal: opt(get(r, "Dep Terminal")),
      toTerminal: opt(get(r, "Arr Terminal")),
      fromGate: opt(get(r, "Dep Gate")),
      toGate: opt(get(r, "Arr Gate")),
      actualStart: opt(wall(get(r, "Gate Departure (Actual)")) || wall(get(r, "Take off (Actual)"))),
      actualEnd: opt(wall(get(r, "Gate Arrival (Actual)")) || wall(get(r, "Landing (Actual)"))),
      aircraft: opt(get(r, "Aircraft Type Name")),
      tail: opt(get(r, "Tail Number")),
      seat: opt(get(r, "Seat")),
      cabin: opt(get(r, "Cabin Class")),
      pnr: opt(get(r, "PNR")),
      notes: opt([diverted && `Diverted to ${diverted} (scheduled for ${scheduledTo}).`, get(r, "Notes")].filter(Boolean).join("\n")),
    };
    const dep = instant(start, startOffset);
    const arr = end ? instant(end, endOffset) : dep;
    out.flights.push({ stop, label, dep, arr: Math.max(arr, dep) });
  });
  out.flights.sort((a, b) => a.dep - b.dep);
  out.unknownAirports = [...unknown].sort();
  return out;
}

const DAY = 86_400_000;
export const TRIP_GAP_DAYS = 7;

/** The next flight leaves from where the last one landed (same airport or city). */
const chained = (a: Stop, b: Stop) => a.to === b.from || (!!a.place && !!b.fromPlace && samePlace(a.place, b.fromPlace));

/**
 * Flights → trips: a trip starts when leaving a home airport and ends on landing at one. It also
 * starts when flights don't chain after a gap of 7+ days (ground travel or unlogged flights); a long
 * stay between chained flights (out to Dublin, back two weeks later) stays one trip.
 */
export function groupFlights(flights: ImportedFlight[], homeCodes: string[]): ImportedFlight[][] {
  const home = new Set(homeCodes);
  const groups: ImportedFlight[][] = [];
  let current: ImportedFlight[] | null = null;
  for (const f of flights) {
    const prev = current?.at(-1);
    if (!current || !prev || home.has(f.stop.from!) || (!chained(prev.stop, f.stop) && f.dep - prev.arr >= TRIP_GAP_DAYS * DAY)) {
      current = [];
      groups.push(current);
    }
    current.push(f);
    if (home.has(f.stop.to!)) current = null;
  }
  return groups;
}

/**
 * "Costa Rica · Panama · Jamaica" across countries, else the cities ("Madrid", "Vancouver · Calgary").
 * Destinations are the trip's cities without connections or home; a trip that starts away from home
 * (its way out wasn't logged) is named after where it starts.
 */
export function tripName(flights: ImportedFlight[], homeCodes: string[]): string {
  if (!flights.length) return "Trip";
  const home = new Set(homeCodes);
  const stops = flights.map((f) => f.stop);
  let places = citySegments({ id: "", title: "", stops }, HOME)
    .map((g) => g.place)
    .filter((p) => !p.iata || !home.has(p.iata));
  const first = stops[0];
  if (!places.length && first.fromPlace && !home.has(first.from!)) places = [first.fromPlace];
  if (!places.length) return `${first.from} → ${stops.at(-1)!.to}`;
  const cities = [...new Set(places.map((p) => p.name))];
  const countries = [...new Set(places.map((p) => p.country).filter((c): c is string => !!c))];
  const list = (xs: string[]) => (xs.length > 3 ? `${xs.slice(0, 3).join(" · ")} +${xs.length - 3}` : xs.join(" · "));
  if (countries.length > 1) return list(countries);
  return cities.length <= 3 ? cities.join(" · ") : (countries[0] ?? list(cities));
}

/** "YYZ → MAD → BCN → YYZ" (consecutive repeats merged; a ground leg shows as "MAD · BCN"). */
export function flightsRoute(flights: ImportedFlight[]): string {
  let out = "";
  let last = "";
  for (const { stop } of flights) {
    if (stop.from !== last) out += out ? ` · ${stop.from}` : stop.from;
    out += ` → ${stop.to}`;
    last = stop.to!;
  }
  return out;
}

/** How each imported flight relates to what's saved. */
export type FlightStatus =
  | { kind: "new" }
  /** Imported before (same Flighty ID): refreshed in place. */
  | { kind: "imported"; tripId: string }
  /** Matches a flight entered by hand (flight number + date): left alone. */
  | { kind: "manual"; tripId: string };

export function flightStatuses(flights: ImportedFlight[], trips: Trip[]): Map<string, FlightStatus> {
  const byId = new Map<string, string>();
  const byNumber = new Map<string, string>();
  for (const t of trips)
    for (const s of t.stops) {
      if (s.type !== "flight") continue;
      byId.set(s.id, t.id);
      if (!s.externalId && s.flightNumber && s.start) byNumber.set(`${normalizeFlightNumber(s.flightNumber)}|${datePart(s.start)}`, t.id);
    }
  return new Map<string, FlightStatus>(
    flights.map(({ stop }): [string, FlightStatus] => {
      const imported = byId.get(stop.id);
      if (imported) return [stop.id, { kind: "imported", tripId: imported }];
      const manual = byNumber.get(`${stop.flightNumber}|${datePart(stop.start)}`);
      return [stop.id, manual ? { kind: "manual", tripId: manual } : { kind: "new" }];
    }),
  );
}

export interface ImportGroup {
  key: string;
  flights: ImportedFlight[];
  /** Set when renamed in the preview. */
  name?: string;
  excluded?: boolean;
}

/** Fields an import refreshes on a flight it brought in before (the user's title, notes and link stay). */
const refresh = (old: Stop, s: Stop): Stop => ({ ...old, ...s, title: old.title, notes: old.notes ?? s.notes, trackerUrl: old.trackerUrl });

/**
 * The trips after an import: new flights join the saved trip their group already touches (re-imports),
 * otherwise a new trip; flights imported before are refreshed where they are. Excluded groups change nothing.
 */
export function applyImport(trips: Trip[], groups: ImportGroup[], status: Map<string, FlightStatus>, homeCodes: string[], newTripId: () => string): Trip[] {
  const next = trips.map((t) => ({ ...t, stops: [...t.stops] }));
  const tripById = new Map(next.map((t) => [t.id, t]));
  for (const g of groups) {
    if (g.excluded) continue;
    const target = g.flights.map((f) => status.get(f.stop.id)).find((s) => s && s.kind !== "new") as Exclude<FlightStatus, { kind: "new" }> | undefined;
    const fresh = g.flights.filter((f) => status.get(f.stop.id)?.kind === "new").map((f) => f.stop);
    for (const f of g.flights) {
      const st = status.get(f.stop.id);
      if (st?.kind !== "imported") continue;
      const t = tripById.get(st.tripId);
      if (t) t.stops = t.stops.map((s) => (s.id === f.stop.id ? refresh(s, f.stop) : s));
    }
    if (!fresh.length) continue;
    const into = target && tripById.get(target.tripId);
    if (into) into.stops.push(...fresh);
    else {
      const t: Trip = { id: newTripId(), title: g.name?.trim() || tripName(g.flights, homeCodes), stops: fresh };
      next.push(t);
      tripById.set(t.id, t);
    }
  }
  return next;
}
