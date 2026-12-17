#!/usr/bin/env node
/*
 * Builds the Transit widget's schedule data from the agencies' official GTFS feeds: rail only, each
 * distinct trip stored once with the dates it runs, through trains linked, express stops marked.
 * Run daily by .github/workflows/transit-data.yml, which publishes the output to the `transit-data`
 * branch (main never changes, so Vercel doesn't redeploy).
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/build-transit.mjs --out <dir> [--previous <dir>] [--today YYYY-MM-DD]
 *
 * Each agency is checked on its own (checkFeed): a feed that fails to download or looks broken keeps
 * the last good copy from --previous, and never blocks the other agencies. Needs `unzip` (macOS and
 * the GitHub runners have it). Node 23.6+ (it imports the TypeScript model directly).
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkFeed, cleanName, gtfsMinutes, linkThroughTrips, skippedStops, wallAt } from "../src/lib/transitModel.ts";

const FEEDS = [
  { agency: "go", url: "https://assets.metrolinx.com/raw/upload/Documents/Metrolinx/Open%20Data/GO-GTFS.zip", hub: "UN" },
  { agency: "up", url: "https://assets.metrolinx.com/raw/upload/Documents/Metrolinx/Open%20Data/UP-GTFS.zip", hub: "UN", lineNames: { UP: "Union–Pearson" } },
];
const RAIL = 2;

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
  const lineOf = new Map(routes.map((r) => [r.route_id, r.route_short_name || r.route_id]));
  const lines = [...new Map(routes.map((r) => [lineOf.get(r.route_id), r])).values()].map((r) => {
    const id = lineOf.get(r.route_id);
    return {
      id,
      name: feed.lineNames?.[id] ?? cleanName(r.route_long_name || id),
      color: `#${(r.route_color || "555555").toLowerCase()}`,
      text: `#${(r.route_text_color || "ffffff").toLowerCase()}`,
    };
  });

  const services = serviceDates(zip);
  const raw = readFeed(zip, "trips.txt").filter((t) => lineOf.has(t.route_id));
  const rawById = new Map(raw.map((t) => [t.trip_id, t]));

  // Stop times of the rail trips only (the file is big: stream through it once).
  const times = new Map();
  for (const st of readFeed(zip, "stop_times.txt")) {
    if (!rawById.has(st.trip_id)) continue;
    if (st.pickup_type === "1" && st.drop_off_type === "1") continue; // passes without stopping
    (times.get(st.trip_id) ?? times.set(st.trip_id, []).get(st.trip_id)).push(st);
  }
  for (const list of times.values()) list.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));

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
    const sig = JSON.stringify([lineOf.get(t.route_id), t.trip_headsign, t.direction_id, stops, dep, arr]);
    let d = distinct.get(sig);
    if (!d) {
      d = { line: lineOf.get(t.route_id), dir: Number(t.direction_id) || 0, head: cleanName(t.trip_headsign || ""), stops, dep, arr, dates: new Set(), number: t.trip_id.split("-").at(-1) };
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
  const stations = readFeed(zip, "stops.txt")
    .filter((s) => usedStops.has(s.stop_id))
    .map((s) => ({ id: s.stop_id, name: cleanName(s.stop_name), lat: Number(s.stop_lat), lon: Number(s.stop_lon) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    v: 1,
    agency: feed.agency,
    generated: new Date().toISOString(),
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
    })),
    links: [...links].filter(([, s]) => s.size).map(([k, s]) => [...k.split(">").map(Number), [...s].sort((x, y) => x - y)]),
  };
}

// ---------- main ----------

mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "transit-"));
const status = { generated: new Date().toISOString(), today: TODAY, agencies: {} };

for (const feed of FEEDS) {
  const file = `${feed.agency}.json`;
  const prevPath = PREVIOUS ? join(PREVIOUS, file) : null;
  const previous = prevPath && existsSync(prevPath) ? JSON.parse(readFileSync(prevPath, "utf8")) : null;
  const report = { source: "new", errors: [], warnings: [] };
  try {
    const res = await fetch(feed.url, { headers: { "User-Agent": "transit-schedule-builder" } });
    if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
    const zip = join(tmp, `${feed.agency}.zip`);
    writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
    const data = build(feed, zip);
    const check = checkFeed(
      { agency: feed.agency, dates: data.dates, lines: data.lines.map((l) => l.id), trips: data.trips.length, stations: data.stations },
      TODAY,
      previous?.lines?.map((l) => l.id) ?? [],
    );
    report.errors = check.errors;
    report.warnings = check.warnings;
    if (check.errors.length) throw new Error(check.errors.join("; "));
    writeFileSync(join(OUT, file), JSON.stringify(data));
    report.trips = data.trips.length;
    report.dates = [data.dates[0], data.dates.at(-1)];
    report.bytes = JSON.stringify(data).length;
  } catch (e) {
    report.errors = report.errors.length ? report.errors : [e.message];
    if (previous) {
      copyFileSync(prevPath, join(OUT, file));
      report.source = "previous";
      report.dates = [previous.dates[0], previous.dates.at(-1)];
    } else report.source = "none";
  }
  status.agencies[feed.agency] = report;
  const where = report.source === "new" ? "updated" : report.source === "previous" ? "kept the last good copy" : "NOTHING TO PUBLISH";
  console.log(`${feed.agency}: ${where}${report.trips ? ` (${report.trips} trips, ${report.dates.join(" to ")}, ${Math.round(report.bytes / 1024)} KB)` : ""}`);
  for (const w of report.warnings) console.log(`  warning: ${w}`);
  for (const er of report.errors) console.log(`  error: ${er}`);
}
rmSync(tmp, { recursive: true, force: true });

writeFileSync(join(OUT, "status.json"), JSON.stringify(status, null, 2));
// Also here (not just on main) in case Vercel reads the setting from the branch being pushed.
writeFileSync(join(OUT, "vercel.json"), JSON.stringify({ git: { deploymentEnabled: false } }, null, 2) + "\n");
writeFileSync(
  join(OUT, "README.md"),
  `# Transit schedule data\n\nRail schedules for the LifeHQ Transit widget, rebuilt daily from the official GTFS feeds by\n\`scripts/build-transit.mjs\` on main. This branch holds one commit, replaced each day.\n\n${LEGEND}\n\n${DISCLAIMER}\n`,
);

const published = Object.values(status.agencies).filter((a) => a.source !== "none").length;
if (!published) {
  console.error("No agency has data to publish.");
  process.exit(1);
}
