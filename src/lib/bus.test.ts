// Buses (MiWay's shape) on made-up data: no real stops, routes or trips.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  busLabel,
  boundName,
  departuresBetween,
  departuresOn,
  deltas,
  destinationOf,
  encodeTrips,
  tripIds,
  directionOf,
  groupArrivals,
  indexLive,
  liveStatus,
  mergeLive,
  nearestStops,
  searchStops,
  servicesByDate,
  stopDirections,
  upcomingArrivals,
  type BusIndex,
  type BusLiveFeed,
  type BusStopFile,
  type BusStopRow,
} from "./busModel.ts";
import { instantOf } from "./transitModel.ts";

const ZONE = "America/Toronto";
const h = (hours: number, minutes = 0) => hours * 60 + minutes;
const at = (date: string, minutes: number) => instantOf(date, minutes, ZONE);
const sec = (ms: number) => Math.floor(ms / 1000);

// Weekdays, Sunday and a holiday each run their own service, as calendar dates.
const index: Pick<BusIndex, "dates" | "services"> = {
  dates: ["2027-03-05", "2027-03-06", "2027-03-07", "2027-03-08"], // Fri, Sat, Sun, Mon (a holiday)
  services: { WKDY: [0], SAT: [1], SUN: [2], HOL: [3] },
};
const byDate = servicesByDate(index);

/** One stop: route 7 both ways, its 7A branch, and a loop that passes the stop twice (seq 2 and 9). */
const stop: BusStopFile = {
  v: 1,
  stop: "S1",
  groups: [
    { r: "7", l: "7", d: "E", h: "7 E Elm To Harbour", s: { WKDY: { t: deltas([h(8), h(8, 15), h(24, 10)]), i: ["T1", "T2", "T3"], q: [4, 4, 4] }, SUN: { t: deltas([h(10)]), i: ["T20"], q: [4] }, HOL: { t: deltas([h(11)]), i: ["T30"], q: [4] } } },
    { r: "7", l: "7A", d: "E", h: "7A E Elm To Quarry", s: { WKDY: { t: deltas([h(8, 5)]), i: ["T4"], q: [3] } } },
    { r: "7", l: "7", d: "W", h: "7 W Elm To Ridge", s: { WKDY: { t: deltas([h(8, 2)]), i: ["T5"], q: [6] } } },
    { r: "9", l: "9", d: "L", h: "9 L Pine Loop", s: { WKDY: { t: deltas([h(8, 1), h(8, 40)]), i: ["T6", "T6"], q: [2, 9] } } },
  ],
};

const FRI = "2027-03-05";
const live = (feed: Partial<BusLiveFeed> & { timestamp: number }) => indexLive({ trips: [], vehicles: [], ...feed });

describe("files", () => {
  it("stores plain-number trip IDs as numbers, others as they are", () => {
    assert.deepEqual(encodeTrips(["30841922", "30841925", "30841923"]), { n: [30841922, 3, -2] });
    assert.deepEqual(tripIds({ t: [], q: [], ...encodeTrips(["30841922", "30841925"]) }), ["30841922", "30841925"]);
    assert.deepEqual(encodeTrips(["0042", "7"]), { i: ["0042", "7"] });
    assert.deepEqual(encodeTrips(["T1"]), { i: ["T1"] });
  });
});

describe("names from the feed", () => {
  it("reads the direction letter and the destination from the headsign", () => {
    assert.equal(directionOf("7 E Elm To Harbour"), "E");
    assert.equal(directionOf("9 L Pine Loop"), "L");
    assert.equal(directionOf("16 Elm To Ridge"), "");
    assert.equal(boundName("E"), "Eastbound");
    assert.equal(destinationOf("7 E Elm To Harbour"), "Elm To Harbour");
    assert.equal(destinationOf("16 Elm To Ridge"), "Elm To Ridge");
    assert.equal(stopDirections("NS"), "Northbound and Southbound");
    assert.equal(stopDirections("ENS"), "Eastbound, Northbound and Southbound");
  });

  it("takes a branch's label from the headsign (7A on route 7), never the main route's", () => {
    assert.equal(busLabel("7", "7A E Elm To Quarry"), "7A");
    assert.equal(busLabel("7", "7 E Elm To Harbour"), "7");
    assert.equal(busLabel("7", "70 E Elm"), "7"); // another number, not a branch
    assert.equal(busLabel("7", "Express Elm"), "7");
    const groups = groupArrivals(mergeLive(departuresOn(stop, ["WKDY"], FRI, ZONE), null, 0, "S1"));
    assert.deepEqual(
      groups.map((g) => g.title),
      ["7 Eastbound", "9 Loop", "7 Westbound", "7A Eastbound"],
    );
    assert.deepEqual(groups.find((g) => g.label === "7A")!.arrivals.map((a) => a.trip), ["T4"]);
  });
});

describe("the same stop twice", () => {
  it("keeps both passes, keyed by trip + date + stop_sequence", () => {
    const deps = departuresOn(stop, ["WKDY"], FRI, ZONE).filter((d) => d.trip === "T6");
    assert.deepEqual(deps.map((d) => d.key), ["T6@2027-03-05#2", "T6@2027-03-05#9"]);
  });

  it("matches live updates by stop_sequence, so each pass gets its own time", () => {
    const deps = departuresOn(stop, ["WKDY"], FRI, ZONE).filter((d) => d.trip === "T6");
    const now = sec(at(FRI, h(7, 50)));
    const feed = live({
      timestamp: now,
      trips: [{ trip: "T6", date: FRI, canceled: false, stops: [{ seq: 2, stop: "S1", time: sec(at(FRI, h(8, 3))), skipped: false }, { seq: 9, stop: "S1", skipped: true }] }],
      vehicles: [{ trip: "T6", lat: 0, lon: 0 }],
    });
    const [first, second] = mergeLive(deps, feed, now, "S1");
    assert.equal(first.live, true);
    assert.equal(first.time, at(FRI, h(8, 3)));
    assert.equal(second.skipped, true);
    assert.equal(second.live, false);
  });

  it("uses an update without a sequence only when the trip calls once", () => {
    const now = sec(at(FRI, h(7, 50)));
    const feed = live({ timestamp: now, trips: [{ trip: "T6", canceled: false, stops: [{ stop: "S1", time: sec(at(FRI, h(8, 9))), skipped: false }] }, { trip: "T1", canceled: false, stops: [{ stop: "S1", time: sec(at(FRI, h(8, 4))), skipped: false }] }], vehicles: [{ trip: "T6", lat: 0, lon: 0 }, { trip: "T1", lat: 0, lon: 0 }] });
    const merged = mergeLive(departuresOn(stop, ["WKDY"], FRI, ZONE), feed, now, "S1");
    assert.ok(merged.filter((a) => a.trip === "T6").every((a) => !a.live)); // two passes: can't tell which
    assert.equal(merged.find((a) => a.trip === "T1")!.live, true);
  });
});

describe("what counts as live", () => {
  const now = sec(at(FRI, h(7, 55)));
  const deps = departuresOn(stop, ["WKDY"], FRI, ZONE);
  const trips: BusLiveFeed["trips"] = [
    { trip: "T1", date: FRI, canceled: false, stops: [{ seq: 4, stop: "S1", time: sec(at(FRI, h(8, 2))), skipped: false }] },
    { trip: "T2", date: FRI, canceled: false, stops: [{ seq: 4, stop: "S1", time: sec(at(FRI, h(8, 15))), skipped: false }] },
    { trip: "T5", date: FRI, canceled: true, stops: [] },
    { trip: "T4", date: FRI, canceled: false, stops: [{ seq: 3, stop: "S1", skipped: true }] },
  ];

  it("is live only when the trip has a bus on the road; a trip update alone stays scheduled", () => {
    const m = mergeLive(deps, live({ timestamp: now, trips, vehicles: [{ trip: "T1", lat: 0, lon: 0 }] }), now, "S1");
    const t1 = m.find((a) => a.trip === "T1")!;
    const t2 = m.find((a) => a.trip === "T2")!;
    assert.deepEqual([t1.live, t1.time], [true, at(FRI, h(8, 2))]);
    assert.deepEqual([t2.live, t2.time], [false, at(FRI, h(8, 15))]); // not started: scheduled, even with an update
  });

  it("marks cancelled trips and skipped stops whether or not the bus is out", () => {
    const m = mergeLive(deps, live({ timestamp: now, trips, vehicles: [] }), now, "S1");
    assert.equal(m.find((a) => a.trip === "T5")!.cancelled, true);
    assert.equal(m.find((a) => a.trip === "T4")!.skipped, true);
  });

  it("ignores a trip update for another service date", () => {
    const m = mergeLive(deps, live({ timestamp: now, trips: [{ trip: "T1", date: "2027-03-04", canceled: true, stops: [] }], vehicles: [] }), now, "S1");
    assert.equal(m.find((a) => a.trip === "T1")!.cancelled, false);
  });

  it("uses scheduled times when the feed is over 2 minutes old or missing, and says why", () => {
    const old = live({ timestamp: now - 121, trips, vehicles: [{ trip: "T1", lat: 0, lon: 0 }] });
    assert.equal(liveStatus(old, now), "stale");
    assert.equal(liveStatus(null, now, true), "failed");
    assert.ok(mergeLive(deps, old, now, "S1").every((a) => !a.live && !a.cancelled && !a.skipped && a.time === a.at));
    assert.ok(mergeLive(deps, null, now, "S1").every((a) => !a.live));
  });

  it("keeps the next buses you can catch, with cancelled ones among them marked", () => {
    const m = mergeLive(deps, live({ timestamp: now, trips: [{ trip: "T1", date: FRI, canceled: true, stops: [] }], vehicles: [] }), now, "S1");
    const east = groupArrivals(m, 1).find((g) => g.title === "7 Eastbound")!;
    assert.deepEqual(east.arrivals.map((a) => [a.trip, a.cancelled]), [["T1", true], ["T2", false]]);
  });

  it("never lists the same bus twice", () => {
    const m = mergeLive(deps, live({ timestamp: now, trips, vehicles: [{ trip: "T1", lat: 0, lon: 0 }] }), now, "S1");
    assert.equal(new Set(m.map((a) => a.key)).size, m.length);
  });
});

describe("only buses you can board", () => {
  const rows: BusStopRow[] = [
    ["A", "1001", "Elm St At Oak Ave", 43.6, -79.6, "E", 1],
    ["B", "1002", "Elm St At Oak Ave", 43.6001, -79.6001, "W", 1],
    ["C", "1003", "Harbour Terminal Drop Off", 43.60001, -79.60001, "", 0],
    ["D", "2104", "Pine Rd Loop", 43.7, -79.7, "L", 1],
  ];

  it("leaves drop-off-only stops out of Nearest", () => {
    assert.deepEqual(nearestStops(rows, 43.60001, -79.60001, 2).map((s) => s.stop[0]), ["A", "B"]);
  });

  it("finds stops by sign number, name or intersection, with their direction", () => {
    assert.deepEqual(searchStops(rows, "1002").map((s) => s[0]), ["B"]);
    assert.deepEqual(searchStops(rows, "100").map((s) => s[0]), ["A", "B", "C"]);
    assert.deepEqual(searchStops(rows, "oak elm").map((s) => s[0]), ["A", "B"]);
    assert.deepEqual(searchStops(rows, "pine").map((s) => s[5]), ["L"]);
    assert.deepEqual(searchStops(rows, "  "), []);
  });
});

describe("dates and times", () => {
  it("counts after-midnight trips (24:10) as the day before's service", () => {
    const deps = departuresBetween(stop, byDate, at("2027-03-06", h(0)), at("2027-03-06", h(1)), ZONE);
    assert.deepEqual(deps.map((d) => [d.trip, d.date]), [["T3", FRI]]);
  });

  it("runs Sunday and holiday service on their own dates", () => {
    const sun = departuresBetween(stop, byDate, at("2027-03-07", 0), at("2027-03-08", 0), ZONE);
    const hol = departuresBetween(stop, byDate, at("2027-03-08", 0), at("2027-03-09", 0), ZONE);
    assert.deepEqual(sun.map((d) => d.trip), ["T20"]);
    assert.deepEqual(hol.map((d) => d.trip), ["T30"]);
  });

  it("drops buses that have left, keeps one due for 30 s, soonest first", () => {
    const m = mergeLive(departuresOn(stop, ["WKDY"], FRI, ZONE), null, 0, "S1");
    const next = upcomingArrivals(m, at(FRI, h(8, 1)) + 20_000);
    assert.deepEqual(next.slice(0, 3).map((a) => a.trip), ["T6", "T5", "T4"]);
  });
});
