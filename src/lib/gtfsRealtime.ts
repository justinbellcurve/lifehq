/*
 * A small GTFS-realtime decoder (no imports, no protobuf library): reads the protobuf wire format and
 * keeps only what the TTC tab uses: the feed's timestamp, trip updates' arrival times at stops, and
 * alerts. Field numbers from the GTFS-realtime spec (gtfs-realtime.proto).
 */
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
    } else if (wire === 1) i += 8;
    else if (wire === 5) i += 4;
    else throw new Error(`unsupported wire type ${wire}`);
  }
}

const text = (v: number | Uint8Array) => (v instanceof Uint8Array ? new TextDecoder().decode(v) : "");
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

type Msg = [n: number, value: number | string | Msg][];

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
    } else {
      const inner = typeof v === "string" ? new TextEncoder().encode(v) : encodeMessage(v);
      varint(n * 8 + 2);
      varint(inner.length);
      out.push(...inner);
    }
  }
  return new Uint8Array(out);
}
