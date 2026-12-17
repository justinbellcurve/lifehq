// Check-in reminder rules, on made-up check-ins. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_REMINDERS,
  describeReminders,
  dueReminders,
  overallLevel,
  readReminders,
  setAllLevels,
  setChannelLevel,
  toggleDay,
  type CheckinReminders,
  type DayStatus,
  type SentDates,
} from "./remindersModel.ts";
import { dayIn, sameClock } from "./zoneTime.ts";

const TO = "America/Toronto";
const MAD = "Europe/Madrid";
const OLD = "2026-12-01T12:00:00Z"; // settings changed long ago

const at = (iso: string) => Date.parse(iso);
function with_(levels: Partial<Record<"push" | "text" | "email", "off" | "light" | "average" | "persistent">>, extra: Partial<CheckinReminders> = {}) {
  let s: CheckinReminders = { ...DEFAULT_REMINDERS, ...extra };
  for (const [c, l] of Object.entries(levels)) s = setChannelLevel(s, c as "push", l, OLD);
  return s;
}
function due(settings: CheckinReminders, now: string, checkIns: Record<string, DayStatus> = {}, sent: SentDates = {}, zone = TO) {
  return dueReminders({ settings, zone, nowMs: at(now), checkIns, sent });
}

describe("levels", () => {
  it("everything is Off by default, so nothing is ever due", () => {
    const s = readReminders(null);
    assert.equal(overallLevel(s), "off");
    assert.equal(s.time, "08:00");
    assert.equal(s.evening.on, false);
    assert.equal(s.evening.time, "19:00");
    assert.deepEqual(due(s, "2026-12-17T20:00:00-05:00"), { morning: [], evening: [] });
  });

  it("Persistent: every day at the time, only if there's no check-in today", () => {
    const s = with_({ push: "persistent" });
    assert.deepEqual(due(s, "2026-12-17T07:59:00-05:00").morning, []);
    assert.deepEqual(due(s, "2026-12-17T08:00:00-05:00").morning, ["push"]);
    assert.deepEqual(due(s, "2026-12-17T08:00:00-05:00", { "2026-12-16": { set: true, closed: true } }).morning, ["push"], "yesterday doesn't count");
    assert.deepEqual(due(s, "2026-12-17T09:00:00-05:00", { "2026-12-17": { set: true } }).morning, []);
    assert.deepEqual(due(s, "2026-12-17T09:00:00-05:00", { "2026-12-17": { closed: true } }).morning, [], "either part counts");
  });

  it("Light: Sundays, unless there was a check-in since Monday", () => {
    const s = with_({ email: "light" });
    assert.deepEqual(due(s, "2026-12-19T09:00:00-05:00").morning, [], "Saturday isn't a reminder day");
    assert.deepEqual(due(s, "2026-12-20T09:00:00-05:00").morning, ["email"]);
    assert.deepEqual(due(s, "2026-12-20T09:00:00-05:00", { "2026-12-14": { set: true } }).morning, [], "Monday's check-in counts");
    assert.deepEqual(due(s, "2026-12-20T09:00:00-05:00", { "2026-12-13": { set: true } }).morning, ["email"], "last Sunday's doesn't");
  });

  it("Average: Wednesday and Saturday; a Wednesday check-in doesn't skip Saturday", () => {
    const s = with_({ push: "average" });
    assert.deepEqual(due(s, "2026-12-16T08:00:00-05:00").morning, ["push"]);
    assert.deepEqual(due(s, "2026-12-17T08:00:00-05:00").morning, []);
    assert.deepEqual(due(s, "2026-12-19T08:00:00-05:00", { "2026-12-16": { set: true, closed: true } }).morning, ["push"]);
    assert.deepEqual(due(s, "2026-12-19T08:00:00-05:00", { "2026-12-17": { set: true } }).morning, [], "Thursday's counts");
  });

  it("the top choice sets every channel; different channels show Custom", () => {
    let s = setAllLevels(readReminders(null), "average", OLD);
    assert.equal(overallLevel(s), "average");
    assert.deepEqual(s.channels.text.days, [3, 6]);
    s = setChannelLevel(s, "email", "persistent", OLD);
    assert.equal(overallLevel(s), "custom");
    s = setAllLevels(s, "average", OLD);
    s = toggleDay(s, "push", 1, OLD);
    assert.equal(overallLevel(s), "custom", "changed days are custom too");
  });
});

describe("mixed channels and custom days", () => {
  it("each channel counts back to its own previous reminder day", () => {
    const s = with_({ push: "persistent", email: "average" });
    // Saturday, checked in Thursday: push (today only) is due, email (Thu–Sat) isn't.
    assert.deepEqual(due(s, "2026-12-19T08:00:00-05:00", { "2026-12-17": { set: true } }).morning, ["push"]);
  });

  it("custom days: a day turned off isn't a reminder day; a channel with none left is Off", () => {
    let s = with_({ text: "average" });
    s = toggleDay(s, "text", 1, OLD); // add Monday
    assert.deepEqual(s.channels.text.days, [1, 3, 6]);
    assert.deepEqual(due(s, "2026-12-21T08:00:00-05:00").morning, ["text"]);
    // Monday's window starts after Saturday: a Sunday check-in counts
    assert.deepEqual(due(s, "2026-12-21T08:00:00-05:00", { "2026-12-20": { set: true } }).morning, []);
    s = toggleDay(toggleDay(toggleDay(s, "text", 1, OLD), "text", 3, OLD), "text", 6, OLD);
    assert.equal(s.channels.text.level, "off");
  });
});

describe("pause", () => {
  it("pauses until the date, then resumes by itself", () => {
    const s = with_({ push: "persistent" }, { pauseUntil: "2026-12-19" });
    assert.deepEqual(due(s, "2026-12-18T09:00:00-05:00").morning, []);
    assert.deepEqual(due(s, "2026-12-19T09:00:00-05:00").morning, ["push"]);
  });
});

describe("time and days", () => {
  it("a check-in just before the time stops it; one just after stops it too if it wasn't sent yet", () => {
    const s = with_({ push: "persistent" });
    assert.deepEqual(due(s, "2026-12-17T08:00:00-05:00", { "2026-12-17": { set: true } }).morning, [], "checked in at 7:59");
    // The reminder went out at 8:00; a check-in at 8:01 means nothing more is due today.
    assert.deepEqual(due(s, "2026-12-17T08:01:00-05:00", { "2026-12-17": { set: true } }, { morning: { push: "2026-12-17" } }).morning, []);
    assert.deepEqual(due(s, "2026-12-17T08:01:00-05:00", {}, { morning: { push: "2026-12-17" } }).morning, [], "never twice a day");
  });

  it("daylight saving: still 8:00 local on the day the clocks change", () => {
    const s = with_({ push: "persistent" });
    assert.deepEqual(due(s, "2027-03-14T07:59:00-04:00").morning, []);
    assert.deepEqual(due(s, "2027-03-14T08:00:00-04:00", {}, { morning: { push: "2027-03-13" } }).morning, ["push"]);
    assert.deepEqual(due(s, "2027-11-07T07:30:00-05:00").morning, []);
    assert.deepEqual(due(s, "2027-11-07T08:00:00-05:00").morning, ["push"]);
  });

  it("a day ends at 3:00 a.m.: half past midnight is still the day before", () => {
    assert.equal(dayIn(at("2026-12-18T00:30:00-05:00"), TO), "2026-12-17");
    assert.equal(dayIn(at("2026-12-18T02:59:00-05:00"), TO), "2026-12-17");
    assert.equal(dayIn(at("2026-12-18T03:00:00-05:00"), TO), "2026-12-18");
    const s = with_({ push: "persistent" }, { evening: { on: true, time: "23:30" } });
    assert.deepEqual(due(s, "2026-12-18T00:30:00-05:00", { "2026-12-17": { set: true } }).evening, ["push"], "Thursday's nudge, after midnight");
    assert.deepEqual(due(s, "2026-12-18T00:30:00-05:00", { "2026-12-17": { set: true, closed: true } }).evening, []);
  });

  it("turned on or changed after today's time: the first one is the next scheduled one", () => {
    let s = readReminders(null);
    s = setChannelLevel(s, "push", "persistent", "2026-12-17T10:00:00-05:00");
    assert.deepEqual(due(s, "2026-12-17T10:30:00-05:00").morning, []);
    assert.deepEqual(due(s, "2026-12-18T08:00:00-05:00").morning, ["push"]);
    s = setChannelLevel(readReminders(null), "push", "persistent", "2026-12-17T07:00:00-05:00");
    assert.deepEqual(due(s, "2026-12-17T08:00:00-05:00").morning, ["push"], "changed before the time: today counts");
    s = { ...with_({ push: "persistent" }), time: "07:00", timeAt: "2026-12-17T07:30:00-05:00" };
    assert.deepEqual(due(s, "2026-12-17T07:45:00-05:00").morning, [], "moving the time earlier doesn't fire right away");
  });
});

describe("evening nudge", () => {
  it("is off by default; when on, due only if today isn't closed out, tracked apart from the morning", () => {
    assert.deepEqual(due(with_({ push: "persistent" }), "2026-12-17T19:30:00-05:00").evening, []);
    const s = with_({ push: "persistent", email: "average" }, { evening: { on: true, time: "19:00" } });
    const sent = { morning: { push: "2026-12-17" } };
    assert.deepEqual(due(s, "2026-12-17T18:59:00-05:00", { "2026-12-17": { set: true } }, sent).evening, []);
    assert.deepEqual(due(s, "2026-12-17T19:00:00-05:00", { "2026-12-17": { set: true } }, sent), { morning: [], evening: ["push"] });
    assert.deepEqual(due(s, "2026-12-17T19:00:00-05:00", { "2026-12-17": { set: true, closed: true } }).evening, []);
    assert.deepEqual(due(s, "2026-12-17T19:05:00-05:00", {}, { evening: { push: "2026-12-17" } }).evening, []);
  });
});

describe("time zones", () => {
  const s = with_({ push: "persistent" });

  it("going away: Toronto 8 a.m. sent, then Madrid's next morning is a new date", () => {
    const sent = { morning: { push: "2026-12-17" } };
    assert.deepEqual(due(s, "2026-12-18T08:00:00+01:00", {}, sent, MAD).morning, ["push"]);
  });

  it("Toronto 7 p.m. to Madrid 7 p.m. the next day is 18 hours, and it still goes", () => {
    const e = with_({ push: "persistent" }, { evening: { on: true, time: "19:00" } });
    const sent = { evening: { push: "2026-12-17" } };
    assert.equal(at("2026-12-18T19:00:00+01:00") - at("2026-12-17T19:00:00-05:00"), 18 * 3_600_000);
    assert.deepEqual(due(e, "2026-12-18T19:00:00+01:00", {}, sent, MAD).evening, ["push"]);
  });

  it("never twice for the same date: Madrid at 8 a.m., then Toronto's 8 a.m. that day is skipped", () => {
    const sent = { morning: { push: "2026-12-18" } };
    assert.deepEqual(due(s, "2026-12-18T08:00:00-05:00", {}, sent, TO).morning, []);
    assert.deepEqual(due(s, "2026-12-19T08:00:00-05:00", {}, sent, TO).morning, ["push"]);
  });

  it("keeping Toronto while in Madrid: a Madrid morning check-in stops Toronto's 8 a.m. for that date", () => {
    // 8 a.m. in Madrid is 2 a.m. in Toronto: the device saves checkin:2026-12-18 (its own date).
    assert.equal(dayIn(at("2026-12-18T08:00:00+01:00"), MAD), "2026-12-18");
    assert.equal(dayIn(at("2026-12-18T08:00:00+01:00"), TO), "2026-12-17", "an instant would land on the wrong day");
    assert.deepEqual(due(s, "2026-12-18T08:00:00-05:00", { "2026-12-18": { set: true } }, {}, TO).morning, []);
  });

  it("coming home: the date already reminded in Madrid isn't reminded again in Toronto", () => {
    const sent = { morning: { push: "2026-12-20" } }; // Madrid, 8 a.m. Dec 20
    assert.deepEqual(due(s, "2026-12-20T08:00:00-05:00", {}, sent, TO).morning, []);
    assert.deepEqual(due(s, "2026-12-21T08:00:00-05:00", {}, sent, TO).morning, ["push"]);
  });

  it("two devices in different zones: only the dates their check-ins were saved for count", () => {
    // A Mac at home closed out Thursday at 11 p.m. Toronto (5 a.m. Friday in Madrid); a phone is in Madrid.
    const checkIns = { "2026-12-17": { set: true, closed: true } };
    assert.deepEqual(due(s, "2026-12-18T08:00:00+01:00", checkIns, {}, MAD).morning, ["push"], "Friday hasn't been checked in");
    assert.deepEqual(due(s, "2026-12-18T08:00:00+01:00", { ...checkIns, "2026-12-18": { set: true } }, {}, MAD).morning, []);
  });

  it("same clock now and for months: Toronto and New York; not Toronto and Madrid", () => {
    const now = at("2026-12-17T12:00:00Z");
    assert.equal(sameClock(TO, "America/New_York", now), true);
    assert.equal(sameClock(TO, MAD, now), false);
    assert.equal(sameClock("Europe/London", "Africa/Abidjan", now), false, "same now, but London's summer time starts in March");
  });
});

describe("summary", () => {
  it("reads as one plain sentence", () => {
    let s = setChannelLevel(setChannelLevel(readReminders(null), "push", "persistent", OLD), "email", "average", OLD);
    s = { ...s, time: "19:00" };
    assert.equal(describeReminders(s), "Push every day and email on Wednesdays and Saturdays at 7:00 p.m., only if you haven't checked in.");
    s = setChannelLevel(s, "text", "persistent", OLD);
    assert.equal(describeReminders(s), "Push and text every day and email on Wednesdays and Saturdays at 7:00 p.m., only if you haven't checked in.");
  });

  it("covers off, the evening nudge and a pause", () => {
    assert.equal(describeReminders(readReminders(null)), "No check-in reminders.");
    const s = with_({ email: "light" }, { evening: { on: true, time: "19:00" }, pauseUntil: "2026-12-26" });
    assert.equal(
      describeReminders(s, "2026-12-17"),
      "Paused until Sat, Dec 26. After that: email on Sundays at 8:00 a.m., only if you haven't checked in. Then a nudge at 7:00 p.m. if you haven't closed out the day.",
    );
    assert.match(describeReminders(s, "2026-12-26"), /^Email on Sundays/);
  });
});
