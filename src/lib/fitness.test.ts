// Fitness: the gym week from check-ins, personal records (best, New PR, ties), lb/kg, edits, deletes
// and the per-entry sync merge, on made-up entries. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { closeOut, readDay, type Day } from "./checkinModel.ts";
import {
  addEntry,
  best,
  cleanValues,
  deleteEntry,
  editEntry,
  entries,
  everWent,
  exercisesWithPrs,
  formatTime,
  formatValues,
  formatWeight,
  fromKg,
  gymWeek,
  kindFor,
  KG_PER_LB,
  latestPr,
  mergeItems,
  newestFirst,
  parseTime,
  prIds,
  readFitnessSettings,
  restoreEntry,
  savedIds,
  setKind,
  setSaved,
  shortDay,
  spokenValues,
  toKg,
  TOMBSTONE_MS,
  trend,
  weightNumber,
  type PrEntry,
} from "./fitnessModel.ts";
import { resolveRemote, stable } from "./syncMerge.ts";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 14, 18); // Mon, Dec 14 2026
const lb = (n: number) => toKg(n, "lb");

/** Log entries one after another; returns the map and the ids in order. */
function log(...xs: Omit<PrEntry, "at" | "created">[]) {
  let m: unknown = null;
  const ids: string[] = [];
  xs.forEach((x, i) => {
    const id = `e${i + 1}`;
    m = addEntry(m, id, x, T0 + i * 1000);
    ids.push(id);
  });
  return { m, ids };
}
const W = (date: string, pounds: number, reps: number, ex = "bench"): Omit<PrEntry, "at" | "created"> => ({ ex, kind: "weight", kg: lb(pounds), reps, date });

describe("settings", () => {
  it("defaults to 3 visits a week in lb, and ignores bad values", () => {
    assert.deepEqual(readFitnessSettings(null), { v: 1, goal: 3, unit: "lb" });
    assert.deepEqual(readFitnessSettings({ goal: 5, unit: "kg" }), { v: 1, goal: 5, unit: "kg" });
    assert.deepEqual(readFitnessSettings({ goal: 9, unit: "stone" }), { v: 1, goal: 3, unit: "lb" });
  });
});

describe("gym week from check-ins", () => {
  const went = (date: string): [string, Day] => [date, readDay(closeOut(null, { gym: "went" }, `${date}T22:00:00.000Z`), date)!];
  const rest = (date: string): [string, Day] => [date, readDay(closeOut(null, { gym: "rest" }, `${date}T22:00:00.000Z`), date)!];
  const old = (date: string, gym: string): [string, Day] => [date, readDay({ mood: 3, gym, savedAt: `${date}T22:00:00.000Z` }, date)!];

  it("is Monday to Sunday, counts Went only, marks today and the days ahead", () => {
    const days = Object.fromEntries([went("2026-12-14"), rest("2026-12-15"), went("2026-12-16"), went("2026-12-13")]);
    const w = gymWeek(days, "2026-12-17"); // Thursday
    assert.deepEqual(w.days.map((d) => d.date), ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
    assert.deepEqual(w.days.map((d) => d.went), [true, false, true, false, false, false, false]);
    assert.equal(w.count, 2); // last Sunday is last week
    assert.deepEqual(w.days.map((d) => d.today), [false, false, false, true, false, false, false]);
    assert.deepEqual(w.days.map((d) => d.future), [false, false, false, false, true, true, true]);
  });
  it("counts older check-ins' gym answer", () => {
    const days = Object.fromEntries([old("2026-12-14", "went"), old("2026-12-15", "skipped"), old("2026-12-16", "going later")]);
    assert.equal(gymWeek(days, "2026-12-17").count, 1);
  });
  it("on a Sunday the week ends today; on a Monday it starts empty", () => {
    const days = Object.fromEntries([went("2026-12-14"), went("2026-12-20")]);
    assert.equal(gymWeek(days, "2026-12-20").count, 2);
    assert.equal(gymWeek(days, "2026-12-21").count, 0);
    assert.ok(everWent(days)); // so the card isn't empty on Monday morning
    assert.ok(!everWent(Object.fromEntries([rest("2026-12-14")])));
  });
});

describe("best and New PR", () => {
  it("weight: heaviest wins; equal weight with more reps also counts; an exact tie doesn't", () => {
    const { m } = log(W("2026-12-01", 175, 5), W("2026-12-03", 185, 5), W("2026-12-05", 185, 3), W("2026-12-08", 185, 6), W("2026-12-10", 185, 6));
    const list = entries(m);
    assert.deepEqual([...prIds(list)].sort(), ["e1", "e2", "e4"]);
    assert.equal(best(list, "weight")?.id, "e4"); // the first to reach 185 × 6
    assert.equal(latestPr(list)?.id, "e4");
  });
  it("reps: most reps; time: longest", () => {
    const { m } = log(
      { ex: "pushup", kind: "reps", reps: 20, date: "2026-12-01" },
      { ex: "pushup", kind: "reps", reps: 25, date: "2026-12-02" },
      { ex: "pushup", kind: "reps", reps: 25, date: "2026-12-03" },
      { ex: "plank", kind: "time", sec: 90, date: "2026-12-02" },
      { ex: "plank", kind: "time", sec: 60, date: "2026-12-04" },
      { ex: "plank", kind: "time", sec: 95, date: "2026-12-06" },
    );
    const list = entries(m);
    assert.deepEqual([...prIds(list)].sort(), ["e1", "e2", "e4", "e6"]);
    assert.equal(best(entries(m, "pushup"), "reps")?.id, "e2");
    assert.equal(best(entries(m, "plank"), "time")?.sec, 95);
    assert.equal(latestPr(list)?.id, "e6");
  });
  it("is judged by the day done, so a PR logged late for an earlier day still compares in order", () => {
    const { m } = log(W("2026-12-10", 200, 1), W("2026-12-05", 190, 1));
    assert.deepEqual([...prIds(entries(m))].sort(), ["e1", "e2"]); // Dec 5 came first, then Dec 10 beat it
    const { m: m2 } = log(W("2026-12-05", 200, 1), W("2026-12-10", 190, 1));
    assert.deepEqual([...prIds(entries(m2))], ["e1"]);
  });
  it("keeps records per exercise and per kind", () => {
    const { m } = log(W("2026-12-01", 300, 1, "squat"), W("2026-12-02", 100, 1, "bench"), { ex: "bench", kind: "reps", reps: 10, date: "2026-12-03" });
    assert.deepEqual([...prIds(entries(m))].sort(), ["e1", "e2", "e3"]);
    assert.deepEqual([...exercisesWithPrs(m)].sort(), ["bench", "squat"]);
  });
  it("draws a trend only from 3 entries of the kind, oldest first", () => {
    const { m } = log(W("2026-12-03", 185, 5), W("2026-12-01", 175, 5));
    assert.equal(trend(entries(m), "weight"), null);
    const { m: m3 } = log(W("2026-12-03", 185, 5), W("2026-12-01", 175, 5), W("2026-12-05", 180, 5));
    assert.deepEqual(trend(entries(m3), "weight")?.map((kg) => Math.round(fromKg(kg, "lb"))), [175, 185, 180]);
    assert.deepEqual(newestFirst(entries(m3)).map((e) => e.date), ["2026-12-05", "2026-12-03", "2026-12-01"]);
  });
  it("rejects empty or zero values", () => {
    assert.equal(cleanValues({ kind: "weight", kg: 50 }), null);
    assert.equal(cleanValues({ kind: "reps", reps: 0 }), null);
    assert.deepEqual(cleanValues({ kind: "reps", reps: 12.4 }), { kind: "reps", reps: 12 });
    assert.deepEqual(cleanValues({ kind: "time", sec: 90 }), { kind: "time", sec: 90 });
  });
});

describe("units", () => {
  it("uses the exact factor and stores kg unrounded", () => {
    assert.equal(KG_PER_LB, 0.45359237);
    const { m } = log(W("2026-12-01", 185, 5));
    assert.equal(entries(m)[0].kg, 185 * 0.45359237);
  });
  it("185 lb shows 185 lb after a round trip, after switching to kg and back, and after a sync", () => {
    const kg = toKg(185, "lb");
    assert.equal(formatWeight(kg, "lb"), "185 lb");
    assert.equal(formatWeight(kg, "kg"), "83.9 kg"); // switch to kg…
    assert.equal(formatWeight(kg, "lb"), "185 lb"); // …and back: nothing stored changed
    const { m } = log(W("2026-12-01", 185, 5));
    const synced = JSON.parse(JSON.stringify(mergeItems(JSON.parse(JSON.stringify(m)), null)));
    assert.equal(formatValues(entries(synced)[0], "lb"), "185 lb × 5");
    assert.equal(stable(synced), stable(m));
  });
  it("rounds the display to one decimal, never the record", () => {
    assert.equal(weightNumber(toKg(100, "kg"), "lb"), "220.5");
    assert.equal(weightNumber(toKg(102.5, "kg"), "kg"), "102.5");
    assert.equal(weightNumber(toKg(45, "lb"), "kg"), "20.4");
    for (let n = 1; n <= 1000; n += 0.5) assert.equal(weightNumber(toKg(n, "lb"), "lb"), String(n));
    for (let n = 1; n <= 500; n += 0.5) assert.equal(weightNumber(toKg(n, "kg"), "kg"), String(n));
  });
  it("compares the stored kg, so 100 kg beats 220 lb (99.8 kg)", () => {
    const { m } = log(W("2026-12-01", 220, 1), { ex: "bench", kind: "weight", kg: 100, reps: 1, date: "2026-12-02" });
    assert.deepEqual([...prIds(entries(m))].sort(), ["e1", "e2"]);
  });
  it("formats and reads times and spoken values", () => {
    assert.equal(formatTime(45), "45 s");
    assert.equal(formatTime(90), "1:30");
    assert.equal(formatTime(3725), "1:02:05");
    assert.equal(parseTime("1:30"), 90);
    assert.equal(parseTime("90"), 90);
    assert.equal(parseTime("1:02:05"), 3725);
    assert.equal(parseTime("1:75"), null);
    assert.equal(parseTime("abc"), null);
    assert.equal(spokenValues({ kind: "weight", kg: lb(185), reps: 5 }, "lb"), "185 pounds for 5 reps");
    assert.equal(spokenValues({ kind: "time", sec: 90 }, "lb"), "1 minute 30 seconds");
    assert.equal(formatValues({ kind: "reps", reps: 1 }, "kg"), "1 rep");
  });
});

describe("edits, deletes and Undo", () => {
  it("edits keep the id and get a newer time; changing kind drops the other values", () => {
    const { m } = log(W("2026-12-01", 185, 5));
    const before = entries(m)[0];
    const e = editEntry(m, "e1", { reps: 6, note: "Felt strong" }, T0 + DAY);
    const after = entries(e)[0];
    assert.equal(after.reps, 6);
    assert.equal(after.note, "Felt strong");
    assert.equal(after.kg, before.kg);
    assert.ok(after.at > before.at);
    assert.equal(after.created, before.created);
    const k = entries(editEntry(e, "e1", { kind: "reps", reps: 12 }, T0 + 2 * DAY))[0];
    assert.equal(k.kg, undefined);
    assert.equal(k.reps, 12);
  });
  it("a delete leaves only a marker; Undo brings the entry back and it wins the merge", () => {
    const { m } = log(W("2026-12-01", 185, 5), W("2026-12-02", 190, 5));
    const before = entries(m).find((e) => e.id === "e2")!;
    const d = deleteEntry(m, "e2", T0 + DAY);
    assert.deepEqual(entries(d).map((e) => e.id), ["e1"]);
    assert.deepEqual(Object.keys(d.items[`e2`]).sort(), ["at", "deleted", "ex"]);
    const u = restoreEntry(d, "e2", before, T0 + DAY + 5);
    assert.equal(entries(u).find((e) => e.id === "e2")?.reps, 5);
    // A device that only saw the delete merges with the undone copy: the entry stays.
    assert.ok(entries(mergeItems(d, u)).some((e) => e.id === "e2"));
    assert.ok(entries(mergeItems(u, d)).some((e) => e.id === "e2"));
  });
  it("keeps delete markers for a year, then prunes them on the next write", () => {
    const { m } = log(W("2026-12-01", 185, 5));
    const d = deleteEntry(m, "e1", T0);
    const soon = addEntry(d, "e2", W("2026-12-20", 190, 5), T0 + 200 * DAY);
    assert.ok(soon.items.e1); // still there after 200 days
    const later = addEntry(d, "e2", W("2027-12-20", 190, 5), T0 + TOMBSTONE_MS + DAY);
    assert.equal(later.items.e1, undefined);
  });
  it("an offline device's old copy can't bring a deleted entry back", () => {
    const { m } = log(W("2026-12-01", 185, 5));
    const offline = JSON.parse(JSON.stringify(m)); // seen before the delete, offline for months
    const deleted = deleteEntry(m, "e1", T0 + 60 * DAY);
    assert.deepEqual(entries(mergeItems(offline, deleted)), []);
    assert.deepEqual(entries(mergeItems(deleted, offline)), []);
  });
});

describe("two devices", () => {
  it("both PRs survive when the phone and the Mac log at the same time", () => {
    const base = log(W("2026-12-01", 185, 5)).m;
    const phone = addEntry(base, "phone-1", W("2026-12-14", 190, 5), T0 + DAY);
    const mac = addEntry(base, "mac-1", { ex: "plank", kind: "time", sec: 120, date: "2026-12-14" }, T0 + DAY);
    const a = mergeItems(phone, mac);
    const b = mergeItems(mac, phone);
    assert.equal(stable(a), stable(b)); // same result on both
    assert.deepEqual(entries(a).map((e) => e.id).sort(), ["e1", "mac-1", "phone-1"]);
  });
  it("goes through the sync resolver: the merged copy is written back", () => {
    const base = log(W("2026-12-01", 185, 5)).m;
    const phone = addEntry(base, "phone-1", W("2026-12-14", 190, 5), T0 + DAY);
    const mac = addEntry(base, "mac-1", W("2026-12-14", 100, 10, "row"), T0 + DAY + 10);
    const r = resolveRemote({ value: phone, at: T0 + DAY }, true, { value: mac, at: T0 + DAY + 10 }, mergeItems, T0 + DAY + 20);
    assert.equal(r.action, "write");
    if (r.action === "write") assert.deepEqual(entries(r.value).map((e) => e.id).sort(), ["e1", "mac-1", "phone-1"]);
  });
  it("an edit on one and a newer delete on the other: the newer change wins", () => {
    const base = log(W("2026-12-01", 185, 5)).m;
    const edited = editEntry(base, "e1", { reps: 6 }, T0 + DAY);
    const deleted = deleteEntry(base, "e1", T0 + DAY + 1);
    assert.deepEqual(entries(mergeItems(edited, deleted)), []);
    assert.deepEqual(entries(mergeItems(deleted, edited)), []);
  });
  it("same-time changes to one entry settle the same way on both", () => {
    const base = log(W("2026-12-01", 185, 5)).m;
    const a = editEntry(base, "e1", { reps: 6 }, T0 + DAY);
    const b = editEntry(base, "e1", { reps: 7 }, T0 + DAY);
    assert.equal(stable(mergeItems(a, b)), stable(mergeItems(b, a)));
  });
  it("saved exercises and record types merge per exercise", () => {
    const phone = setSaved(null, "bench", true, T0);
    const mac = setSaved(setSaved(null, "plank", true, T0), "bench", false, T0 - 1);
    assert.deepEqual([...savedIds(mergeItems(phone, mac))].sort(), ["bench", "plank"]);
    const unsaved = setSaved(phone, "bench", false, T0 + 1);
    assert.deepEqual([...savedIds(mergeItems(unsaved, mac))], ["plank"]);
    const t = mergeItems(setKind(null, "plank", "reps", T0), setKind(null, "dips", "weight", T0));
    assert.equal(kindFor(t, "plank", "time"), "reps");
    assert.equal(kindFor(t, "squat", "weight"), "weight");
  });
});

describe("dates on the card", () => {
  it("says the weekday within a week, else the date", () => {
    assert.equal(shortDay("2026-12-15", "2026-12-17"), "Tue");
    assert.equal(shortDay("2026-12-17", "2026-12-17"), "today");
    assert.equal(shortDay("2026-12-03", "2026-12-17"), "Dec 3");
    assert.equal(shortDay("2025-12-03", "2026-12-17"), "Dec 3, 2025");
  });
});
