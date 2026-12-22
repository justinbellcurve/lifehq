// Workout logs: prefill, simple ↔ detailed, PRs from logs (each kind, ties, units), the PR migration,
// the day's workout across 3 a.m., and the per-entry sync merge. Made-up numbers only. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addEntry, deleteEntry, KG_PER_LB, readFitnessSettings, toKg } from "./fitnessModel.ts";
import { answerOn, inProgress, markLogged, setAnswer, setFinished } from "./gymModel.ts";
import { mergeItems } from "./itemMap.ts";
import {
  addLog,
  bestSet,
  cleanSets,
  deleteLog,
  editLog,
  formatLog,
  fromSimple,
  isUniform,
  KM_PER_MI,
  lastLogOf,
  latestPrLog,
  logList,
  migratePrs,
  nextSet,
  prefill,
  prsOf,
  recentExercises,
  recordsOf,
  recordValue,
  restoreLog,
  toKm,
  toSimple,
  trendOf,
  workoutLine,
  workoutOf,
  type Log,
  type LogEntry,
  type LogSet,
} from "./logModel.ts";
import { dayOfWall } from "./zoneTime.ts";

const lb = (n: number) => toKg(n, "lb");
let seq = 0;
const log = (ex: string, date: string, sets: LogSet[], kind: LogEntry["kind"] = "weight", time = 1000 + seq++): Log => ({ id: `l${seq}`, ex, kind, date, time, sets, at: time, created: time });

describe("settings", () => {
  it("distance is its own unit (km by default); detail Simple; rest timer off", () => {
    assert.deepEqual(readFitnessSettings(null), { v: 1, goal: 3, unit: "lb", distance: "km", detail: "simple", rest: 0 });
    const s = readFitnessSettings({ unit: "lb", distance: "mi", detail: "detailed", rest: 90 });
    assert.deepEqual([s.unit, s.distance, s.detail, s.rest], ["lb", "mi", "detailed", 90]);
    assert.equal(readFitnessSettings({ rest: 45 }).rest, 0);
  });
});

describe("prefill and simple ↔ detailed", () => {
  it("prefills from my last log of that exercise, set by set", () => {
    const a = log("bench", "2026-12-10", fromSimple(3, { kg: lb(50), reps: 10 }));
    const b = log("bench", "2026-12-14", [{ kg: lb(45), reps: 10, warmup: true }, { kg: lb(55), reps: 8 }]);
    const other = log("row", "2026-12-15", fromSimple(3, { kg: lb(80), reps: 10 }));
    const last = lastLogOf([a, b, other], "bench");
    assert.equal(last?.id, b.id);
    assert.deepEqual(prefill(last, "weight"), b.sets);
    // A copy: editing the prefill never touches the old log.
    prefill(last, "weight")[0].reps = 99;
    assert.equal(b.sets[0].reps, 10);
    // No last log: 3 × 10 (weight to fill in); time: 10:00.
    assert.deepEqual(prefill(null, "weight"), [{ reps: 10 }, { reps: 10 }, { reps: 10 }]);
    assert.deepEqual(prefill(null, "time"), [{ sec: 600 }]);
    // Last log of another kind isn't used.
    assert.deepEqual(prefill(log("plank", "2026-12-01", [{ reps: 20 }], "reps"), "time"), [{ sec: 600 }]);
  });
  it("a simple log is identical sets; detailed shows them; back to simple loses nothing", () => {
    const sets = fromSimple(3, { kg: lb(50), reps: 10 });
    assert.equal(sets.length, 3);
    assert.ok(isUniform(sets));
    assert.deepEqual(toSimple(sets), { count: 3, set: { kg: lb(50), reps: 10 } });
    assert.deepEqual(fromSimple(3, toSimple(sets)!.set), sets);
    // Sets that differ (or a warm-up) can't be simple: detailed keeps them all.
    assert.equal(toSimple([...sets.slice(0, 2), { kg: lb(55), reps: 8 }]), null);
    assert.equal(toSimple([{ ...sets[0], warmup: true }, sets[1]]), null);
    // + Set copies the row before (not the warm-up flag).
    assert.deepEqual(nextSet([{ kg: lb(45), reps: 10, warmup: true }]), { kg: lb(45), reps: 10 });
  });
  it("one line per log", () => {
    assert.equal(formatLog("weight", fromSimple(3, { kg: lb(50), reps: 10 }), "lb", "km"), "3 × 10 at 50 lb");
    assert.equal(formatLog("reps", fromSimple(3, { reps: 12 }), "lb", "km"), "3 × 12");
    assert.equal(formatLog("time", [{ sec: 1500, km: 5 }], "lb", "km"), "5 km in 25:00 · 5:00 /km");
    assert.equal(formatLog("time", [{ sec: 1500, km: 5 }], "lb", "mi"), "3.11 mi in 25:00 · 8:03 /mi");
    assert.equal(formatLog("weight", [{ kg: lb(45), reps: 10, warmup: true }, { kg: lb(55), reps: 8 }], "lb", "km"), "W 45 lb × 10, 55 lb × 8");
  });
  it("cleans sets per kind; any bad set means fix it first", () => {
    assert.deepEqual(cleanSets("weight", [{ kg: 20, reps: 10.4 }]), [{ kg: 20, reps: 10 }]);
    assert.equal(cleanSets("weight", [{ reps: 10 }]), null);
    assert.deepEqual(cleanSets("time", [{ sec: 90, km: 0 }]), [{ sec: 90 }]);
    assert.equal(cleanSets("reps", []), null);
  });
});

describe("PRs from logs", () => {
  it("weight: heavier, or the same weight for more reps; warm-ups never count; a tie isn't a PR", () => {
    const a = log("bench", "2026-12-01", [{ kg: lb(135), reps: 5 }]);
    const b = log("bench", "2026-12-03", [{ kg: lb(225), reps: 1, warmup: true }, { kg: lb(135), reps: 5 }]); // tie; warm-up ignored
    const c = log("bench", "2026-12-05", [{ kg: lb(135), reps: 6 }]);
    const d = log("bench", "2026-12-07", [{ kg: lb(145), reps: 3 }]);
    const p = prsOf([d, c, b, a]);
    assert.deepEqual([p.get(a.id), p.get(b.id), p.get(c.id), p.get(d.id)], [["weight"], undefined, ["weight"], ["weight"]]);
    assert.deepEqual(bestSet(b), { kind: "weight", kg: lb(135), reps: 5 });
  });
  it("most reps and longest time", () => {
    const r1 = log("pushup", "2026-12-01", fromSimple(3, { reps: 20 }), "reps");
    const r2 = log("pushup", "2026-12-02", [{ reps: 18 }, { reps: 22 }], "reps");
    const t1 = log("plank", "2026-12-01", [{ sec: 60 }], "time");
    const t2 = log("plank", "2026-12-02", [{ sec: 60 }], "time");
    const t3 = log("plank", "2026-12-03", [{ sec: 75 }], "time");
    const p = prsOf([r1, r2, t1, t2, t3]);
    assert.deepEqual([p.get(r2.id), p.get(t2.id), p.get(t3.id)], [["reps"], undefined, ["time"]]);
  });
  it("cardio with distance: longest distance and fastest pace, separately", () => {
    const a = log("run", "2026-12-01", [{ sec: 1500, km: 5 }], "time"); // 5:00 /km
    const b = log("run", "2026-12-03", [{ sec: 1440, km: 4 }], "time"); // 6:00 /km, shorter, shorter time
    const c = log("run", "2026-12-05", [{ sec: 1425, km: 5 }], "time"); // 4:45 /km
    const d = log("run", "2026-12-07", [{ sec: 3300, km: 10 }], "time"); // 5:30 /km, longest
    const p = prsOf([a, b, c, d]);
    assert.deepEqual(p.get(a.id), ["time", "distance", "pace"]);
    assert.equal(p.get(b.id), undefined);
    assert.deepEqual(p.get(c.id), ["pace"]);
    assert.deepEqual(p.get(d.id), ["time", "distance"]);
    assert.equal(recordValue("pace", c, "lb", "km"), "4:45 /km");
    assert.equal(recordValue("pace", c, "lb", "mi"), "7:39 /mi");
    assert.equal(recordValue("distance", d, "lb", "mi"), "6.21 mi");
    assert.deepEqual(recordsOf([a, b, c, d], "run").map((r) => [r.kind, r.log.id]), [["time", d.id], ["distance", d.id], ["pace", c.id]]);
  });
  it("unit changes never make or break a PR: the same weight entered in kg and lb is a tie", () => {
    const a = log("squat", "2026-12-01", [{ kg: 100, reps: 5 }]);
    const b = log("squat", "2026-12-02", [{ kg: lb(220.46226218487757), reps: 5 }]);
    const c = log("squat", "2026-12-03", [{ kg: lb(225), reps: 5 }]);
    const p = prsOf([a, b, c]);
    assert.equal(p.get(b.id), undefined);
    assert.deepEqual(p.get(c.id), ["weight"]);
    assert.ok(Math.abs(lb(225) - 225 * KG_PER_LB) < 1e-12);
  });
  it("latest PR, trend (3+ logs), recent exercises", () => {
    const a = log("bench", "2026-12-01", [{ kg: 60, reps: 5 }]);
    const b = log("bench", "2026-12-02", [{ kg: 62.5, reps: 5 }]);
    const c = log("row", "2026-12-03", [{ kg: 50, reps: 10 }]);
    const d = log("bench", "2026-12-04", [{ kg: 60, reps: 5 }]);
    assert.equal(latestPrLog([a, b, c, d])?.id, c.id);
    assert.deepEqual(trendOf([a, b, c, d], "bench", "weight"), [60, 62.5, 60]);
    assert.equal(trendOf([a, b], "bench", "weight"), null);
    assert.deepEqual(recentExercises([a, b, c, d]), ["bench", "row"]);
  });
});

describe("hand-entered PRs become logs", () => {
  let prs = addEntry(null, "p1", { ex: "bench", kind: "weight", kg: lb(185), reps: 5, date: "2026-11-20", note: "felt strong" }, 1000);
  prs = addEntry(prs, "p2", { ex: "plank", kind: "time", sec: 90, date: "2026-11-22" }, 2000);
  prs = addEntry(prs, "p3", { ex: "row", kind: "weight", kg: 50, reps: 8, date: "2026-11-23" }, 3000);
  prs = deleteEntry(prs, "p3", 4000);

  it("each becomes a one-set log, keeping its date, note and times; deleted ones don't", () => {
    const m = migratePrs(null, prs)!;
    const list = logList(m);
    assert.deepEqual(list.map((l) => l.id).sort(), ["pr-p1", "pr-p2"]);
    const b = list.find((l) => l.id === "pr-p1")!;
    assert.deepEqual([b.ex, b.kind, b.date, b.note, b.created, b.at, b.from], ["bench", "weight", "2026-11-20", "felt strong", 1000, 1000, "pr"]);
    assert.deepEqual(b.sets, [{ kg: lb(185), reps: 5 }]);
    // They're records as before.
    assert.deepEqual(prsOf(list).get("pr-p1"), ["weight"]);
  });
  it("idempotent, the same on every device, and never brings back a deleted log", () => {
    const m = migratePrs(null, prs)!;
    assert.equal(migratePrs(m, prs), null);
    assert.deepEqual(migratePrs(null, prs), migratePrs(null, prs));
    const gone = deleteLog(m, "pr-p1", 5000);
    assert.equal(migratePrs(gone, prs), null);
    assert.ok(!logList(gone).some((l) => l.id === "pr-p1"));
  });
});

describe("the day's workout", () => {
  it("groups by LifeHQ day: 1 a.m. still belongs to the day before", () => {
    // Logged at 11:30 p.m. and 1:10 a.m. (Toronto wall times): one workout, the earlier day.
    const d1 = dayOfWall({ date: "2026-12-17", hour: 23, minute: 30 });
    const d2 = dayOfWall({ date: "2026-12-18", hour: 1, minute: 10 });
    const d3 = dayOfWall({ date: "2026-12-18", hour: 3, minute: 5 });
    assert.deepEqual([d1, d2, d3], ["2026-12-17", "2026-12-17", "2026-12-18"]);
    const t = Date.parse("2026-12-18T04:30:00Z");
    const list = [log("bench", d1, fromSimple(3, { kg: 60, reps: 5 }), "weight", t), log("row", d2, [{ kg: 50, reps: 10, warmup: true }, { kg: 60, reps: 8 }], "weight", t + 100 * 60_000)];
    const w = workoutOf(list, "2026-12-17")!;
    assert.deepEqual([w.exercises, w.sets, w.minutes], [2, 4, 100]);
    assert.equal(workoutLine(w), "2 exercises · 100 min");
    assert.equal(workoutOf(list, "2026-12-18"), null);
    assert.equal(workoutLine({ ...w, exercises: 1, minutes: 0 }), "1 exercise");
  });
  it("logging sets Went; Finish ends the workout until something's logged after it", () => {
    let g = setAnswer(null, "2026-12-17", "going", 1);
    g = markLogged(g, "2026-12-17", 2);
    assert.equal(answerOn(g, "2026-12-17"), "went");
    assert.ok(inProgress(g, "2026-12-17", 1000));
    g = setFinished(g, "2026-12-17", 2000);
    assert.ok(!inProgress(g, "2026-12-17", 1000));
    assert.ok(inProgress(g, "2026-12-17", 3000));
    // Changing the answer keeps the finish.
    assert.ok(!inProgress(setAnswer(g, "2026-12-17", "went", 2500), "2026-12-17", 1000));
    assert.ok(!inProgress(g, "2026-12-17", null));
  });
});

describe("sync: logs merge per entry", () => {
  it("logs from two devices both stay; an edit and a delete win by time; Undo comes back", () => {
    const base = addLog(null, "a", { ex: "bench", kind: "weight", date: "2026-12-17", time: 1, sets: fromSimple(3, { kg: 60, reps: 5 }) }, 1000);
    const phone = addLog(base, "b", { ex: "row", kind: "weight", date: "2026-12-17", time: 2, sets: [{ kg: 50, reps: 10 }] }, 2000);
    const mac = editLog(base, "a", { sets: fromSimple(3, { kg: 62.5, reps: 5 }) }, 3000);
    const m = mergeItems(phone, mac);
    assert.deepEqual(logList(m).map((l) => l.id).sort(), ["a", "b"]);
    assert.equal(logList(m).find((l) => l.id === "a")!.sets[0].kg, 62.5);
    assert.deepEqual(mergeItems(mac, phone), m);
    const del = deleteLog(m, "b", 4000);
    assert.deepEqual(logList(mergeItems(del, phone)).map((l) => l.id), ["a"]);
    const before = logList(m).find((l) => l.id === "b")!;
    assert.deepEqual(logList(restoreLog(del, "b", before, 5000)).map((l) => l.id).sort(), ["a", "b"]);
  });
  it("distances are km, exact, whichever unit they were entered in", () => {
    assert.equal(toKm(5, "mi"), 5 * KM_PER_MI);
    assert.equal(toKm(5, "km"), 5);
  });
});
