import { newId, placeLabel, type Contact, type Place, type Stop, type Trip } from "./trips";

/*
 * The trip file format used by Import / Export: one trip as JSON.
 * Times are ISO with an optional UTC offset (omit a time for "not scheduled yet") ("2030-05-14T09:30:00+01:00") or plain dates for stays.
 * Places are { city, latitude, longitude } inline. Anything the app creates exports and re-imports.
 *
 * {
 *   "title": "…",
 *   "stops": [
 *     { "type": "flight", "title", "flightNumber", "airline", "depart", "arrive", "trackerUrl", "notes",
 *       "from": { "code", "city", "latitude", "longitude", "terminal" }, "to": { …same } },
 *     { "type": "stay" | "activity", "title", "city", "latitude", "longitude", "start", "end",
 *       "address", "contacts": [{ "name", "phone", "note" }], "notes" }
 *   ]
 * }
 */

type Json = Record<string, unknown>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;

export type ParseResult = { ok: true; trip: Trip } | { ok: false; errors: string[] };

/** Parse and validate a trip file. Every problem is reported, with where it is. */
export function parseTripFile(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`This isn't valid JSON: ${(e as Error).message}`] };
  }
  const errors: string[] = [];
  if (!isObject(data)) return { ok: false, errors: ["Expected a trip object: { \"title\": …, \"stops\": [ … ] }."] };
  if (!nonEmpty(data.title)) errors.push('"title" is missing or empty.');
  if (!Array.isArray(data.stops)) errors.push('"stops" must be a list.');
  if (errors.length) return { ok: false, errors };

  const stops: Stop[] = [];
  (data.stops as unknown[]).forEach((raw, i) => {
    const where = `Stop ${i + 1}${isObject(raw) && typeof raw.title === "string" && raw.title ? ` (${raw.title})` : ""}`;
    const err = (msg: string) => errors.push(`${where}: ${msg}`);
    if (!isObject(raw)) return err("must be an object.");
    const stop = raw.type === "flight" ? parseFlight(raw, err) : raw.type === "stay" || raw.type === "activity" ? parsePlaceStop(raw, err) : null;
    if (raw.type !== "flight" && raw.type !== "stay" && raw.type !== "activity") err('"type" must be "flight", "stay" or "activity".');
    if (stop) stops.push(stop);
  });

  return errors.length ? { ok: false, errors } : { ok: true, trip: { id: newId(), title: (data.title as string).trim(), stops } };
}

type Err = (msg: string) => void;

function parseFlight(raw: Json, err: Err): Stop | null {
  const depart = parseTime(raw.depart, '"depart"', err, false);
  const arrive = raw.arrive === undefined ? null : parseTime(raw.arrive, '"arrive"', err, false);
  if (depart && arrive && depart.offset && arrive.offset && instantOf(arrive) < instantOf(depart)) err('"arrive" is before "depart".');
  const from = parseAirport(raw.from, '"from"', err);
  const to = parseAirport(raw.to, '"to"', err);
  const trackerUrl = optionalUrl(raw.trackerUrl, err);
  for (const key of ["title", "flightNumber", "airline", "notes", "bookingRef"]) optionalString(raw, key, err);
  if (!from || !to || trackerUrl === false) return null;
  return {
    id: newId(),
    type: "flight",
    title: str(raw.title),
    start: depart?.wall ?? "",
    ...(depart?.offset && { startOffset: depart.offset }),
    ...(arrive && { end: arrive.wall, ...(arrive.offset && { endOffset: arrive.offset }) }),
    from: from.code,
    to: to.code,
    fromPlace: from.place,
    place: to.place,
    ...(from.terminal && { fromTerminal: from.terminal }),
    ...(to.terminal && { toTerminal: to.terminal }),
    ...(str(raw.flightNumber) && { flightNumber: str(raw.flightNumber) }),
    ...(str(raw.airline) && { airline: str(raw.airline) }),
    ...(trackerUrl && { trackerUrl }),
    ...(str(raw.notes) && { notes: str(raw.notes) }),
    ...(str(raw.bookingRef) && { pnr: str(raw.bookingRef) }),
  };
}

function parsePlaceStop(raw: Json, err: Err): Stop | null {
  const type = raw.type as "stay" | "activity";
  if (!nonEmpty(raw.title)) err('"title" is missing.');
  const start = parseTime(raw.start, '"start"', err, false, true);
  const end = raw.end === undefined ? null : parseTime(raw.end, '"end"', err, false, true);
  if (start && end && end.wall < start.wall) err('"end" is before "start".');
  const place = parsePlace(raw, "", err);
  const contacts = parseContacts(raw.contacts, err);
  optionalString(raw, "address", err);
  optionalString(raw, "notes", err);
  if (!nonEmpty(raw.title) || place === false || contacts === false) return null;
  return {
    id: newId(),
    type,
    title: str(raw.title),
    start: start?.wall ?? "",
    ...(start?.offset && { startOffset: start.offset }),
    ...(end && { end: end.wall, ...(end.offset && { endOffset: end.offset }) }),
    place,
    ...(str(raw.address) && { address: str(raw.address) }),
    ...(contacts.length && { contacts }),
    ...(str(raw.notes) && { notes: str(raw.notes) }),
  };
}

function parseTime(v: unknown, label: string, err: Err, required: boolean, allowDate = false) {
  if (v === undefined || v === null || v === "") {
    if (required) err(`${label} is missing.`);
    return null;
  }
  if (typeof v !== "string") return err(`${label} must be a string.`), null;
  if (allowDate && DATE.test(v) && !Number.isNaN(Date.parse(v))) return { wall: v, offset: undefined };
  const m = DATETIME.exec(v);
  if (!m || Number.isNaN(Date.parse(`${m[1]}T${m[2]}`))) {
    err(`${label} "${v}" isn't a valid ${allowDate ? "date (YYYY-MM-DD) or " : ""}date-time like 2030-05-14T09:30:00+01:00.`);
    return null;
  }
  return { wall: `${m[1]}T${m[2]}`, offset: m[3] === "Z" ? "+00:00" : m[3] };
}

const instantOf = (t: { wall: string; offset?: string }) => Date.parse(`${t.wall}:00${t.offset ?? ""}`);

function parseAirport(v: unknown, label: string, err: Err) {
  if (!isObject(v)) return err(`${label} must be an object with "code", "city", "latitude", "longitude".`), null;
  const code = v.code === undefined ? "" : v.code;
  if (typeof code !== "string" || (code && !/^[A-Za-z]{3}$/.test(code))) err(`${label}.code must be a 3-letter airport code.`);
  const place = parsePlace(v, `${label}.`, err);
  if (v.terminal !== undefined && typeof v.terminal !== "string") err(`${label}.terminal must be text.`);
  if (typeof code !== "string" || place === false) return null;
  return { code: code.toUpperCase(), place, terminal: str(v.terminal) };
}

/** { city, latitude, longitude } → Place; all three or none. false = invalid. */
function parsePlace(v: Json, prefix: string, err: Err): Place | null | false {
  const { city, latitude: lat, longitude: lon } = v;
  if (city === undefined && lat === undefined && lon === undefined) return null;
  const problems = [
    !nonEmpty(city) && `${prefix}city is missing (needed with coordinates).`,
    (typeof lat !== "number" || lat < -90 || lat > 90) && `${prefix}latitude must be a number from -90 to 90.`,
    (typeof lon !== "number" || lon < -180 || lon > 180) && `${prefix}longitude must be a number from -180 to 180.`,
  ].filter((p): p is string => !!p);
  problems.forEach(err);
  if (problems.length) return false;
  // "Porto, Portugal" → name "Porto", country "Portugal"
  const [name, ...rest] = (city as string).split(",").map((p) => p.trim());
  return { name, ...(rest.length && { country: rest.join(", ") }), latitude: lat as number, longitude: lon as number };
}

function parseContacts(v: unknown, err: Err): Contact[] | false {
  if (v === undefined) return [];
  if (!Array.isArray(v)) return err('"contacts" must be a list.'), false;
  const out: Contact[] = [];
  let ok = true;
  v.forEach((c, i) => {
    if (!isObject(c) || !nonEmpty(c.name) || !nonEmpty(c.phone) || !/\d/.test(c.phone as string)) {
      err(`contact ${i + 1} needs a "name" and a "phone" number.`);
      ok = false;
      return;
    }
    if (c.note !== undefined && typeof c.note !== "string") {
      err(`contact ${i + 1} "note" must be text.`);
      ok = false;
    }
    out.push({ name: str(c.name), phone: str(c.phone), ...(str(c.note) && { note: str(c.note) }) });
  });
  return ok && out;
}

function optionalUrl(v: unknown, err: Err): string | undefined | false {
  if (v === undefined || v === "") return undefined;
  if (typeof v === "string") {
    try {
      if (new URL(v).protocol === "https:") return v;
    } catch {
      /* fall through */
    }
  }
  err('"trackerUrl" must be an https:// link.');
  return false;
}

function optionalString(raw: Json, key: string, err: Err) {
  if (raw[key] !== undefined && typeof raw[key] !== "string") err(`"${key}" must be text.`);
}

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const nonEmpty = (v: unknown) => typeof v === "string" && v.trim() !== "";
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

// ---------- export ----------

const time = (wall: string, offset?: string) => (wall.length > 10 ? `${wall}:00${offset ?? ""}` : wall);
const placeFields = (p: Place | null | undefined) =>
  p ? { city: placeLabel(p), latitude: p.latitude, longitude: p.longitude } : {};

/** The trip in the file format above (no internal ids). Booking refs only when asked for. */
export function toTripFile(trip: Trip, { bookingRefs = false } = {}) {
  return {
    title: trip.title,
    stops: trip.stops.map((s) =>
      s.type === "flight"
        ? clean({
            type: s.type,
            title: s.title,
            flightNumber: s.flightNumber,
            airline: s.airline,
            from: clean({ code: s.from, ...placeFields(s.fromPlace), terminal: s.fromTerminal }),
            to: clean({ code: s.to, ...placeFields(s.place), terminal: s.toTerminal }),
            depart: s.start ? time(s.start, s.startOffset) : undefined,
            arrive: s.end ? time(s.end, s.endOffset) : undefined,
            trackerUrl: s.trackerUrl,
            notes: s.notes,
            bookingRef: bookingRefs ? s.pnr : undefined,
          })
        : clean({
            type: s.type,
            title: s.title,
            ...placeFields(s.place),
            start: s.start ? time(s.start, s.startOffset) : undefined,
            end: s.end ? time(s.end, s.endOffset) : undefined,
            address: s.address,
            contacts: s.contacts,
            notes: s.notes,
          }),
    ),
  };
}

/** Drop undefined and empty-string fields. */
function clean<T extends Json>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as Partial<T>;
}
