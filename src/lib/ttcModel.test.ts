// TTC logic, on made-up data (no real feed). Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decodeFeed, encodeMessage } from "./gtfsRealtime.ts";
import {
  splitLineStatus,
  badgeText,
  clockMinutes,
  directionNow,
  everyLabel,
  lineAlerts,
  liveAt,
  middleGaps,
  platformService,
  stationSlug,
  towardFromHeadsign,
  ttcStationName,
  type PlatformService,
  type TtcData,
} from "./ttcModel.ts";

describe("station names", () => {
  it("strips the platform and 'Station'", () => {
    assert.equal(ttcStationName("Sheppard-Yonge Station - Eastbound Platform"), "Sheppard-Yonge");
    assert.equal(ttcStationName("Sheppard-Yonge Station - Subway Platform"), "Sheppard-Yonge");
    assert.equal(ttcStationName("York University - Northbound Platform"), "York University");
    assert.equal(ttcStationName("Union Station - Northbound Platform Towards Finch"), "Union");
    assert.equal(ttcStationName("Sloane Station Westbound Platform"), "Sloane");
    assert.equal(ttcStationName("Finch West Station LRT Platform"), "Finch West");
    assert.equal(ttcStationName("Aga Khan Park & Museum Station Eastbound Platform"), "Aga Khan Park & Museum");
  });
  it("reads where a train is going from its headsign", () => {
    assert.equal(towardFromHeadsign("Line 1 (Yonge-University) towards Vaughan Metropolitan Centre Station"), "Vaughan Metropolitan Centre");
    assert.equal(towardFromHeadsign("Line 6 Finch West towards Humber College"), "Humber College");
  });
  it("makes stable ids", () => {
    assert.equal(stationSlug("Sheppard-Yonge"), "sheppard-yonge");
    assert.equal(stationSlug("Aga Khan Park & Museum"), "aga-khan-park-and-museum");
  });
});

describe("how often", () => {
  it("uses the middle 80% of gaps, so one odd gap doesn't stretch it", () => {
    const gaps = [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 20, 3];
    assert.deepEqual(middleGaps(gaps), { lo: 4, mid: 4, hi: 4 });
  });
  it("shows one number when the range is a minute or less, else the range", () => {
    assert.equal(everyLabel([0, 4, 4, 5]), "Every 4 min");
    assert.equal(everyLabel([0, 3, 4, 6]), "Every 3–6 min");
  });
  it("gives each time of day its own frequency, with the actual first and last train", () => {
    // 6:00–9:00 every 3 min, then every 6 min until 25:30 (1:30 a.m.).
    const deps: number[] = [];
    for (let m = 360; m < 540; m += 3) deps.push(m);
    for (let m = 540; m <= 1530; m += 6) deps.push(m);
    const s = platformService(deps)!;
    assert.equal(s.first, 360);
    assert.equal(s.last, 1530);
    assert.equal(everyLabel(s.bands.find((b) => b[0] === 7 * 60)!), "Every 3 min");
    assert.equal(everyLabel(s.bands.find((b) => b[0] === 9 * 60)!), "Every 6 min");
  });
});

describe("a station right now", () => {
  const weekday: PlatformService = { first: 360, last: 1530, bands: [[0, 5, 5, 6], [7 * 60, 2, 3, 4], [22 * 60, 5, 5, 6]] };
  const sunday: PlatformService = { first: 480, last: 1530, bands: [[0, 5, 5, 6], [22 * 60, 5, 5, 6]] };
  const nye: PlatformService = { first: 360, last: 1680, bands: [[0, 5, 5, 6]] }; // New Year's Eve runs to 4:00 a.m.
  const days: Record<string, PlatformService> = { "2027-01-01": sunday, "2026-12-31": nye, "2026-12-30": weekday, "2026-12-27": sunday, "2026-12-28": weekday, "2026-12-26": weekday };
  const lookup = (d: string) => days[d] ?? null;

  it("open: how often now", () => {
    const r = directionNow(lookup, "2026-12-30", 8 * 60);
    assert.equal(r.state, "open");
    if (r.state === "open") assert.equal(everyLabel(r.band), "Every 2–4 min");
  });
  it("late evening shows that day's actual last train", () => {
    const r = directionNow(lookup, "2026-12-30", 22 * 60 + 30);
    assert.ok(r.state === "open" && r.showLast && r.last === 1530 && r.serviceDate === "2026-12-30");
  });
  it("after midnight the previous day's service still counts", () => {
    const r = directionNow(lookup, "2026-12-31", 60); // 1:00 a.m. Dec 31, on Dec 30's service (last 1:30)
    assert.ok(r.state === "open" && r.serviceDate === "2026-12-30" && r.last === 1530);
  });
  it("New Year's Eve has its own last train, after midnight", () => {
    const r = directionNow(lookup, "2027-01-01", 3 * 60); // 3:00 a.m. Jan 1, still on Dec 31's schedule
    assert.ok(r.state === "open" && r.serviceDate === "2026-12-31" && r.last === 1680);
  });
  it("overnight: closed, with the first train", () => {
    const r = directionNow(lookup, "2026-12-28", 2 * 60); // 2:00 a.m. Mon, after Sunday's last (1:30)
    assert.deepEqual(r, { state: "closed", next: { serviceDate: "2026-12-28", minutes: 360 } });
  });
  it("Sunday morning opens later", () => {
    const r = directionNow(lookup, "2026-12-27", 7 * 60 + 30);
    assert.deepEqual(r, { state: "closed", next: { serviceDate: "2026-12-27", minutes: 480 } });
  });
  it("a platform with no trains that day: closed until its next service", () => {
    assert.deepEqual(directionNow(lookup, "2026-12-29", 12 * 60), { state: "closed", next: { serviceDate: "2026-12-30", minutes: 360 } });
  });
});

describe("live arrivals", () => {
  const now = 1_800_000_000;
  const feed = {
    timestamp: now - 20,
    arrivals: [
      { route: "1", stop: "P1", time: now + 120 },
      { route: "1", stop: "P1", time: now - 30 },
      { route: "1", stop: "P1", time: now + 420 },
      { route: "1", stop: "P1", time: now + 900 },
      { route: "1", stop: "P1", time: now + 4000 },
      { route: "1", stop: "P2", time: now + 60 },
      { route: "6", stop: "P6", time: now + 60 },
    ],
  };
  it("next 2–3, dropping passed times and any over an hour away", () => {
    assert.deepEqual(liveAt(feed, "1", "P1", now)?.map((t) => (t - now) / 60), [2, 7, 15]);
  });
  it("ignores a feed over 2 minutes old", () => {
    assert.equal(liveAt({ ...feed, timestamp: now - 121 }, "1", "P1", now), null);
  });
  it("falls back to the schedule with fewer than 2 trains", () => {
    assert.equal(liveAt(feed, "1", "P2", now), null);
  });
  it("never for Lines 5 and 6 (scheduled frequency there)", () => {
    assert.equal(liveAt(feed, "6", "P6", now), null);
  });
});

describe("alerts", () => {
  it("status rows: lines with alerts on their own, the rest share one row", () => {
    const lines = ["1", "2", "4", "5", "6"].map((id) => ({ id }));
    const ids = (r: { affected: { id: string }[]; clear: { id: string }[] }) => [r.affected.map((l) => l.id).join(), r.clear.map((l) => l.id).join()];
    assert.deepEqual(ids(splitLineStatus(lines, [])), ["", "1,2,4,5,6"]);
    assert.deepEqual(ids(splitLineStatus(lines, [{ line: "2", timing: "current" }, { line: "4", timing: "planned" }, { line: "2", timing: "current" }])), ["2", "1,4,5,6"]);
    assert.deepEqual(ids(splitLineStatus(lines, lines.map((l) => ({ line: l.id, timing: "current" })))), ["1,2,4,5,6", ""], "every line affected: no shared row");
  });

  const data: Pick<TtcData, "lines" | "stations"> = {
    lines: [{ id: "2", name: "Line 2", color: "#008000", text: "#fff", stations: ["a", "b", "c", "d"] }],
    stations: ["a", "b", "c", "d"].map((id, i) => ({
      id,
      name: ["St George", "Bay", "Bloor-Yonge", "Broadview"][i],
      lat: 43.6,
      lon: -79.4 + i / 100,
      platforms: [{ key: `${id}E:2:0`, stop: `${id}E`, line: "2", dir: 0, toward: "Kennedy" }, { key: `${id}W:2:1`, stop: `${id}W`, line: "2", dir: 1, toward: "Kipling" }],
    })),
  };
  it("summarises a closure by its end stations, in line order", () => {
    const [a] = lineAlerts(
      [{ id: "9", periods: [], routes: [], stops: ["dW", "bE", "aE", "cW"].map((stop) => ({ route: "2", stop })), effect: "NO_SERVICE", header: "Line 2 Bloor-Danforth: No service between St George and Broadview", description: "" }],
      data,
    );
    assert.equal(a.summary, "No service: St George to Broadview");
    assert.ok(a.closure);
    assert.deepEqual(a.stations, ["a", "b", "c", "d"]);
  });
  it("names a single station", () => {
    const [a] = lineAlerts([{ id: "2", periods: [], routes: [], stops: [{ route: "2", stop: "cE" }], effect: "REDUCED_SERVICE", header: "", description: "" }], data);
    assert.equal(a.summary, "Reduced service at Bloor-Yonge");
    assert.equal(a.closure, false);
  });
  it("falls back to the headline without its line prefix", () => {
    const [a] = lineAlerts([{ id: "1", periods: [], routes: ["2"], stops: [], effect: "SIGNIFICANT_DELAYS", header: "Line 2 Bloor-Danforth: Delays of up to 10 minutes", description: "" }], data);
    assert.equal(a.summary, "Delays of up to 10 minutes");
  });
});

describe("GTFS-realtime decoding", () => {
  it("reads the timestamp, arrivals and alerts", () => {
    const bytes = encodeMessage([
      [1, [[1, "2.0"], [3, 1_800_000_000]]],
      [2, [[1, "t1"], [3, [[1, [[1, "trip"], [5, "1"]]], [2, [[4, "P1"], [2, [[2, 1_800_000_120]]]]], [2, [[4, "P2"], [3, [[2, 1_800_000_300]]]]]]]]],
      [2, [[1, "a1"], [5, [[1, [[1, 1_799_999_000], [2, 1_800_100_000]]], [5, [[2, "2"], [5, "aE"]]], [7, 1], [10, [[1, [[1, "Line 2: No service"], [2, "en"]]]]]]]]],
    ]);
    const f = decodeFeed(bytes);
    assert.equal(f.timestamp, 1_800_000_000);
    assert.deepEqual(f.arrivals, [{ route: "1", stop: "P1", time: 1_800_000_120 }, { route: "1", stop: "P2", time: 1_800_000_300 }]);
    assert.equal(f.alerts[0].effect, "NO_SERVICE");
    assert.deepEqual(f.alerts[0].stops, [{ route: "2", stop: "aE" }]);
    assert.equal(f.alerts[0].header, "Line 2: No service");
  });
  it("rejects a truncated feed", () => {
    assert.throws(() => decodeFeed(new Uint8Array([0x0a, 0x05, 0x01])));
  });
});

describe("display", () => {
  it("picks the readable text colour for a line badge", () => {
    assert.equal(badgeText("#ff8000"), "#000000"); // orange: white fails
    assert.equal(badgeText("#808080"), "#000000");
    assert.equal(badgeText("#008000"), "#ffffff");
    assert.equal(badgeText("#d5c82b"), "#000000");
  });
  it("formats times past midnight", () => {
    assert.equal(clockMinutes(1530), "1:30 a.m.");
    assert.equal(clockMinutes(360), "6:00 a.m.");
    assert.equal(clockMinutes(1439), "11:59 p.m.");
    assert.equal(clockMinutes(720), "12:00 p.m.");
  });
});
