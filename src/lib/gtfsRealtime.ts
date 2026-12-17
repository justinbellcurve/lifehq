/*
 * A small GTFS-realtime decoder (no imports, no protobuf library): reads the protobuf wire format and
 * keeps only what the tabs use: the feed's timestamp, trip updates' arrival times at stops, and
 * alerts (TTC: decodeFeed); buses also get each trip's ID, service date, cancellation and skipped stops,
 * and vehicle positions (decodeBusFeed). Field numbers from the GTFS-realtime spec (gtfs-realtime.proto).
 */
import type { BusLiveFeed, LiveStopUpdate, LiveVehicle } from "./busModel";
import type { LiveArrival, RawAlert } from "./ttcModel";

type Field = { n: number; wire: number; v: number | Uint8Array };

function* fields(b: Uint8Array): Generator<Field> {
  let i = 0;
  const varint = () => {
    let x = 0;
    let mul = 1;
    for (;;) {
      if (i >= b.length) throw new Error("truncated");
      const byte = b[i++];
      x += (byte & 0x7f) * mul;
      if (byte < 0x80) return x;
      mul *= 128;
    }
  };
  while (i < b.length) {
    const key = varint();
    const n = Math.floor(key / 8);
    const wire = key & 7;
    if (wire === 0) yield { n, wire, v: varint() };
    else if (wire === 2) {
      const len = varint();
      if (i + len > b.length) throw new Error("truncated");
      yield { n, wire, v: b.subarray(i, i + len) };
      i += len;
    } else if (wire === 1 || wire === 5) {
      const len = wire === 1 ? 8 : 4;
      if (i + len > b.length) throw new Error("truncated");
      yield { n, wire, v: b.subarray(i, i + len) };
      i += len;
    } else throw new Error(`unsupported wire type ${wire}`);
  }
}

const text = (v: number | Uint8Array) => (v instanceof Uint8Array ? new TextDecoder().decode(v) : "");
/** A fixed32 float (lat, lon, bearing). */
const float = (v: number | Uint8Array) => (v instanceof Uint8Array && v.length === 4 ? new DataView(v.buffer, v.byteOffset, 4).getFloat32(0, true) : NaN);
const bytes = (v: number | Uint8Array) => (v instanceof Uint8Array ? v : new Uint8Array());
const num = (v: number | Uint8Array) => (typeof v === "number" ? v : 0);

/** TranslatedString → the English (or first) text. */
function translated(b: Uint8Array): string {
  let first = "";
  for (const f of fields(b)) {
    if (f.n !== 1) continue;
    let t = "";
    let lang = "";
    for (const g of fields(bytes(f.v))) {
      if (g.n === 1) t = text(g.v);
      else if (g.n === 2) lang = text(g.v);
    }
    if (!first) first = t;
    if (!lang || lang.toLowerCase().startsWith("en")) return t;
  }
  return first;
}

const EFFECTS = [
  "",
  "NO_SERVICE",
  "REDUCED_SERVICE",
  "SIGNIFICANT_DELAYS",
  "DETOUR",
  "ADDITIONAL_SERVICE",
  "MODIFIED_SERVICE",
  "OTHER_EFFECT",
  "UNKNOWN_EFFECT",
  "STOP_MOVED",
  "NO_EFFECT",
  "ACCESSIBILITY_ISSUE",
];

export interface DecodedFeed {
  /** Epoch seconds the feed was generated. */
  timestamp: number;
  arrivals: LiveArrival[];
  alerts: RawAlert[];
}

export function decodeFeed(buf: Uint8Array): DecodedFeed {
  const out: DecodedFeed = { timestamp: 0, arrivals: [], alerts: [] };
  for (const f of fields(buf)) {
    if (f.n === 1) {
      for (const h of fields(bytes(f.v))) if (h.n === 3) out.timestamp = num(h.v);
    } else if (f.n === 2) {
      let id = "";
      for (const e of fields(bytes(f.v))) {
        if (e.n === 1) id = text(e.v);
        else if (e.n === 3) tripUpdate(bytes(e.v), out.arrivals);
        else if (e.n === 5) out.alerts.push(alert(id, bytes(e.v)));
      }
    }
  }
  return out;
}

function tripUpdate(b: Uint8Array, into: LiveArrival[]) {
  let route = "";
  const updates: { stop: string; time: number }[] = [];
  for (const f of fields(b)) {
    if (f.n === 1) {
      for (const t of fields(bytes(f.v))) if (t.n === 5) route = text(t.v);
    } else if (f.n === 2) {
      let stop = "";
      let arr = 0;
      let dep = 0;
      for (const s of fields(bytes(f.v))) {
        if (s.n === 4) stop = text(s.v);
        else if (s.n === 2 || s.n === 3) {
          let time = 0;
          for (const ev of fields(bytes(s.v))) if (ev.n === 2) time = num(ev.v);
          if (s.n === 2) arr = time;
          else dep = time;
        }
      }
      if (stop && (arr || dep)) updates.push({ stop, time: arr || dep });
    }
  }
  for (const u of updates) into.push({ route, stop: u.stop, time: u.time });
}

function alert(id: string, b: Uint8Array): RawAlert {
  const a: RawAlert = { id, periods: [], routes: [], stops: [], effect: "UNKNOWN_EFFECT", header: "", description: "" };
  for (const f of fields(b)) {
    if (f.n === 1) {
      const p: { start?: number; end?: number } = {};
      for (const g of fields(bytes(f.v))) {
        if (g.n === 1) p.start = num(g.v);
        else if (g.n === 2) p.end = num(g.v);
      }
      a.periods.push(p);
    } else if (f.n === 5) {
      let route = "";
      let stop = "";
      for (const g of fields(bytes(f.v))) {
        if (g.n === 2) route = text(g.v);
        else if (g.n === 5) stop = text(g.v);
      }
      if (stop) a.stops.push({ ...(route && { route }), stop });
      else if (route && !a.routes.includes(route)) a.routes.push(route);
    } else if (f.n === 7) a.effect = EFFECTS[num(f.v)] ?? "UNKNOWN_EFFECT";
    else if (f.n === 8) a.url = translated(bytes(f.v));
    else if (f.n === 10) a.header = translated(bytes(f.v));
    else if (f.n === 11) a.description = translated(bytes(f.v));
  }
  return a;
}

// ---------- encoding (tests and fixtures only) ----------

/** A number is a varint; `{ f32 }` a fixed32 float (positions); strings and sub-messages are length-delimited. */
type Msg = [n: number, value: number | string | { f32: number } | Msg][];

/**
 * Bus feeds (trip updates and vehicle positions): each trip's ID and service date, whether it's
 * cancelled, its stop updates (sequence, stop, time, skipped), and where each bus is.
 */
export function decodeBusFeed(buf: Uint8Array): BusLiveFeed & { alerts: RawAlert[] } {
  const out: BusLiveFeed & { alerts: RawAlert[] } = { timestamp: 0, trips: [], vehicles: [], alerts: [] };
  for (const f of fields(buf)) {
    if (f.n === 1) {
      for (const h of fields(bytes(f.v))) if (h.n === 3) out.timestamp = num(h.v);
    } else if (f.n === 2) {
      let id = "";
      for (const e of fields(bytes(f.v))) {
        if (e.n === 1) id = text(e.v);
        else if (e.n === 3) out.trips.push(busTrip(bytes(e.v)));
        else if (e.n === 4) {
          const v = vehicle(bytes(e.v));
          if (v) out.vehicles.push(v);
        } else if (e.n === 5) out.alerts.push(alert(id, bytes(e.v)));
      }
    }
  }
  return out;
}

/** TripDescriptor: trip_id 1, start_date 3 ("20261217"), schedule_relationship 4 (3 = CANCELED), route_id 5. */
function descriptor(b: Uint8Array) {
  const d = { trip: "", date: undefined as string | undefined, canceled: false, route: undefined as string | undefined };
  for (const f of fields(b)) {
    if (f.n === 1) d.trip = text(f.v);
    else if (f.n === 3) {
      const s = text(f.v);
      if (/^\d{8}$/.test(s)) d.date = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    } else if (f.n === 4) d.canceled = num(f.v) === 3;
    else if (f.n === 5) d.route = text(f.v);
  }
  return d;
}

function busTrip(b: Uint8Array) {
  let d = descriptor(new Uint8Array());
  const stops: LiveStopUpdate[] = [];
  for (const f of fields(b)) {
    if (f.n === 1) d = descriptor(bytes(f.v));
    else if (f.n === 2) {
      // StopTimeUpdate: stop_sequence 1, arrival 2, departure 3, stop_id 4, schedule_relationship 5 (1 = SKIPPED).
      const u: LiveStopUpdate = { stop: "", skipped: false };
      let arr = 0;
      let dep = 0;
      for (const s of fields(bytes(f.v))) {
        if (s.n === 1) u.seq = num(s.v);
        else if (s.n === 4) u.stop = text(s.v);
        else if (s.n === 5) u.skipped = num(s.v) === 1;
        else if (s.n === 2 || s.n === 3) {
          let time = 0;
          for (const ev of fields(bytes(s.v))) if (ev.n === 2) time = num(ev.v);
          if (s.n === 2) arr = time;
          else dep = time;
        }
      }
      if (dep || arr) u.time = dep || arr;
      stops.push(u);
    }
  }
  return { trip: d.trip, ...(d.date && { date: d.date }), canceled: d.canceled, stops };
}

/** VehiclePosition: trip 1, position 2 (latitude 1, longitude 2, bearing 3: floats), timestamp 5. */
function vehicle(b: Uint8Array): LiveVehicle | null {
  let trip = "";
  let route: string | undefined;
  let lat = NaN;
  let lon = NaN;
  let bearing: number | undefined;
  let time: number | undefined;
  for (const f of fields(b)) {
    if (f.n === 1) {
      const d = descriptor(bytes(f.v));
      trip = d.trip;
      route = d.route;
    } else if (f.n === 2) {
      for (const p of fields(bytes(f.v))) {
        if (p.n === 1) lat = float(p.v);
        else if (p.n === 2) lon = float(p.v);
        else if (p.n === 3) bearing = float(p.v);
      }
    } else if (f.n === 5) time = num(f.v);
  }
  if (!trip || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { trip, ...(route && { route }), lat, lon, ...(bearing !== undefined && Number.isFinite(bearing) && { bearing }), ...(time && { time }) };
}

/** Encodes a tiny message tree (numbers as varints, strings and sub-messages length-delimited). */
export function encodeMessage(m: Msg): Uint8Array {
  const out: number[] = [];
  const varint = (x: number) => {
    while (x >= 0x80) {
      out.push((x % 128) | 0x80);
      x = Math.floor(x / 128);
    }
    out.push(x);
  };
  for (const [n, v] of m) {
    if (typeof v === "number") {
      varint(n * 8);
      varint(v);
    } else if (!Array.isArray(v) && typeof v === "object") {
      varint(n * 8 + 5);
      const f = new DataView(new ArrayBuffer(4));
      f.setFloat32(0, v.f32, true);
      out.push(...new Uint8Array(f.buffer));
    } else {
      const inner = typeof v === "string" ? new TextEncoder().encode(v) : encodeMessage(v);
      varint(n * 8 + 2);
      varint(inner.length);
      out.push(...inner);
    }
  }
  return new Uint8Array(out);
}
