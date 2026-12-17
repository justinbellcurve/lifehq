#!/usr/bin/env node
/*
 * Builds the Transit widget's schedule data from the agencies' official GTFS feeds. GO and UP: rail
 * only, each distinct trip stored once with the dates it runs, through trains linked, express stops
 * marked. TTC: rapid transit lines only (subway and LRT), as how often trains run per platform, service
 * pattern and time of day, plus each day's first and last train (stop_times is streamed: it's huge).
 * Run daily by .github/workflows/transit-data.yml, which publishes the output to the `transit-data`
 * branch (main never changes, so Vercel doesn't redeploy).
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/build-transit.mjs --out <dir> [--previous <dir>] [--today YYYY-MM-DD]
 *
 * Each agency is checked on its own (checkFeed): a feed that fails to download or looks broken keeps
 * the last good copy from --previous, and never blocks the other agencies. Agencies publish the next
 * schedule early, so each agency keeps its schedule files side by side (`<agency>.json` lists them,
 * each with its dates; the server picks one per date, never mixing stop IDs) and drops one only when
 * every date it has left comes from a newer file (pruneSchedules). Needs `unzip` (macOS and
 * the GitHub runners have it). Node 23.6+ (it imports the TypeScript model directly).
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { checkFeed, cleanName, gtfsMinutes, instantOf, linkThroughTrips, pruneSchedules, scheduleCoverage, skippedStops, wallAt, zoneOffsetsFor } from "../src/lib/transitModel.ts";
import { platformService, stationSlug, towardFromHeadsign, ttcStationName } from "../src/lib/ttcModel.ts";
import { busLabel, deltas, directionOf, encodeTrips, simplify } from "../src/lib/busModel.ts";

const FEEDS = [
  { agency: "go", kind: "trips", url: "https://assets.metrolinx.com/raw/upload/Documents/Metrolinx/Open%20Data/GO-GTFS.zip", hub: "UN" },
  { agency: "up", kind: "trips", url: "https://assets.metrolinx.com/raw/upload/Documents/Metrolinx/Open%20Data/UP-GTFS.zip", hub: "UN", lineNames: { UP: "Union–Pearson" } },
  // Toronto's open data catalogue: the ZIP's address is looked up each run (it changes with each release).
  { agency: "ttc", kind: "frequency", catalogue: "https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action/package_show?id=ttc-routes-and-schedules" },
  // VIA Rail: trains only (its Montréal airport shuttle bus is left out); Canada only, so the Maple Leaf
  // ends at Niagara Falls, Ontario (Amtrak runs it on to New York). Stations are keyed by stop code
  // ("TRTO"), lines by route (every route's short name is "VIA Rail"), trains by their number; each
  // stop keeps its zone and its boarding / getting-off / on-request flags. The calendars run years
  // past the feed's end date, so dates stop there. Its ticketing IDs (GTFS ticketing deep links) are
  // kept as published, for the Book links.
  {
    agency: "via",
    kind: "trips",
    url: "https://www.viarail.ca/sites/all/files/gtfs/viarail.zip",
    hub: null,
    stationIds: "code",
    lineIds: "route",
    numbers: "short",
    flags: true,
    rawNames: true,
    endAtFeedEnd: true,
    border: { stop: "NIAG", zone: "America/Toronto" },
    ticketing: true,
  },
  // MiWay (Mississauga buses): far too big to load whole (1.8 M stop times), so each schedule is a
  // folder of small files: index.json, stops/<id>.json (the departures you can board there, every
  // date) and routes/<id>.json (stops per direction, a simplified shape). See busModel.ts.
  { agency: "miway", kind: "stops", url: "https://www.miapp.ca/GTFS/google_transit.zip" },
];
const TORONTO_ATTRIBUTION = "Contains information licensed under the Open Government Licence – Toronto.";
const CANADA_ATTRIBUTION = "Contains information licensed under the Open Government Licence – Canada.";
// The City's terms ask anyone passing the data on to include them, or this URL (as linked from
// https://www.mississauga.ca/miway-transit/developer-download/).
const MISSISSAUGA_TERMS = "http://www5.mississauga.ca/research_catalogue/CityofMississauga_TermsofUse.pdf";
const MISSISSAUGA_TERMS_ARCHIVED = "https://web.archive.org/web/20261209232032/http://www5.mississauga.ca/research_catalogue/CityofMississauga_TermsofUse.pdf";
const RAIL = 2;
/** The oldest tz database the zone offsets may come from: the one checked against VIA's published times. */
const MIN_TZDATA = "2026e";

const LEGEND =
  "Data used in this product or service is provided with the permission of Metrolinx. Metrolinx makes no representations or warranties of any kind, express or implied, with respect to the Data and assumes no responsibility for the accuracy or currency of the data used in this product or service.";
const DISCLAIMER =
  "The Data is provided on an “as is” and “as available” basis. You acknowledge that the Data provided may not be cleansed, completed or reconciled to ensure its accuracy and that any use, reproduction or redistribution of the Data shall be at your own risk. Metrolinx makes no representations or warranties of any kind, express or implied, with respect to the Data and hereby disclaims all warranties, express or implied, including but not limited to implied warranties of merchantability, fitness for a particular purpose, accuracy and non-infringement.";

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .join(" ")
    .split("--")
    .filter(Boolean)
    .map((a) => a.trim().split(/\s+/)),
);
const OUT = args.out ?? "transit-out";
/** --only via,ttc: rebuild just these; the others keep their copy from --previous. */
const ONLY = args.only ? String(args.only).split(",") : null;
const PREVIOUS = args.previous ?? null;
const TODAY = args.today ?? wallAt(Date.now()).date;

// ---------- reading GTFS ----------

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [head, ...body] = rows.filter((r) => r.length > 1 || r[0]);
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

function readFeed(zip, name, required = true) {
  try {
    return parseCsv(execFileSync("unzip", ["-p", zip, name], { maxBuffer: 1 << 30, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
  } catch (e) {
    if (required) throw new Error(`${name} missing (${e.message.split("\n")[0]})`);
    return [];
  }
}

const iso = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

/** service_id → set of ISO dates, from calendar.txt (weekly ranges) and calendar_dates.txt (exceptions). */
function serviceDates(zip) {
  const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const out = new Map();
  const add = (s, d) => (out.get(s) ?? out.set(s, new Set()).get(s)).add(d);
  for (const c of readFeed(zip, "calendar.txt", false)) {
    for (let d = new Date(`${iso(c.start_date)}T00:00:00Z`); d <= new Date(`${iso(c.end_date)}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
      if (c[days[d.getUTCDay()]] === "1") add(c.service_id, d.toISOString().slice(0, 10));
    }
  }
  for (const c of readFeed(zip, "calendar_dates.txt", false)) {
    if (c.exception_type === "1") add(c.service_id, iso(c.date));
    else if (c.exception_type === "2") out.get(c.service_id)?.delete(iso(c.date));
  }
  return out;
}

// ---------- building one agency ----------

function build(feed, zip) {
  const routes = readFeed(zip, "routes.txt").filter((r) => Number(r.route_type) === RAIL);
  const lineOf = new Map(routes.map((r) => [r.route_id, feed.lineIds === "route" ? r.route_id : r.route_short_name || r.route_id]));
  const name = (n) => (feed.rawNames ? n.trim() : cleanName(n));
  const zone = readFeed(zip, "agency.txt")[0]?.agency_timezone || "America/Toronto";
  const allStops = readFeed(zip, "stops.txt");
  // A station's ID: the agency's stop ID, or its stop code where IDs aren't stable between feeds.
  const idOf = new Map(allStops.map((s) => [s.stop_id, feed.stationIds === "code" && s.stop_code ? s.stop_code : s.stop_id]));
  const stopTz = new Map(allStops.map((s) => [idOf.get(s.stop_id), s.stop_timezone || zone]));
  if (feed.border) stopTz.set(feed.border.stop, feed.border.zone);
  // Ticketing (GTFS ticketing deep links), as published: never guessed from numbers or stop codes.
  const ticketing = feed.ticketing ? ticketingOf(zip, idOf) : null;
  const lines = [...new Map(routes.map((r) => [lineOf.get(r.route_id), r])).values()].map((r) => {
    const id = lineOf.get(r.route_id);
    return {
      id,
      name: feed.lineNames?.[id] ?? name(r.route_long_name || id),
      color: `#${(r.route_color || "555555").toLowerCase()}`,
      text: `#${(r.route_text_color || "ffffff").toLowerCase()}`,
    };
  });

  const services = serviceDates(zip);
  if (feed.endAtFeedEnd) {
    const info = readFeed(zip, "feed_info.txt", false)[0];
    const [first, last] = [info?.feed_start_date, info?.feed_end_date].map((d) => (d ? iso(d) : null));
    for (const set of services.values()) for (const d of set) if ((first && d < first) || (last && d > last)) set.delete(d);
  }
  const raw = readFeed(zip, "trips.txt").filter((t) => lineOf.has(t.route_id));
  const rawById = new Map(raw.map((t) => [t.trip_id, t]));

  // Stop times of the rail trips only (the file is big: stream through it once).
  const times = new Map();
  for (const st of readFeed(zip, "stop_times.txt")) {
    if (!rawById.has(st.trip_id)) continue;
    if (st.pickup_type === "1" && st.drop_off_type === "1") continue; // passes without stopping
    (times.get(st.trip_id) ?? times.set(st.trip_id, []).get(st.trip_id)).push(st);
  }
  for (const [id, list] of times) {
    list.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
    for (const s of list) s.stop_id = idOf.get(s.stop_id) ?? s.stop_id;
    // A train crossing the border: keep only this side of it (the side with the agency's own zone).
    const b = feed.border ? list.findIndex((s) => s.stop_id === feed.border.stop) : -1;
    if (b >= 0) {
      const before = list.slice(0, b + 1);
      const keep = before.some((s, i) => i < b && stopTz.get(s.stop_id) === feed.border.zone) ? before : list.slice(b);
      keep.cut = keep.length < list.length;
      times.set(id, keep);
    }
  }
  const flagsOf = (s) => (s.pickup_type === "1" ? 1 : 0) | (s.drop_off_type === "1" ? 2 : 0) | (s.pickup_type === "3" || s.drop_off_type === "3" ? 4 : 0);

  // Distinct trips: the same line, destination, stops and times, whatever the date.
  const distinct = new Map();
  const distinctOf = new Map();
  for (const t of raw) {
    const st = times.get(t.trip_id);
    const dates = services.get(t.service_id);
    if (!st || st.length < 2 || !dates?.size) continue;
    const stops = st.map((s) => s.stop_id);
    const dep = st.map((s) => gtfsMinutes(s.departure_time || s.arrival_time));
    const arr = st.map((s) => gtfsMinutes(s.arrival_time || s.departure_time));
    const flags = feed.flags ? st.map(flagsOf) : [];
    const ticket = ticketing ? t.ticketing_trip_id || null : null;
    const sig = JSON.stringify([lineOf.get(t.route_id), t.trip_headsign, t.direction_id, stops, dep, arr, flags, ticket]);
    let d = distinct.get(sig);
    if (!d) {
      // A train cut at the border ends (or starts) there: it's headed for the last stop kept.
      const head = st.cut ? (allStops.find((s) => idOf.get(s.stop_id) === stops.at(-1))?.stop_name ?? "") : t.trip_headsign || "";
      const number = feed.numbers === "short" && t.trip_short_name ? t.trip_short_name.split("-")[0] : t.trip_id.split("-").at(-1);
      d = { line: lineOf.get(t.route_id), dir: Number(t.direction_id) || 0, head: name(head), stops, dep, arr, flags, dates: new Set(), number, ticket };
      distinct.set(sig, d);
    }
    for (const date of dates) d.dates.add(date);
    distinctOf.set(t.trip_id, d);
  }
  const list = [...distinct.values()];
  const allDates = [...new Set(list.flatMap((d) => [...d.dates]))].sort();
  const dateIdx = new Map(allDates.map((d, i) => [d, i]));

  // Patterns and express stops.
  const patternKey = new Map();
  const patterns = [];
  for (const d of list) {
    const k = d.stops.join(">");
    if (!patternKey.has(k)) patternKey.set(k, patterns.push(d.stops) - 1);
    d.pattern = patternKey.get(k);
  }
  const skipped = skippedStops(patterns);

  // Keys: the train number, made unique.
  const used = new Map();
  list.sort((a, b) => a.dep[0] - b.dep[0] || a.line.localeCompare(b.line));
  for (const d of list) {
    const n = used.get(d.number) ?? 0;
    used.set(d.number, n + 1);
    d.key = n ? `${d.number}-${n + 1}` : d.number;
  }
  const index = new Map(list.map((d, i) => [d, i]));

  // Through trains, linked per service, then gathered per distinct pair with their dates.
  // (A network without a hub, e.g. a subway, has no through trains: `hub: null`.)
  const rawLinks = !feed.hub ? [] : linkThroughTrips(
    raw
      .filter((t) => distinctOf.has(t.trip_id))
      .map((t) => {
        const d = distinctOf.get(t.trip_id);
        return { id: t.trip_id, service: t.service_id, block: t.block_id, line: d.line, firstStop: d.stops[0], firstDep: d.dep[0], lastStop: d.stops.at(-1), lastArr: d.arr.at(-1) };
      }),
    feed.hub,
  );
  const links = new Map();
  for (const [a, b] of rawLinks) {
    const da = distinctOf.get(a);
    const db = distinctOf.get(b);
    const k = `${index.get(da)}>${index.get(db)}`;
    const set = links.get(k) ?? links.set(k, new Set()).get(k);
    for (const date of services.get(rawById.get(a).service_id) ?? []) if (db.dates.has(date)) set.add(dateIdx.get(date));
  }

  const usedStops = new Set(patterns.flat());
  const stations = allStops
    .filter((s) => usedStops.has(idOf.get(s.stop_id)))
    .map((s) => {
      const id = idOf.get(s.stop_id);
      const tz = stopTz.get(id);
      const tk = ticketing?.stops.get(id);
      return { id, name: name(s.stop_name), lat: Number(s.stop_lat), lon: Number(s.stop_lon), ...(tz !== zone && { tz }), ...(tk && { tk }) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  // Stations in several zones: ship each zone's offsets over these dates (see ZoneOffsets), so no
  // device's own tz database can move the times. From the build's database, recorded as `tzdata`.
  const zones = new Set([zone, ...stations.map((s) => s.tz).filter(Boolean)]);
  const DAY = 86_400_000;
  const longest = Math.max(...list.map((d) => Math.max(d.dep.at(-1), d.arr.at(-1))));
  const offsets = zones.size > 1 && allDates.length ? zoneOffsetsFor(zones, instantOf(allDates[0], 0, zone) - 2 * DAY, instantOf(allDates.at(-1), 0, zone) + (Math.ceil(longest / 1440) + 2) * DAY) : null;

  return {
    v: 1,
    agency: feed.agency,
    generated: new Date().toISOString(),
    ...(zone !== "America/Toronto" && { zone }),
    ...(offsets && { offsets, tzdata: process.versions.tz }),
    ...(ticketing?.web && { book: ticketing.web }),
    dates: allDates,
    hub: feed.hub ?? null,
    lines: lines.filter((l) => list.some((d) => d.line === l.id)),
    stations,
    patterns,
    trips: list.map((d) => ({
      k: d.key,
      l: d.line,
      d: d.dir,
      h: d.head,
      p: d.pattern,
      t: d.dep,
      ...(d.arr.some((m, i) => m !== d.dep[i]) && { a: d.arr }),
      s: [...d.dates].map((x) => dateIdx.get(x)).sort((x, y) => x - y),
      ...(skipped[d.pattern].length && { x: skipped[d.pattern] }),
      ...(d.flags.some(Boolean) && { f: d.flags }),
      ...(d.ticket && { b: d.ticket }),
    })),
    links: [...links].filter(([, s]) => s.size).map(([k, s]) => [...k.split(">").map(Number), [...s].sort((x, y) => x - y)]),
  };
}

/** The agency's ticketing deep link (web_url) and each station's ticketing ID, as the feed gives them. */
function ticketingOf(zip, idOf) {
  const agency = readFeed(zip, "agency.txt")[0] ?? {};
  const link = readFeed(zip, "ticketing_deep_links.txt", false).find((l) => l.ticketing_deep_link_id === agency.ticketing_deep_link_id);
  const stops = new Map(readFeed(zip, "ticketing_identifiers.txt", false).filter((r) => r.ticketing_stop_id).map((r) => [idOf.get(r.stop_id) ?? r.stop_id, r.ticketing_stop_id]));
  return { web: link?.web_url || null, stops };
}

// ---------- buses: one small file per stop and per route ----------

async function buildBus(feed, zip, dir) {
  const routes = readFeed(zip, "routes.txt");
  const routeById = new Map(routes.map((r) => [r.route_id, r]));
  const services = serviceDates(zip);
  const info = readFeed(zip, "feed_info.txt", false)[0];
  const [first, last] = [info?.feed_start_date, info?.feed_end_date].map((d) => (d ? iso(d) : null));
  for (const set of services.values()) for (const d of set) if ((first && d < first) || (last && d > last)) set.delete(d);
  const zone = readFeed(zip, "agency.txt")[0]?.agency_timezone || "America/Toronto";
  const trips = new Map();
  for (const t of readFeed(zip, "trips.txt")) {
    const r = routeById.get(t.route_id);
    if (!r || !services.get(t.service_id)?.size) continue;
    const head = (t.trip_headsign || r.route_long_name || "").trim();
    trips.set(t.trip_id, { route: t.route_id, svc: t.service_id, head, label: busLabel(r.route_short_name || t.route_id, head), d: directionOf(head), shape: t.shape_id });
  }

  // One pass over stop_times: departures per stop (never pickup_type 1: you can't board there), and
  // each trip's stops in order (for the route files).
  const perStop = new Map(); // stop → group key → svc → [[min, trip, seq]]
  const tripStops = new Map(); // trip → [[seq, stop]]
  let rows = 0;
  let dropOnly = 0;
  for await (const st of streamFeed(zip, "stop_times.txt")) {
    const t = trips.get(st.trip_id);
    if (!t) continue;
    rows++;
    const seq = Number(st.stop_sequence);
    (tripStops.get(st.trip_id) ?? tripStops.set(st.trip_id, []).get(st.trip_id)).push([seq, st.stop_id]);
    if (st.pickup_type === "1") {
      dropOnly++;
      continue;
    }
    const groups = perStop.get(st.stop_id) ?? perStop.set(st.stop_id, new Map()).get(st.stop_id);
    const key = `${t.route}\u0000${t.label}\u0000${t.d}\u0000${t.head}`;
    const svcs = groups.get(key) ?? groups.set(key, new Map()).get(key);
    (svcs.get(t.svc) ?? svcs.set(t.svc, []).get(t.svc)).push([gtfsMinutes(st.departure_time || st.arrival_time), st.trip_id, seq]);
  }

  const out = (name, data) => {
    const path = join(dir, name);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, JSON.stringify(data));
  };
  const usedSvc = new Set();
  for (const [stop, groups] of perStop) {
    const list = [];
    for (const [key, svcs] of groups) {
      const [r, l, d, h] = key.split("\u0000");
      const s = {};
      for (const [svc, deps] of svcs) {
        deps.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
        s[svc] = { t: deltas(deps.map((x) => x[0])), ...encodeTrips(deps.map((x) => x[1])), q: deps.map((x) => x[2]) };
        usedSvc.add(svc);
      }
      list.push({ r, l, d, h, s });
    }
    list.sort((a, b) => a.l.localeCompare(b.l, "en", { numeric: true }) || a.d.localeCompare(b.d) || a.h.localeCompare(b.h));
    out(`stops/${stop}.json`, { v: 1, stop, groups: list });
  }

  // Routes: per label + direction, the stop pattern most trips run, its headsign and shape.
  const variants = new Map(); // route → "label|d" → { patterns, heads, shapes }
  for (const [trip, list] of tripStops) {
    const t = trips.get(trip);
    list.sort((a, b) => a[0] - b[0]);
    const byRoute = variants.get(t.route) ?? variants.set(t.route, new Map()).get(t.route);
    const k = `${t.label}|${t.d}`;
    const v = byRoute.get(k) ?? byRoute.set(k, { l: t.label, d: t.d, patterns: new Map(), heads: new Map(), shapes: new Map() }).get(k);
    const p = list.map((x) => x[1]).join(">");
    v.patterns.set(p, (v.patterns.get(p) ?? 0) + 1);
    v.heads.set(t.head, (v.heads.get(t.head) ?? 0) + 1);
    if (t.shape) v.shapes.set(t.shape, (v.shapes.get(t.shape) ?? 0) + 1);
  }
  const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0];
  const wantShapes = new Set([...variants.values()].flatMap((m) => [...m.values()].map((v) => top(v.shapes)).filter(Boolean)));
  const shapePts = new Map();
  for await (const s of streamFeed(zip, "shapes.txt")) {
    if (!wantShapes.has(s.shape_id)) continue;
    (shapePts.get(s.shape_id) ?? shapePts.set(s.shape_id, []).get(s.shape_id)).push([Number(s.shape_pt_sequence), Number(s.shape_pt_lat), Number(s.shape_pt_lon)]);
  }
  const summaries = [];
  for (const r of routes) {
    const vs = [...(variants.get(r.route_id)?.values() ?? [])].sort((a, b) => a.l.localeCompare(b.l, "en", { numeric: true }) || a.d.localeCompare(b.d));
    if (!vs.length) continue;
    const files = vs.map((v) => {
      const pts = (shapePts.get(top(v.shapes)) ?? []).sort((a, b) => a[0] - b[0]).map(([, la, lo]) => [la, lo]);
      return { l: v.l, d: v.d, h: top(v.heads), stops: top(v.patterns).split(">"), shape: simplify(pts).map(([la, lo]) => [Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5]) };
    });
    out(`routes/${r.route_id}.json`, { v: 1, route: r.route_id, variants: files });
    summaries.push({ id: r.route_id, short: r.route_short_name || r.route_id, name: (r.route_long_name || "").trim(), color: `#${(r.route_color || "555555").toLowerCase()}`, text: `#${(r.route_text_color || "ffffff").toLowerCase()}`, variants: files.map((v) => ({ l: v.l, d: v.d, h: v.h })) });
  }
  summaries.sort((a, b) => a.short.localeCompare(b.short, "en", { numeric: true }));

  // Stops: sign number, name, the directions served, and whether you can board at all.
  const dates = [...new Set([...usedSvc].flatMap((s) => [...services.get(s)]))].sort();
  const dateIdx = new Map(dates.map((d, i) => [d, i]));
  const stops = [];
  for (const s of readFeed(zip, "stops.txt")) {
    if (s.location_type === "1") continue; // terminals as a whole ("places"): buses stop at their platforms
    if (!tripStops.size) break;
    const groups = perStop.get(s.stop_id);
    const dirs = groups ? [...new Set([...groups.keys()].map((k) => k.split("\u0000")[2]).filter(Boolean))].sort().join("") : "";
    stops.push([s.stop_id, s.stop_code || "", s.stop_name.trim(), Math.round(Number(s.stop_lat) * 1e6) / 1e6, Math.round(Number(s.stop_lon) * 1e6) / 1e6, dirs, groups ? 1 : 0]);
  }
  const served = new Set([...tripStops.values()].flatMap((l) => l.map((x) => x[1])));
  const index = {
    v: 1,
    agency: feed.agency,
    generated: new Date().toISOString(),
    ...(zone !== "America/Toronto" && { zone }),
    dates,
    services: Object.fromEntries([...usedSvc].sort().map((s) => [s, [...services.get(s)].map((d) => dateIdx.get(d)).sort((a, b) => a - b)])),
    routes: summaries,
    stops: stops.filter((s) => served.has(s[0])),
  };
  out("index.json", index);
  return { index, rows, dropOnly, noBoarding: index.stops.filter((s) => !s[6]).length };
}

/** Every file of a folder, in order: for the content hash of a bus schedule. */
function hashDir(dir, skip) {
  const h = createHash("sha1");
  const walk = (d) => {
    for (const f of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(d, f.name);
      if (f.isDirectory()) walk(p);
      else {
        h.update(f.name);
        h.update(p === skip.path ? skip.content : readFileSync(p));
      }
    }
  };
  walk(dir);
  return h.digest("hex").slice(0, 8);
}

// ---------- TTC: rapid transit frequencies ----------

/** Streams one file of the zip, line by line (stop_times.txt has millions of rows). */
async function* streamFeed(zip, name) {
  const child = spawn("unzip", ["-p", zip, name], { stdio: ["ignore", "pipe", "ignore"] });
  const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
  let header = null;
  for await (const line of rl) {
    if (!header) {
      header = line.replace(/^\uFEFF/, "").split(",");
      continue;
    }
    if (line) yield Object.fromEntries(line.split(",").map((v, i) => [header[i], v]));
  }
  if (!header) throw new Error(`${name} missing`);
}

const dist = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 80); // km, near Toronto

async function buildTtc(feed, zip) {
  // Every rapid transit line, by name ("Line 5 Eglinton" is light rail, typed like a streetcar).
  const routes = readFeed(zip, "routes.txt").filter((r) => /^Line\s*\d+\b/i.test(r.route_long_name));
  const lineOf = new Map(routes.map((r) => [r.route_id, r.route_short_name]));
  const services = serviceDates(zip);
  const trips = new Map(readFeed(zip, "trips.txt").filter((t) => lineOf.has(t.route_id)).map((t) => [t.trip_id, t]));
  const stops = new Map(readFeed(zip, "stops.txt").map((s) => [s.stop_id, s]));

  const times = new Map(); // trip → [seq, stop, dep]
  for await (const st of streamFeed(zip, "stop_times.txt")) {
    if (!trips.has(st.trip_id)) continue;
    (times.get(st.trip_id) ?? times.set(st.trip_id, []).get(st.trip_id)).push([Number(st.stop_sequence), st.stop_id, gtfsMinutes(st.departure_time || st.arrival_time)]);
  }

  // Service patterns: the set of rapid-transit service_ids running on each date.
  const used = new Set([...trips.values()].map((t) => t.service_id));
  const byDate = new Map();
  for (const [s, ds] of services) if (used.has(s)) for (const d of ds) (byDate.get(d) ?? byDate.set(d, new Set()).get(d)).add(s);
  const dates = [...byDate.keys()].sort();
  const patterns = [];
  const datePattern = dates.map((d) => {
    const key = [...byDate.get(d)].sort((a, b) => Number(a) - Number(b)).join("+");
    if (!patterns.includes(key)) patterns.push(key);
    return patterns.indexOf(key);
  });

  // Departures per platform (stop + line + direction) and service; a trip's last stop is arrival only.
  const deps = new Map(); // key → Map(service → minutes[])
  const platformInfo = new Map(); // key → { stop, line, dir, towards: Map }
  const longest = new Map(); // line → stop sequence of its longest direction-0 trip
  for (const [id, list] of times) {
    const t = trips.get(id);
    const line = lineOf.get(t.route_id);
    list.sort((a, b) => a[0] - b[0]);
    if (t.direction_id === "0" && list.length > (longest.get(line)?.length ?? 0)) longest.set(line, list.map((x) => x[1]));
    for (const [, stop, dep] of list.slice(0, -1)) {
      const key = `${stop}:${line}:${t.direction_id}`;
      if (!platformInfo.has(key)) platformInfo.set(key, { stop, line, dir: Number(t.direction_id), towards: new Map() });
      const toward = towardFromHeadsign(t.trip_headsign);
      const tw = platformInfo.get(key).towards;
      tw.set(toward, (tw.get(toward) ?? 0) + 1);
      const m = deps.get(key) ?? deps.set(key, new Map()).get(key);
      (m.get(t.service_id) ?? m.set(t.service_id, []).get(t.service_id)).push(dep);
    }
  }

  // Stations: platforms grouped by name (the feed has no parent_station), checked for distance.
  const stations = new Map();
  const stationOfStop = new Map();
  for (const [key, p] of platformInfo) {
    const s = stops.get(p.stop);
    const name = ttcStationName(s.stop_name);
    let id = stationSlug(name);
    const here = { lat: Number(s.stop_lat), lon: Number(s.stop_lon) };
    if (stations.has(id) && dist(stations.get(id), here) > 0.8) id = stationSlug(`${name} ${p.line}`); // same name, different place
    const st = stations.get(id) ?? stations.set(id, { id, name, lat: here.lat, lon: here.lon, n: 0, platforms: [] }).get(id);
    st.lat = (st.lat * st.n + here.lat) / (st.n + 1);
    st.lon = (st.lon * st.n + here.lon) / (st.n + 1);
    st.n++;
    st.platforms.push({ key, stop: p.stop, line: p.line, dir: p.dir, toward: [...p.towards].sort((a, b) => b[1] - a[1])[0][0] });
    stationOfStop.set(p.stop, id);
  }

  // An interchange the feed names per line (Line 1 "Bloor", Line 2 "Yonge"): different lines, a short walk
  // apart → one station, named in line order ("Bloor-Yonge").
  const lineSet = (s) => new Set(s.platforms.map((p) => p.line));
  for (const a of [...stations.values()]) {
    for (const b of [...stations.values()]) {
      if (a === b || !stations.has(a.id) || !stations.has(b.id) || dist(a, b) > 0.15) continue;
      const la = lineSet(a);
      if ([...lineSet(b)].some((l) => la.has(l))) continue;
      const [first, second] = Math.min(...la) <= Math.min(...lineSet(b)) ? [a, b] : [b, a];
      const name = `${first.name}-${second.name}`;
      const merged = { id: stationSlug(name), name, lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2, n: 2, platforms: [...first.platforms, ...second.platforms] };
      stations.delete(a.id);
      stations.delete(b.id);
      stations.set(merged.id, merged);
      for (const p of merged.platforms) stationOfStop.set(p.stop, merged.id);
    }
  }

  const service = {};
  for (const [key, m] of deps) {
    service[key] = patterns.map((pat) => platformService(pat.split("+").flatMap((s) => m.get(s) ?? [])));
  }

  const lines = routes
    .filter((r) => longest.has(r.route_short_name))
    .map((r) => {
      const order = [];
      for (const stop of [...longest.get(r.route_short_name), ...[...platformInfo.values()].filter((p) => p.line === r.route_short_name).map((p) => p.stop)]) {
        const id = stationOfStop.get(stop);
        if (id && !order.includes(id)) order.push(id);
      }
      return {
        id: r.route_short_name,
        name: r.route_long_name.replace(/[()]/g, "").replace(/\s+-\s+/g, "-").replace(/\s+/g, " ").trim(),
        color: `#${(r.route_color || "555555").toLowerCase()}`,
        text: `#${(r.route_text_color || "ffffff").toLowerCase()}`,
        stations: order,
      };
    })
    .sort((a, b) => Number(a.id) - Number(b.id));

  return {
    v: 1,
    kind: "frequency",
    agency: "ttc",
    generated: new Date().toISOString(),
    dates,
    datePattern,
    patterns,
    lines,
    stations: [...stations.values()]
      .map((s) => ({ id: s.id, name: s.name, lat: +s.lat.toFixed(6), lon: +s.lon.toFixed(6), platforms: s.platforms }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    service,
  };
}

async function feedUrl(feed) {
  if (feed.url) return feed.url;
  const res = await fetch(feed.catalogue, { headers: { "User-Agent": "transit-schedule-builder" } });
  if (!res.ok) throw new Error(`catalogue: HTTP ${res.status}`);
  const zip = (await res.json()).result?.resources?.find((r) => String(r.format).toUpperCase() === "ZIP");
  if (!zip?.url) throw new Error("catalogue: no ZIP resource");
  return zip.url;
}

// ---------- main ----------

mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "transit-"));
const status = { generated: new Date().toISOString(), today: TODAY, agencies: {} };

/** The previous run's schedule files for an agency (an old single file counts as one). */
function previousSchedules(agency) {
  if (!PREVIOUS) return [];
  const path = join(PREVIOUS, `${agency}.json`);
  if (!existsSync(path)) return [];
  const json = JSON.parse(readFileSync(path, "utf8"));
  if (Array.isArray(json.schedules)) return json.schedules.filter((e) => existsSync(join(PREVIOUS, e.file))).map((e) => ({ ...e, from: join(PREVIOUS, e.file) }));
  return [{ file: `${agency}-${json.dates[0]}-legacy.json`, generated: json.generated, dates: json.dates, from: path }];
}

const linesOf = (data) => data.lines.map((l) => l.id);
const stationList = (data) => data.stations.map((s) => ({ id: s.id, lat: s.lat, lon: s.lon }));

for (const feed of FEEDS) {
  const previous = previousSchedules(feed.agency);
  const newestPrev = previous.toSorted((a, b) => b.generated.localeCompare(a.generated))[0];
  const prevLines = newestPrev ? (feed.kind === "stops" ? JSON.parse(readFileSync(join(newestPrev.from, "index.json"), "utf8")).routes.map((r) => r.id) : linesOf(JSON.parse(readFileSync(newestPrev.from, "utf8")))) : [];
  const report = { source: "previous", errors: [], warnings: [] };
  let entries = previous;
  try {
    if (ONLY && !ONLY.includes(feed.agency)) throw Object.assign(new Error("not rebuilt this run (--only)"), { skipped: true });
    const res = await fetch(await feedUrl(feed), { headers: { "User-Agent": "transit-schedule-builder" } });
    if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
    const zip = join(tmp, `${feed.agency}.zip`);
    writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
    if (feed.kind === "stops") {
      // A folder per schedule, named by its first date and content like the single files.
      const work = join(tmp, `${feed.agency}-build`);
      const { index, rows, dropOnly, noBoarding } = await buildBus(feed, zip, work);
      const check = checkFeed({ agency: feed.agency, dates: index.dates, lines: index.routes.map((r) => r.id), trips: index.routes.length && rows, stations: index.stops.map(([id, , , lat, lon]) => ({ id, lat, lon })) }, TODAY, prevLines);
      report.errors = check.errors;
      report.warnings = check.warnings;
      if (check.errors.length) throw new Error(check.errors.join("; "));
      const { generated, ...content } = index;
      const folder = `${feed.agency}-${index.dates[0]}-${hashDir(work, { path: join(work, "index.json"), content: JSON.stringify(content) })}`;
      if (!previous.some((e) => e.file === folder)) {
        cpSync(work, join(tmp, folder), { recursive: true });
        entries = [...previous, { file: folder, generated, dates: index.dates, from: join(tmp, folder) }];
      }
      report.source = "new";
      report.size = { stops: index.stops.length, routes: index.routes.length, "stop times": rows, "drop-off only": dropOnly, "stops without boarding": noBoarding };
    } else {
      const data = feed.kind === "frequency" ? await buildTtc(feed, zip) : build(feed, zip);
      const trips = feed.kind === "frequency" ? Object.keys(data.service).length : data.trips.length;
      const check = checkFeed({ agency: feed.agency, dates: data.dates, lines: linesOf(data), trips, stations: stationList(data) }, TODAY, prevLines);
      // Shipped zone offsets are only as good as this machine's tz database: an older one would move
      // every western train by an hour, so the last good copy is kept instead.
      if (data.offsets && !(data.tzdata >= MIN_TZDATA)) check.errors.push(`zone offsets need tzdata ${MIN_TZDATA} or later; this machine has ${data.tzdata ?? "none"}`);
      report.errors = check.errors;
      report.warnings = check.warnings;
      if (check.errors.length) throw new Error(check.errors.join("; "));
      // Named by its first date and content, so an unchanged feed keeps its file (and its "generated").
      const { generated, ...content } = data;
      const json = JSON.stringify(data);
      const file = `${feed.agency}-${data.dates[0]}-${createHash("sha1").update(JSON.stringify(content)).digest("hex").slice(0, 8)}.json`;
      if (!previous.some((e) => e.file === file)) {
        writeFileSync(join(tmp, file), json);
        entries = [...previous, { file, generated, dates: data.dates, from: join(tmp, file) }];
      }
      report.source = "new";
      report.size = { [feed.kind === "frequency" ? "platforms" : "trips"]: trips, bytes: json.length };
    }
  } catch (e) {
    if (e.skipped) report.skipped = true;
    else report.errors = report.errors.length ? report.errors : [e.message];
  }
  entries = pruneSchedules(entries, TODAY);
  for (const e of entries) {
    if (feed.kind === "stops") cpSync(e.from, join(OUT, e.file), { recursive: true });
    else copyFileSync(e.from, join(OUT, e.file));
  }
  if (entries.length) writeFileSync(join(OUT, `${feed.agency}.json`), JSON.stringify({ v: 2, agency: feed.agency, kind: feed.kind, schedules: entries.map((e) => ({ file: e.file, generated: e.generated, dates: e.dates })) }));
  else report.source = "none";
  const cover = scheduleCoverage(entries, TODAY);
  report.schedules = entries.map((e) => ({ file: e.file, dates: [e.dates[0], e.dates.at(-1)] }));
  if (entries.length && !cover.covers) report.warnings.push(cover.starts ? `no schedule for today; the next starts ${cover.starts}` : "no schedule for today");
  else if (entries.length && cover.daysLeft < 7) report.warnings.push(`only ${cover.daysLeft} day${cover.daysLeft === 1 ? "" : "s"} left in all (ends ${cover.last})`);
  status.agencies[feed.agency] = report;
  const where = report.source === "new" ? "updated" : report.skipped ? "not rebuilt (--only), copy kept" : report.source === "previous" ? "kept the last good copy" : "NOTHING TO PUBLISH";
  console.log(`${feed.agency}: ${where}; schedules ${report.schedules.map((s) => s.dates.join(" to ")).join(", ") || "none"}${report.size ? ` (${Object.entries(report.size).map(([k, v]) => (k === "bytes" ? `${Math.round(v / 1024)} KB` : `${v} ${k}`)).join(", ")})` : ""}`);
  for (const w of [...new Set(report.warnings)]) console.log(`  warning: ${w}`);
  for (const er of report.errors) console.log(`  error: ${er}`);
}
rmSync(tmp, { recursive: true, force: true });

writeFileSync(join(OUT, "status.json"), JSON.stringify(status, null, 2));
// Also here (not just on main) in case Vercel reads the setting from the branch being pushed.
writeFileSync(join(OUT, "vercel.json"), JSON.stringify({ git: { deploymentEnabled: false } }, null, 2) + "\n");
writeFileSync(
  join(OUT, "README.md"),
  `# Transit schedule data\n\nSchedules for the LifeHQ Transit widget, rebuilt daily from the official GTFS feeds by\n\`scripts/build-transit.mjs\` on main. This branch holds one commit, replaced each day.\n\n## GO Transit and UP Express data\n\n${LEGEND}\n\n${DISCLAIMER}\n\n## TTC data\n\n${TORONTO_ATTRIBUTION}\n\n## VIA Rail data\n\n${CANADA_ATTRIBUTION}\n\n## MiWay data\n\nContains data from the City of Mississauga, used under the City of Mississauga Terms of Use: ${MISSISSAUGA_TERMS} (archived copy: ${MISSISSAUGA_TERMS_ARCHIVED}). Anyone receiving this data from here is bound by those terms. The City has not endorsed this app.\n`,
);

const published = Object.values(status.agencies).filter((a) => a.source !== "none").length;
if (!published) {
  console.error("No agency has data to publish.");
  process.exit(1);
}
