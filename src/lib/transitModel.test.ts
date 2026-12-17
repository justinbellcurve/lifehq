// Pure transit logic, on made-up data (no real feed, no real stations). Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addDays,
  checkFeed,
  cleanName,
  coverage,
  departuresFor,
  gtfsMinutes,
  indexData,
  instantOf,
  lineTree,
  linkThroughTrips,
  onWallDate,
  pickSchedule,
  pruneSchedules,
  scheduleCoverage,
  ridesFor,
  skippedStops,
  tripDetail,
  wallAt,
  type FeedSummary,
  type RawTrip,
  type TransitData,
} from "./transitModel.ts";

const Z = "America/Toronto";
const hhmm = (ms: number) => {
  const m = wallAt(ms, Z).minutes;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

describe("dates and times", () => {
  it("reads after-midnight GTFS times", () => {
    assert.equal(gtfsMinutes("25:10:00"), 1510);
    assert.equal(gtfsMinutes("07:05:00"), 425);
  });

  it("puts 25:10 on the next calendar day, in Toronto", () => {
    const ms = instantOf("2027-03-05", 1510, Z);
    assert.deepEqual(wallAt(ms, Z), { date: "2027-03-06", minutes: 70 });
  });

  it("keeps scheduled wall times across DST changes", () => {
    // Spring forward (Mar 14, 2027) and fall back (Nov 7, 2027): 7:00 stays 7:00 local.
    for (const day of ["2027-03-14", "2027-11-07"]) assert.equal(hhmm(instantOf(day, 420, Z)), "07:00");
    // The two 7:00s are 23 h / 25 h apart from the day before.
    assert.equal((instantOf("2027-03-14", 420, Z) - instantOf("2027-03-13", 420, Z)) / 3_600_000, 23);
    assert.equal((instantOf("2027-11-07", 420, Z) - instantOf("2027-11-06", 420, Z)) / 3_600_000, 25);
  });

  it("doesn't depend on the device's zone", () => {
    const before = process.env.TZ;
    process.env.TZ = "Asia/Tokyo";
    try {
      assert.equal(hhmm(instantOf("2027-01-10", 8 * 60 + 15, Z)), "08:15");
    } finally {
      process.env.TZ = before;
    }
  });

  it("adds days across months", () => {
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(addDays("2027-03-01", -1), "2027-02-28");
  });
});

describe("feed checks (3)", () => {
  const today = "2027-01-10";
  const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));
  const feed = (over: Partial<FeedSummary>): FeedSummary => ({
    agency: "xx",
    dates: days("2027-01-01", 30),
    lines: ["AA", "BB"],
    trips: 100,
    stations: [{ id: "S1", lat: 43.6, lon: -79.5 }],
    ...over,
  });

  it("passes a feed that covers today", () => {
    assert.deepEqual(checkFeed(feed({}), today, ["AA", "BB"]), { errors: [], warnings: [] });
  });

  it("only warns when fewer than 7 days are left (a short feed is still published)", () => {
    const r = checkFeed(feed({ dates: days("2027-01-05", 8) }), today); // ends Jan 12: 3 days left
    assert.deepEqual(r.errors, []);
    assert.match(r.warnings[0], /3 days left/);
  });

  it("rejects a feed that has already ended", () => {
    const r = checkFeed(feed({ dates: days("2026-12-01", 30) }), today);
    assert.match(r.errors[0], /already ended/);
  });

  it("accepts a feed published early, with a warning (kept beside the current one)", () => {
    const r = checkFeed(feed({ dates: days("2027-01-20", 14) }), today);
    assert.deepEqual(r.errors, []);
    assert.match(r.warnings[0], /starts 2027-01-20/);
  });

  it("warns, but doesn't fail, when a line goes missing", () => {
    const r = checkFeed(feed({ lines: ["AA"] }), today, ["AA", "BB"]);
    assert.deepEqual(r.errors, []);
    assert.match(r.warnings[0], /BB/);
  });

  it("rejects empty feeds and stations without coordinates", () => {
    assert.ok(checkFeed(feed({ trips: 0 }), today).errors.length);
    assert.ok(checkFeed(feed({ stations: [{ id: "S9", lat: NaN, lon: -79 }] }), today).errors[0].includes("S9"));
  });

  it("tells the widget a feed is out of date", () => {
    assert.equal(coverage(days("2026-12-01", 30), today).covers, false);
    assert.deepEqual(coverage(days("2027-01-01", 12), today), { covers: true, first: "2027-01-01", last: "2027-01-12", daysLeft: 3 });
  });
});

describe("through trains (1)", () => {
  const t = (id: string, line: string, block: string, first: [string, number], last: [string, number], service = "D1"): RawTrip => ({
    id,
    service,
    block,
    line,
    firstStop: first[0],
    firstDep: first[1],
    lastStop: last[0],
    lastArr: last[1],
  });

  it("links a train that changes line at the hub within 15 minutes", () => {
    const trips = [t("w1", "WEST", "b1", ["W9", 400], ["HUB", 460]), t("e1", "EAST", "b1", ["HUB", 465], ["E9", 530])];
    assert.deepEqual(linkThroughTrips(trips, "HUB"), [["w1", "e1"]]);
  });

  it("never links a train turning back on its own line", () => {
    const trips = [t("w1", "WEST", "b1", ["W9", 400], ["HUB", 460]), t("w2", "WEST", "b1", ["HUB", 470], ["W9", 530])];
    assert.deepEqual(linkThroughTrips(trips, "HUB"), []);
  });

  it("needs the same block and service, and a short gap", () => {
    const trips = [
      t("w1", "WEST", "b1", ["W9", 400], ["HUB", 460]),
      t("e1", "EAST", "b2", ["HUB", 465], ["E9", 530]), // other block
      t("e2", "EAST", "b1", ["HUB", 465], ["E9", 530], "D2"), // other service
      t("e3", "EAST", "b1", ["HUB", 480], ["E9", 540]), // 20 min later
    ];
    assert.deepEqual(linkThroughTrips(trips, "HUB"), []);
  });

  it("links each trip once, to the earliest that fits", () => {
    const trips = [
      t("w1", "WEST", "b1", ["W9", 400], ["HUB", 460]),
      t("e1", "EAST", "b1", ["HUB", 470], ["E9", 530]),
      t("e2", "EAST", "b1", ["HUB", 466], ["E9", 520]),
    ];
    assert.deepEqual(linkThroughTrips(trips, "HUB"), [["w1", "e2"]]);
  });

  // A small network: WEST runs W2 > W1 > HUB, EAST runs HUB > E1 > E2; one train runs through.
  const data: TransitData = {
    v: 1,
    agency: "xx",
    generated: "",
    dates: ["2027-01-10", "2027-01-11"],
    hub: "HUB",
    lines: [
      { id: "WEST", name: "West", color: "#000000", text: "#ffffff" },
      { id: "EAST", name: "East", color: "#000000", text: "#ffffff" },
    ],
    stations: ["W2", "W1", "HUB", "E1", "E2"].map((id) => ({ id, name: id, lat: 43, lon: -79 })),
    patterns: [
      ["W2", "W1", "HUB"],
      ["HUB", "E1", "E2"],
      ["W2", "HUB"],
    ],
    trips: [
      { k: "100", l: "WEST", d: 1, h: "HUB", p: 0, t: [480, 490, 505], s: [0, 1] },
      { k: "200", l: "EAST", d: 0, h: "E2", p: 1, t: [510, 520, 530], s: [0, 1] },
      { k: "300", l: "WEST", d: 1, h: "HUB", p: 2, t: [600, 620], s: [0], x: ["W1"] },
      { k: "400", l: "EAST", d: 0, h: "E2", p: 1, t: [1500, 1510, 1520], s: [0] }, // 25:00, after midnight
    ],
    links: [[0, 1, [0]]], // 100 runs through as 200 on the 10th only
  };
  const ix = indexData(data);

  it("finds a ride across the hub only on the days the train runs through", () => {
    const r = ridesFor(ix, "W1", "E2", "2027-01-10", Z);
    assert.equal(r.length, 1);
    assert.equal(r[0].via, "EAST");
    assert.equal(hhmm(r[0].dep), "08:10");
    assert.equal(hhmm(r[0].arr), "08:50");
    assert.equal(r[0].minutes, 40);
    assert.deepEqual(ridesFor(ix, "W1", "E2", "2027-01-11", Z), []);
  });

  it("shows where a through train continues", () => {
    const d = tripDetail(ix, "100", "2027-01-10", Z)!;
    assert.deepEqual(d.continuesAt, { station: "HUB", line: "EAST", dest: "E2", trip: "200" });
    assert.equal(tripDetail(ix, "100", "2027-01-11", Z)!.continuesAt, undefined);
    assert.equal(departuresFor(ix, "W1", "2027-01-10", Z)[0].continues?.line, "EAST");
  });

  it("lists a train only if it stops at both stations (express trains pass)", () => {
    assert.deepEqual(
      ridesFor(ix, "W2", "W1", "2027-01-10", Z).map((r) => r.trip),
      ["100"],
    );
    assert.deepEqual(
      ridesFor(ix, "W2", "HUB", "2027-01-10", Z).map((r) => r.trip),
      ["100", "300"],
    );
    assert.equal(ridesFor(ix, "W2", "HUB", "2027-01-10", Z)[1].express, true);
  });

  it("puts after-midnight trains on the next day's board", () => {
    const board = onWallDate("2027-01-11", (s) => departuresFor(ix, "HUB", s, Z), (d) => d.dep, Z);
    assert.ok(board.some((d) => d.trip === "400" && d.service === "2027-01-10" && hhmm(d.dep) === "01:00"));
    const prev = onWallDate("2027-01-10", (s) => departuresFor(ix, "HUB", s, Z), (d) => d.dep, Z);
    assert.ok(!prev.some((d) => d.trip === "400"));
  });

  it("marks direction toward or away from the hub", () => {
    assert.equal(departuresFor(ix, "W1", "2027-01-10", Z)[0].dir, "in");
    assert.equal(departuresFor(ix, "E1", "2027-01-10", Z)[0].dir, "out");
  });
});

describe("express trains (4)", () => {
  it("marks stops a train passes that another makes between the same two stops", () => {
    const local = ["A", "B", "C", "D"];
    const express = ["A", "D"];
    assert.deepEqual(skippedStops([local, express]), [[], ["B", "C"]]);
  });

  it("doesn't count another branch as skipped", () => {
    // Trunk A > B, then one branch B > WH > N1 and another B > HC.
    const toWestHarbour = ["A", "B", "WH", "N1"];
    const toHamiltonCentre = ["A", "B", "HC"];
    assert.deepEqual(skippedStops([toWestHarbour, toHamiltonCentre]), [[], []]);
  });

  it("only compares trains going the same way", () => {
    assert.deepEqual(skippedStops([["A", "B", "C"], ["C", "A"]]), [[], []]);
  });
});

describe("names", () => {
  it("drops the agency's brand from station and destination names", () => {
    assert.equal(cleanName("Hamilton GO Centre"), "Hamilton Centre");
    assert.equal(cleanName("Weston GO/UP"), "Weston");
    assert.equal(cleanName("UP Express Union Station"), "Union Station");
    assert.equal(cleanName("LW - Union Station GO"), "Union Station");
    assert.equal(cleanName("UP Express Pearson Airport"), "Pearson Airport");
    assert.equal(cleanName("Durham College Oshawa GO"), "Durham College Oshawa");
  });
});

describe("a network without a hub", () => {
  // A made-up two-direction subway line: A–B–C–D, direction_id 0 = toward D.
  const data: TransitData = {
    v: 1,
    agency: "s",
    generated: "2026-01-01T00:00:00Z",
    dates: ["2026-03-02"],
    hub: null,
    lines: [{ id: "1", name: "Line 1", color: "#888888", text: "#000000" }],
    stations: ["A", "B", "C", "D"].map((id, i) => ({ id, name: `Station ${id}`, lat: 43 + i / 100, lon: -79 })),
    patterns: [["A", "B", "C", "D"], ["D", "C", "B", "A"], ["B", "C", "D"]],
    trips: [
      { k: "t1", l: "1", d: 0, h: "Station D", p: 0, t: [600, 602, 604, 606], s: [0] },
      { k: "t2", l: "1", d: 1, h: "Station A", p: 1, t: [610, 612, 614, 616], s: [0] },
      { k: "t3", l: "1", d: 0, h: "Station D", p: 2, t: [620, 622, 624], s: [0] },
    ],
    links: [],
  };
  const ix = indexData(data);
  it("takes directions from direction_id", () => {
    const deps = departuresFor(ix, "B", "2026-03-02");
    assert.deepEqual(deps.map((d) => [d.trip, d.dir, d.dirId]), [["t1", "out", 0], ["t2", "in", 1], ["t3", "out", 0]]);
  });
  it("draws the line from its busiest end, one direction", () => {
    assert.deepEqual(lineTree(data, "1"), { root: "A", children: { A: ["B"], B: ["C"], C: ["D"] } });
  });
  it("finds rides both ways", () => {
    assert.deepEqual(ridesFor(ix, "C", "A", "2026-03-02").map((r) => r.trip), ["t2"]);
  });
});

describe("schedules side by side", () => {
  const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));
  // This month's file, then next month's (published early), then a re-issue of next month's.
  const current = { file: "x-1", generated: "2026-12-01T00:00:00Z", dates: days("2026-12-06", 14) }; // Dec 6–19
  const upcoming = { file: "x-2", generated: "2026-12-11T00:00:00Z", dates: days("2026-12-20", 14) }; // Dec 20–Jan 2

  it("picks by date, never mixing files", () => {
    assert.equal(pickSchedule([current, upcoming], "2026-12-16")?.file, "x-1");
    assert.equal(pickSchedule([current, upcoming], "2026-12-20")?.file, "x-2");
    assert.equal(pickSchedule([current, upcoming], "2027-01-03"), null);
  });

  it("keeps the current file while it still has dates; drops it after its last date", () => {
    assert.deepEqual(pruneSchedules([current, upcoming], "2026-12-16").map((e) => e.file), ["x-1", "x-2"]);
    assert.deepEqual(pruneSchedules([current, upcoming], "2026-12-19").map((e) => e.file), ["x-1", "x-2"]);
    assert.deepEqual(pruneSchedules([current, upcoming], "2026-12-20").map((e) => e.file), ["x-2"]);
  });

  it("a daily feed replaces yesterday's copy (the newer file covers every remaining date)", () => {
    const yesterday = { file: "go-1", generated: "2026-12-15T09:00:00Z", dates: days("2026-12-03", 30) };
    const today = { file: "go-2", generated: "2026-12-16T09:00:00Z", dates: days("2026-12-03", 31) };
    assert.deepEqual(pruneSchedules([yesterday, today], "2026-12-16").map((e) => e.file), ["go-2"]);
    assert.equal(pickSchedule([yesterday, today], "2026-12-20")?.file, "go-2");
  });

  it("a newer file that covers fewer dates leaves the older one for the rest", () => {
    const older = { file: "a", generated: "2026-12-01T00:00:00Z", dates: days("2026-12-10", 20) };
    const newer = { file: "b", generated: "2026-12-12T00:00:00Z", dates: days("2026-12-10", 10) };
    assert.deepEqual(pruneSchedules([older, newer], "2026-12-16").map((e) => e.file), ["a", "b"]);
    assert.equal(pickSchedule([older, newer], "2026-12-18")?.file, "b");
    assert.equal(pickSchedule([older, newer], "2026-12-25")?.file, "a");
  });

  it("says when the next schedule starts if today has none", () => {
    assert.equal(scheduleCoverage([upcoming], "2026-12-16").starts, "2026-12-20");
    assert.equal(scheduleCoverage([current, upcoming], "2026-12-16").starts, null);
  });
});
