// Gym days: Went / Going / Rest, logging turning Going into Went (and back), the move from check-ins,
// the week and goal, and the gym reminder's rules. Made-up data only. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { closeOut, readDay, type Day } from "./checkinModel.ts";
import {
  answerOn,
  DEFAULT_GYM_REMINDERS,
  dismissGym,
  dueGymReminders,
  everAnswered,
  goalLine,
  gymQuestion,
  gymReminderId,
  gymWeek,
  markLogged,
  markUnlogged,
  migrateGym,
  readDismissedGym,
  setAnswer,
} from "./gymModel.ts";
import { mergeItems } from "./itemMap.ts";
import { readReminders, setAllLevels, setChannelLevel, type Reminders } from "./remindersModel.ts";

const ZONE = "America/Toronto";
const at = (iso: string) => Date.parse(iso);

describe("Went / Going / Rest", () => {
  it("by hand: set, change all day, clear", () => {
    let g = setAnswer(null, "2026-12-17", "going", 1000);
    assert.equal(answerOn(g, "2026-12-17"), "going");
    g = setAnswer(g, "2026-12-17", "rest", 2000);
    assert.equal(answerOn(g, "2026-12-17"), "rest");
    g = setAnswer(g, "2026-12-17", undefined, 3000);
    assert.equal(answerOn(g, "2026-12-17"), undefined);
    // A clear keeps the item (a newer `at`), so it syncs too.
    assert.ok(g.items["2026-12-17"].at >= 3000);
  });
  it("Going → logged → Went; removing every log puts Going back", () => {
    let g = setAnswer(null, "2026-12-17", "going", 1000);
    g = markLogged(g, "2026-12-17", 2000);
    assert.equal(answerOn(g, "2026-12-17"), "went");
    // A second log changes nothing.
    assert.deepEqual(markLogged(g, "2026-12-17", 2500), g);
    g = markUnlogged(g, "2026-12-17", 3000);
    assert.equal(answerOn(g, "2026-12-17"), "going");
  });
  it("logging with no answer, then removing it: no answer again", () => {
    const g = markUnlogged(markLogged(null, "2026-12-17", 2000), "2026-12-17", 3000);
    assert.equal(answerOn(g, "2026-12-17"), undefined);
  });
  it("Went I tapped myself stays Went when the logs go", () => {
    let g = markLogged(setAnswer(null, "2026-12-17", "rest", 1000), "2026-12-17", 2000);
    g = setAnswer(g, "2026-12-17", "went", 2500); // tapped: mine now
    assert.equal(answerOn(markUnlogged(g, "2026-12-17", 3000), "2026-12-17"), "went");
    // Went tapped before any log: logging doesn't make it "auto".
    const mine = markLogged(setAnswer(null, "2026-12-18", "went", 1000), "2026-12-18", 2000);
    assert.equal(answerOn(markUnlogged(mine, "2026-12-18", 3000), "2026-12-18"), "went");
  });
  it("the evening asks “Did you make it?” only while still Going, from 5 p.m. to 3 a.m.", () => {
    assert.equal(gymQuestion("going", 16), "today");
    assert.equal(gymQuestion("going", 17), "made-it");
    assert.equal(gymQuestion("going", 1), "made-it"); // still that LifeHQ day
    assert.equal(gymQuestion(undefined, 20), "today");
    assert.equal(gymQuestion("went", 20), "today");
  });
  it("sync: answers merge per day; the later change wins", () => {
    const mac = setAnswer(null, "2026-12-17", "going", 1000);
    const phone = markLogged(mac, "2026-12-17", 2000);
    const other = setAnswer(mac, "2026-12-16", "rest", 1500);
    const m = mergeItems(mergeItems(mac, phone), other);
    assert.equal(answerOn(m, "2026-12-17"), "went");
    assert.equal(answerOn(m, "2026-12-16"), "rest");
    assert.deepEqual(mergeItems(phone, other), mergeItems(other, phone));
  });
});

describe("moving gym answers from check-ins", () => {
  const evening = (date: string, gym: string): [string, Day] => [date, readDay({ v: 2, evening: { at: `${date}T23:00:00.000Z`, mood: 3, gym } }, date)!];
  const old = (date: string, gym: string): [string, Day] => [date, readDay({ mood: 3, gym, savedAt: `${date}T22:00:00.000Z` }, date)!];
  const days = Object.fromEntries([evening("2026-12-14", "went"), evening("2026-12-15", "rest"), evening("2026-12-16", "skipped"), old("2026-12-10", "went"), old("2026-12-11", "going later")]);

  it("went → Went, rest and skipped → Rest; history and the week kept", () => {
    const g = migrateGym(null, days)!;
    assert.equal(answerOn(g, "2026-12-14"), "went");
    assert.equal(answerOn(g, "2026-12-15"), "rest");
    assert.equal(answerOn(g, "2026-12-16"), "rest"); // Skipping and Rest are one answer now
    assert.equal(answerOn(g, "2026-12-10"), "went"); // older check-ins too
    assert.equal(answerOn(g, "2026-12-11"), undefined); // "going later" was never an answer
    const w = gymWeek(g, "2026-12-17");
    assert.equal(w.count, 1);
    assert.deepEqual(w.days.slice(0, 3).map((d) => d.answer), ["went", "rest", "rest"]);
    assert.ok(everAnswered(g));
  });
  it("never overwrites a day Fitness has; nothing new → null; two devices write the same", () => {
    const mine = setAnswer(null, "2026-12-14", "rest", 5000);
    const g = migrateGym(mine, days)!;
    assert.equal(answerOn(g, "2026-12-14"), "rest");
    assert.equal(migrateGym(g, days), null);
    assert.deepEqual(migrateGym(null, days), migrateGym(null, days));
    assert.equal(g.items["2026-12-15"].at, at("2026-12-15T23:00:00.000Z"));
  });
  it("the check-in no longer has gym: a new close-out can't write one", () => {
    const d = closeOut(null, { mood: 4, gym: "went" } as never, "2026-12-17T23:00:00.000Z");
    assert.equal(d.evening?.gym, undefined);
    assert.equal(migrateGym(null, { "2026-12-17": readDay(d, "2026-12-17") }), null);
  });
});

describe("the week and the goal", () => {
  it("Monday to Sunday; Going shows today only; future days marked", () => {
    let g = setAnswer(null, "2026-12-14", "went", 1);
    g = setAnswer(g, "2026-12-15", "going", 1); // a past Going is no answer
    g = setAnswer(g, "2026-12-16", "rest", 1);
    g = setAnswer(g, "2026-12-17", "going", 1);
    const w = gymWeek(g, "2026-12-17");
    assert.deepEqual(w.days.map((d) => d.answer ?? null), ["went", null, "rest", "going", null, null, null]);
    assert.deepEqual(w.days.map((d) => d.future), [false, false, false, false, true, true, true]);
    assert.equal(w.count, 1);
    // Monday: a new week.
    assert.equal(gymWeek(g, "2026-12-21").count, 0);
  });
  it("goal line: N of goal, met, and Off", () => {
    assert.equal(goalLine(2, 3), "2 of 3 this week");
    assert.equal(goalLine(3, 3), "3 of 3 this week · Goal met");
    assert.equal(goalLine(4, 3), "4 of 3 this week · Goal met");
    assert.equal(goalLine(1, 0), "1 gym day this week");
    assert.equal(goalLine(2, 0), "2 gym days this week");
  });
});

describe("the gym reminder", () => {
  const off = readReminders(null, DEFAULT_GYM_REMINDERS);
  const level = (l: "light" | "average" | "persistent", s: Reminders = off) => setAllLevels(s, l, "2026-12-01T12:00:00.000Z");
  // Thu Dec 17 2026; Wed Dec 16; Sat Dec 19; Sun Dec 20 (Toronto).
  const due = (settings: Reminders, iso: string, gym: unknown = null, sent = {}) => dueGymReminders({ settings, zone: ZONE, nowMs: at(iso), gym, sent });

  it("off by default; 6 p.m. by default", () => {
    assert.equal(off.time, "18:00");
    assert.deepEqual(due(off, "2026-12-17T19:00:00-05:00"), []);
  });
  it("Persistent: every day at 6 p.m. if there's no answer", () => {
    const s = level("persistent");
    assert.deepEqual(due(s, "2026-12-17T17:59:00-05:00"), []);
    assert.deepEqual(due(s, "2026-12-17T18:00:00-05:00"), ["push", "text", "email"]);
    assert.deepEqual(due(s, "2026-12-18T01:00:00-05:00"), ["push", "text", "email"]); // still Thursday's LifeHQ day
  });
  it("Average: Wednesdays and Saturdays; Light: Sundays", () => {
    const avg = level("average");
    assert.equal(due(avg, "2026-12-16T18:30:00-05:00").length, 3);
    assert.equal(due(avg, "2026-12-17T18:30:00-05:00").length, 0);
    assert.equal(due(avg, "2026-12-19T18:30:00-05:00").length, 3);
    const light = level("light");
    assert.equal(due(light, "2026-12-19T18:30:00-05:00").length, 0);
    assert.equal(due(light, "2026-12-20T18:30:00-05:00").length, 3);
  });
  it("only when today has no answer or is still Going", () => {
    const s = setChannelLevel(off, "push", "persistent", "2026-12-01T12:00:00.000Z");
    const t = "2026-12-17T18:30:00-05:00";
    assert.deepEqual(due(s, t, setAnswer(null, "2026-12-17", "going", 1)), ["push"]);
    assert.deepEqual(due(s, t, setAnswer(null, "2026-12-17", "went", 1)), []);
    assert.deepEqual(due(s, t, setAnswer(null, "2026-12-17", "rest", 1)), []);
    // Yesterday's answer doesn't count for today.
    assert.deepEqual(due(s, t, setAnswer(null, "2026-12-16", "went", 1)), ["push"]);
  });
  it("in the profile zone, not the device's", () => {
    const s = setChannelLevel(off, "push", "persistent", "2026-12-01T12:00:00.000Z");
    // 6:30 p.m. in Madrid is 12:30 p.m. in Toronto: not yet, for a Toronto profile.
    assert.deepEqual(due(s, "2026-12-17T18:30:00+01:00"), []);
    assert.deepEqual(dueGymReminders({ settings: s, zone: "Europe/Madrid", nowMs: at("2026-12-17T18:30:00+01:00"), gym: null, sent: {} }), ["push"]);
  });
  it("one per day: never twice for a date; a change after the time waits for tomorrow", () => {
    const s = setChannelLevel(off, "push", "persistent", "2026-12-01T12:00:00.000Z");
    assert.deepEqual(due(s, "2026-12-17T20:00:00-05:00", null, { push: "2026-12-17" }), []);
    const late = setChannelLevel(off, "push", "persistent", "2026-12-17T23:30:00.000Z"); // 6:30 p.m. Toronto
    assert.deepEqual(due(late, "2026-12-17T19:00:00-05:00"), []);
    assert.deepEqual(due(late, "2026-12-18T18:30:00-05:00"), ["push"]);
    // The banner and notification share one id per day, so every device adds the same one.
    assert.equal(gymReminderId("2026-12-17"), "fitness:gym:2026-12-17");
    const d = dismissGym(null, "2026-12-17", at("2026-12-17T23:40:00Z"));
    assert.ok(readDismissedGym(d).dismissed["2026-12-17"]);
    // Pruned after 2 days.
    assert.ok(!readDismissedGym(dismissGym(d, "2026-12-20", at("2026-12-20T23:40:00Z"))).dismissed["2026-12-17"]);
  });
});
