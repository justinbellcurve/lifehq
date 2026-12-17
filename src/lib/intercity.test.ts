// Intercity trains across zones (VIA Rail's shape), on made-up data: no real feed, stations or trains.
// Run: npm test (also with another device zone: TZ=Pacific/Auckland npm test gives the same results).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addDays,
  addZoneOffsets,
  bookingUrl,
  clearZoneOffsets,
  departuresFor,
  differentClocks,
  extraDays,
  foldName,
  hasDirectTrain,
  indexData,
  instantOf,
  localDate,
  lookBackDays,
  NO_DROP_OFF,
  NO_PICKUP,
  ON_REQUEST,
  onWallDate,
  plusDays,
  ridesFor,
  searchStations,
  tripDetail,
  upcoming,
  wallAt,
  zoneOffset,
  zoneOffsetsFor,
  type TransitData,
} from "./transitModel.ts";

// The agency's zone changes clocks; the others are fixed offsets (Etc/GMT+8 is UTC-8), so these tests
// don't depend on which zone rules the machine's time zone data has for real provinces.
const AGENCY = "America/Toronto";
const WEST = "Etc/GMT+8";
const MID = "Etc/GMT+6";
const EAST = "Etc/GMT+4";
const at = (ms: number, zone: string) => {
  const w = wallAt(ms, zone);
  return `${w.date} ${String(Math.floor(w.minutes / 60)).padStart(2, "0")}:${String(w.minutes % 60).padStart(2, "0")}`;
};
const h = (hours: number, minutes = 0) => hours * 60 + minutes;

/** Every date from `first` for `n` days. */
const run = (first: string, n: number) => Array.from({ length: n }, (_, i) => addDays(first, i));

/**
 * A made-up cross-country line: Eastport (agency zone) → Midtown (Central) → Westport (Pacific), four
 * days, out on Wednesdays and Sundays; and back. Times count in the agency's zone, past 24:00.
 * Plus a short line with a request stop, and a train that only lets people off at one stop.
 */
function data(): TransitData {
  const dates = run("2027-01-01", 120);
  const idx = (pred: (d: string) => boolean) => dates.map((d, i) => [d, i] as const).filter(([d]) => pred(d)).map(([, i]) => i);
  const dow = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
  // A holiday: the westbound doesn't leave on Jan 3 (a Sunday).
  const west = idx((d) => (dow(d) === 3 || dow(d) === 0) && d !== "2027-01-03");
  const east = idx((d) => dow(d) === 1 || dow(d) === 5);
  return {
    v: 1,
    agency: "rail",
    generated: "2027-01-01T00:00:00Z",
    dates,
    hub: null,
    lines: [{ id: "X", name: "Eastport - Westport", color: "#000000", text: "#ffffff" }],
    stations: [
      { id: "EAS", name: "Eastport", lat: 45, lon: -75 },
      { id: "MID", name: "Midtown", lat: 50, lon: -97, tz: MID },
      { id: "WES", name: "Westport", lat: 49, lon: -123, tz: WEST },
      { id: "ATL", name: "Atlantique", lat: 44, lon: -63, tz: EAST },
      { id: "MTL", name: "Montréal", lat: 45.5, lon: -73.6 },
      { id: "SMA", name: "Saint-Marc-des-Carrières", lat: 46.7, lon: -72 },
      { id: "QUE", name: "Québec", lat: 46.8, lon: -71.2 },
    ],
    patterns: [
      ["EAS", "MID", "WES"],
      ["WES", "MID", "EAS"],
      ["MTL", "SMA", "QUE"],
      ["EAS", "ATL"],
    ],
    trips: [
      // Westbound: leaves 09:55, Midtown day 2, Westport day 5 at "106:00" (10:00 in the agency's zone).
      { k: "1", l: "X", d: 0, h: "Westport", p: 0, t: [h(9, 55), h(46, 30), h(106)], a: [h(9, 55), h(44, 30), h(106)], s: west },
      // Eastbound: leaves Westport late in the evening its own time (already past midnight in the agency's).
      { k: "2", l: "X", d: 1, h: "Eastport", p: 1, t: [h(24, 30), h(71, 30), h(110, 29)], a: [h(24, 30), h(70), h(110, 29)], s: east },
      // A request stop in the middle; boarding not allowed at Québec end obviously; and drop-off only at SMA on k 4.
      { k: "3", l: "X", d: 0, h: "Québec", p: 2, t: [h(8), h(9, 30), h(11)], s: idx(() => true), f: [0, ON_REQUEST, 0] },
      { k: "4", l: "X", d: 0, h: "Québec", p: 2, t: [h(14), h(15, 30), h(17)], s: idx(() => true), f: [0, NO_PICKUP, 0] },
      // Short hop east, late: arrives after midnight in Atlantic time.
      { k: "5", l: "X", d: 0, h: "Atlantique", p: 3, t: [h(22, 30), h(23, 30)], s: idx(() => true), f: [0, NO_PICKUP | NO_DROP_OFF ^ NO_DROP_OFF] },
    ],
    links: [],
  };
}

const ix = indexData(data());
const wallQuery = (date: string, station: string) =>
  onWallDate(date, (s) => departuresFor(ix, station, s), (d) => d.dep, ix.stationZone.get(station), ix.lookBack, ix.stationZone.get(station) === ix.zone ? 0 : 1);

describe("zones: times count in the agency's zone, shown in each station's own", () => {
  it("reads 106:00 on a Wednesday as Sunday 10:00 in the agency's zone, 7:00 in Westport (UTC-8)", () => {
    const arr = tripDetail(ix, "1", "2027-01-06")!.stops.at(-1)!.arr!;
    assert.equal(at(arr, AGENCY), "2027-01-10 10:00");
    assert.equal(at(arr, WEST), "2027-01-10 07:00");
  });

  it("a Sunday departure arrives on Thursday", () => {
    const arr = tripDetail(ix, "1", "2027-01-10")!.stops.at(-1)!.arr!;
    assert.equal(localDate(arr, WEST), "2027-01-14");
    assert.equal(new Date(`${localDate(arr, WEST)}T12:00:00Z`).getUTCDay(), 4);
  });

  it("works out +N days from each end's local date, and durations from real elapsed time", () => {
    const [r] = ridesFor(ix, "EAS", "WES", "2027-01-06");
    assert.equal(extraDays(r.dep, AGENCY, r.arr, WEST), 4);
    assert.equal(plusDays(4), "+4 days");
    assert.equal(plusDays(1), "+1 day");
    assert.equal(plusDays(0), "");
    // 09:55 Eastern to 07:00 at UTC-8 four days later: 96 h 5 min elapsed (the clocks say 93 h 5 min).
    assert.equal(r.minutes, h(106) - h(9, 55));
    assert.equal(r.minutes, 96 * 60 + 5);
  });

  it("an evening train out west is already the next day in the agency's zone", () => {
    const dep = tripDetail(ix, "2", "2027-01-04")!.stops[0].dep!; // service Mon, "24:30" in the agency's zone
    assert.equal(at(dep, AGENCY), "2027-01-05 00:30");
    assert.equal(at(dep, WEST), "2027-01-04 21:30");
  });

  it("a short hop east lands after midnight there: +1 day, though it's 23:30 in the agency's zone", () => {
    const [r] = ridesFor(ix, "EAS", "ATL", "2027-01-06");
    assert.equal(at(r.arr, AGENCY), "2027-01-06 23:30");
    assert.equal(at(r.arr, EAST), "2027-01-07 00:30");
    assert.equal(extraDays(r.dep, AGENCY, r.arr, EAST), 1);
  });

  it("says when a trip crosses zones (to show each time's zone)", () => {
    const [r] = ridesFor(ix, "EAS", "WES", "2027-01-06");
    assert.equal(differentClocks(r.dep, AGENCY, WEST), true);
    assert.equal(differentClocks(r.dep, AGENCY, AGENCY), false);
  });
});

describe("multi-day trains on a station's date", () => {
  it("looks back as many days as the longest trip, plus one", () => {
    assert.equal(lookBackDays(data()), 5); // 110:29 → 4 days, +1
    assert.equal(lookBackDays({ trips: [{ ...data().trips[2] }] }), 1); // same-day trips: as before
  });

  it("shows the Wednesday westbound at Westport's end on Sunday, and not on other days", () => {
    // Departures at the last stop are none (it ends there); query the arrival through rides instead.
    const arrivals = onWallDate("2027-01-10", (s) => ridesFor(ix, "EAS", "WES", s), (r) => r.arr, WEST, ix.lookBack, 1);
    assert.deepEqual(arrivals.map((r) => r.service), ["2027-01-06"]);
    assert.deepEqual(onWallDate("2027-01-09", (s) => ridesFor(ix, "EAS", "WES", s), (r) => r.arr, WEST, ix.lookBack, 1), []);
  });

  it("finds the westbound at Midtown on day 2 (service date two days back)", () => {
    // Wed Jan 6 service: Midtown departure "46:30" in the agency's zone = Thu 22:30 Eastern = Thu 21:30 Central.
    const deps = wallQuery("2027-01-07", "MID").filter((d) => d.trip === "1");
    assert.equal(deps.length, 1);
    assert.equal(at(deps[0].dep, MID), "2027-01-07 21:30");
  });

  it("finds an eastbound near its end, three days after it left", () => {
    // Fri Jan 8 service: Midtown "71:30" = Sun 23:30 Eastern = Sun 22:30 Central.
    const deps = wallQuery("2027-01-10", "MID").filter((d) => d.trip === "2");
    assert.deepEqual(deps.map((d) => [d.service, at(d.dep, MID)]), [["2027-01-08", "2027-01-10 22:30"]]);
  });

  it("a station west of the agency's zone sees an after-midnight (agency time) train on its own evening", () => {
    // Service Mon Jan 4, "24:30" = Mon 21:30 in Westport: on Westport's Monday, from Monday's service.
    const mon = wallQuery("2027-01-04", "WES");
    assert.deepEqual(mon.map((d) => [d.trip, d.service]), [["2", "2027-01-04"]]);
    // Without looking ahead, a Sunday query from the agency's dates alone would miss nothing here, but
    // Westport's Sunday must not show Monday's train.
    assert.deepEqual(wallQuery("2027-01-03", "WES"), []);
  });
});

describe("the next trains, days apart", () => {
  const next = (from: string, to: string, after: number, days = 14, limit = 3) =>
    upcoming(after, days, limit, (s) => ridesFor(ix, from, to, s), (r) => r.dep, ix.zone, ix.lookBack, 1);

  it("skips a cancelled date and finds the next real train", () => {
    // From Sat Jan 2: Sun Jan 3 is cancelled, so Wed Jan 6, Sun Jan 10, Wed Jan 13.
    const r = next("EAS", "WES", instantOf("2027-01-02", h(8), AGENCY));
    assert.deepEqual(r.map((x) => x.service), ["2027-01-06", "2027-01-10", "2027-01-13"]);
  });

  it("finds trains already on their way (left days ago) at a station further along", () => {
    // Midtown on Thu Jan 7 morning: the Wed westbound comes through that evening.
    const r = next("MID", "WES", instantOf("2027-01-07", h(6), AGENCY), 14, 1);
    assert.deepEqual(r.map((x) => [x.trip, x.service]), [["1", "2027-01-06"]]);
  });

  it("stops at the window: nothing in the next N days says so (empty), however far the next one is", () => {
    assert.deepEqual(next("EAS", "WES", instantOf("2027-01-03", h(0), AGENCY), 2), []);
    assert.deepEqual(next("EAS", "WES", instantOf("2027-05-10", h(0), AGENCY)), []); // past the schedule
  });
});

describe("daylight saving changes", () => {
  it("keeps the agency's clock across the change, and the elapsed time follows", () => {
    // Made-up: the agency zone springs forward on Mar 14, 2027 at 2:00; a train leaving at 01:00 that
    // day and arriving "04:00" has 2 h of real time, not 3.
    const dep = instantOf("2027-03-14", h(1), AGENCY);
    const arr = instantOf("2027-03-14", h(4), AGENCY);
    assert.equal((arr - dep) / 60_000, 120);
    // And falls back on Nov 7, 2027: 01:00 to 04:00 is 4 h.
    assert.equal((instantOf("2027-11-07", h(4), AGENCY) - instantOf("2027-11-07", h(1), AGENCY)) / 60_000, 240);
  });

  it("shows the right local time in a zone that doesn't change while the agency's does", () => {
    // A zone with no DST (UTC-6): before the change it's 1 h behind Eastern, after it 2 h.
    const before = instantOf("2027-03-13", h(12), AGENCY);
    const after = instantOf("2027-03-15", h(12), AGENCY);
    assert.equal(at(before, MID), "2027-03-13 11:00");
    assert.equal(at(after, MID), "2027-03-15 10:00");
    // So a train's +N days and duration across the change still come from real time.
    assert.equal(extraDays(instantOf("2027-03-13", h(23), AGENCY), AGENCY, instantOf("2027-03-14", h(23, 30), AGENCY), MID), 1);
  });
});

describe("boarding, getting off, request stops", () => {
  it("marks request stops in a train's stop list", () => {
    const stops = tripDetail(ix, "3", "2027-01-05")!.stops;
    assert.deepEqual(stops.map((s) => !!s.request), [false, true, false]);
  });

  it("doesn't offer boarding where a train only lets people off", () => {
    assert.deepEqual(ridesFor(ix, "SMA", "QUE", "2027-01-05").map((r) => r.trip), ["3"]);
    assert.deepEqual(departuresFor(ix, "SMA", "2027-01-05").map((d) => d.trip), ["3"]);
    assert.deepEqual(ridesFor(ix, "MTL", "SMA", "2027-01-05").map((r) => r.trip), ["3", "4"]);
  });

  it("knows whether any train links two stations at all (direct trains only)", () => {
    assert.equal(hasDirectTrain(ix, "EAS", "WES"), true);
    assert.equal(hasDirectTrain(ix, "WES", "MTL"), false);
    assert.equal(hasDirectTrain(ix, "QUE", "MTL"), false); // only the other way
  });
});

describe("station search", () => {
  const stations = data().stations;
  it("ignores accents and case: Montreal finds Montréal, quebec finds Québec", () => {
    assert.deepEqual(searchStations(stations, "Montreal").map((s) => s.name), ["Montréal"]);
    assert.deepEqual(searchStations(stations, "QUEBEC").map((s) => s.name), ["Québec"]);
    assert.equal(foldName("Saint-Marc-des-Carrières"), "saint marc des carrieres");
  });

  it("matches a word inside a name, names starting with it first", () => {
    assert.deepEqual(searchStations(stations, "marc").map((s) => s.name), ["Saint-Marc-des-Carrières"]);
    assert.deepEqual(searchStations(stations, "port").map((s) => s.name), ["Eastport", "Westport"]);
    assert.deepEqual(searchStations(stations, "  "), []);
  });
});

describe("the device's own zone doesn't matter", () => {
  it(`gives the same answers whatever TZ is (now ${Intl.DateTimeFormat().resolvedOptions().timeZone})`, () => {
    const [r] = ridesFor(ix, "EAS", "WES", "2027-01-06");
    assert.equal(new Date(r.dep).toISOString(), "2027-01-06T14:55:00.000Z");
    assert.equal(new Date(r.arr).toISOString(), "2027-01-10T15:00:00.000Z");
  });
});

describe("book links (GTFS ticketing deep links)", () => {
  const WEB = "https://tickets.example/search";
  const bookable = (): TransitData => {
    const d = data();
    d.book = WEB;
    d.stations = d.stations.map((s) => ({ ...s, ...({ EAS: { tk: "E1" }, MID: { tk: "M1" }, WES: { tk: "W1" } } as Record<string, { tk: string }>)[s.id] }));
    d.trips = d.trips.map((x) => (x.k === "1" ? { ...x, b: "RX1" } : x));
    return d;
  };
  const bx = indexData(bookable());

  it("encodes each value as a one-item JSON array, times in UTC", () => {
    const url = bookingUrl(WEB, { trip: "RX1", from: "E1", to: "W1", dep: Date.UTC(2027, 0, 14, 20, 23), arr: Date.UTC(2027, 0, 15, 1, 31), date: "2027-01-14" });
    assert.equal(
      url,
      `${WEB}?service_date=%5B%2220270114%22%5D&ticketing_trip_id=%5B%22RX1%22%5D&from_ticketing_stop_time_id=%5B%22E1%22%5D&to_ticketing_stop_time_id=%5B%22W1%22%5D` +
        "&boarding_time=%5B%222027-01-14T20%3A23%3A00%2B00%3A00%22%5D&arrival_time=%5B%222027-01-15T01%3A31%3A00%2B00%3A00%22%5D",
    );
    assert.ok(bookingUrl(`${WEB}?lang=en`, { trip: "RX1", from: "E1", to: "W1", dep: 0, arr: 0, date: "2027-01-14" }).startsWith(`${WEB}?lang=en&service_date=`));
  });

  it("uses the local date at the boarding station, not the day the train started", () => {
    // Train 1 leaves Eastport on Wednesday Jan 6; it boards at Midtown on Thursday evening there.
    const [r] = ridesFor(bx, "MID", "WES", "2027-01-06");
    assert.equal(localDate(r.dep, MID), "2027-01-07");
    const q = new URL(r.book!).searchParams;
    assert.deepEqual(JSON.parse(q.get("service_date")!), ["20270107"]);
    assert.deepEqual(JSON.parse(q.get("boarding_time")!), ["2027-01-08T03:30:00+00:00"]);
    assert.deepEqual(JSON.parse(q.get("arrival_time")!), ["2027-01-10T15:00:00+00:00"]);
    assert.deepEqual([q.get("ticketing_trip_id"), q.get("from_ticketing_stop_time_id"), q.get("to_ticketing_stop_time_id")], ['["RX1"]', '["M1"]', '["W1"]']);
  });

  it("has no link when an ID is missing (the train's, a station's, or the site's)", () => {
    assert.equal(ridesFor(bx, "WES", "EAS", "2027-01-08")[0].book, undefined); // train 2 has no ticketing ID
    assert.equal(ridesFor(bx, "EAS", "ATL", "2027-01-06").every((r) => !r.book), true); // Atlantique has none
    assert.equal(ridesFor(ix, "EAS", "WES", "2027-01-06")[0].book, undefined); // no deep link at all
  });
});

describe("zone offsets shipped with the data", () => {
  it("finds each change to the minute, from this machine's tz database", () => {
    const o = zoneOffsetsFor(["America/Toronto", "Etc/GMT+8"], Date.UTC(2027, 2, 13), Date.UTC(2027, 2, 16));
    assert.deepEqual(o.zones["America/Toronto"], [
      [Date.UTC(2027, 2, 13), -300],
      [Date.UTC(2027, 2, 14, 7), -240],
    ]);
    assert.deepEqual(o.zones["Etc/GMT+8"], [[Date.UTC(2027, 2, 13), -480]]);
  });

  it("a device whose tz database is behind still shows the data's times, and falls back outside them", () => {
    // This "device" says UTC-8 (Etc/GMT+8); the data says the zone is on UTC-7 all January.
    const noon = Date.UTC(2027, 0, 15, 20);
    assert.equal(at(noon, WEST), "2027-01-15 12:00");
    addZoneOffsets({ until: Date.UTC(2027, 1, 1), zones: { [WEST]: [[Date.UTC(2027, 0, 1), -420]] } });
    try {
      assert.equal(zoneOffset(noon, WEST), -420);
      assert.equal(at(noon, WEST), "2027-01-15 13:00");
      assert.equal(new Date(instantOf("2027-01-15", h(13), WEST)).toISOString(), "2027-01-15T20:00:00.000Z");
      assert.equal(at(Date.UTC(2027, 1, 15, 20), WEST), "2027-02-15 12:00"); // past `until`: the device's own
      assert.equal(at(Date.UTC(2026, 11, 15, 20), WEST), "2026-12-15 12:00"); // before the first entry too
      addZoneOffsets({ until: Date.UTC(2027, 1, 1), zones: { [WEST]: [[Date.UTC(2027, 0, 1), -420]] } }); // again: no-op
      assert.equal(zoneOffset(noon, WEST), -420);
    } finally {
      clearZoneOffsets();
    }
    assert.equal(at(noon, WEST), "2027-01-15 12:00");
  });
});
