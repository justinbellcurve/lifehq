// Check-in days and the sync merge, on made-up priorities. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cardPhase, carryOver, checkinAutoCollapse, closeOut, mergeCheckIn, readCheckinSettings, readDay, recap, setPriorities, streak, tick, weekNumbers } from "./checkinModel.ts";
import { isCollapsed } from "./collapse.ts";
import { resolveRemote, stable } from "./syncMerge.ts";
import { dayIn } from "./zoneTime.ts";

let n = 0;
const id = () => `p${++n}`;
const T = (h: number) => `2026-12-17T${String(h).padStart(2, "0")}:00:00.000Z`;

describe("old check-ins", () => {
  const old = { mood: 4, energy: 3, gym: "later", top3: ["Water the plants", "", ""], savedAt: T(14) };
  it("count as both parts, with nothing ticked and no gym answer for 'later'", () => {
    const d = readDay(old, "2026-12-17")!;
    assert.equal(d.legacy, true);
    assert.equal(d.evening?.gym, undefined);
    assert.equal(cardPhase(d, 9, 0), "closed");
  });
  it("aren't offered as left from yesterday, nor counted as priorities finished", () => {
    assert.deepEqual(carryOver(readDay(old, "2026-12-16"), []), []);
    assert.deepEqual(weekNumbers({ "2026-12-16": readDay(old, "2026-12-16") }, "2026-12-17"), { finished: 0, set: 0, mood: 4 });
  });
});

describe("the day", () => {
  it("morning → day → evening at 5 p.m. → closed; the day ends at 3 a.m.", () => {
    const set = readDay(setPriorities(null, ["Write the report"], T(13), id), "2026-12-17");
    assert.equal(cardPhase(null, 9, 0), "morning");
    assert.equal(cardPhase(set, 16, 59), "day");
    assert.equal(cardPhase(set, 17, 0), "evening");
    assert.equal(cardPhase(null, 17, 0), "evening", "no priorities by 5 p.m.");
    assert.equal(cardPhase(set, 0, 30), "evening", "half past midnight is still the evening");
    assert.equal(dayIn(Date.parse("2026-12-18T00:30:00-05:00"), "America/Toronto"), "2026-12-17");
  });
  it("carry-over offers unfinished ones not already today", () => {
    let y = setPriorities(null, ["Call the bank", "Fix the shelf"], T(13), id);
    y = tick(y, y.morning!.priorities[0].id, true, T(15));
    assert.deepEqual(carryOver(readDay(y, "d"), []).map((p) => p.text), ["Fix the shelf"]);
    assert.deepEqual(carryOver(readDay(y, "d"), ["fix the shelf"]), []);
    assert.match(recap(readDay(closeOut(y, { mood: 4 }, T(22)), "d")!), /^1 of 2 done, mood 4\. “Fix the shelf” will be waiting tomorrow\.$/);
  });
  it("streak: either half counts; today doesn't break it", () => {
    const s = streak({ "2026-12-15": { set: true }, "2026-12-16": { closed: true } }, "2026-12-17");
    assert.equal(s.inARow, 2);
    assert.equal(s.suns.length, 14);
    assert.equal(s.suns.at(-1)?.today, true);
  });
});

describe("merging two devices", () => {
  const base = setPriorities(null, ["Write the report", "Go for a run"], T(13), id);
  const [a] = base.morning!.priorities;
  it("a tick on one device and a close-out on the other both survive, in either order", () => {
    const phone = tick(base, a.id, true, T(15));
    const mac = closeOut(base, { mood: 3 }, T(20));
    const m1 = mergeCheckIn(phone, mac);
    assert.equal(stable(m1), stable(mergeCheckIn(mac, phone)));
    const d = readDay(m1, "d")!;
    assert.equal(d.morning?.priorities[0].done?.done, true);
    assert.equal(d.evening?.mood, 3);
  });
  it("an untick has its own time, so an older tick doesn't come back", () => {
    const ticked = tick(base, a.id, true, T(14));
    const unticked = tick(ticked, a.id, false, T(16));
    assert.equal(readDay(mergeCheckIn(ticked, unticked), "d")!.morning!.priorities[0].done?.done, false);
    assert.equal(readDay(mergeCheckIn(unticked, ticked), "d")!.morning!.priorities[0].done?.done, false);
  });
  it("resolveRemote: the offline device's edit is merged whether it is older or newer", () => {
    const cloud = { value: tick(base, a.id, true, T(15)), at: 1000 };
    const older = { value: closeOut(base, { mood: 2 }, T(14)), at: 900 };
    const newer = { value: closeOut(base, { mood: 2 }, T(16)), at: 1100 };
    for (const local of [older, newer]) {
      const r = resolveRemote(local, true, cloud, mergeCheckIn, 2000);
      assert.equal(r.action, "write");
      if (r.action === "write") {
        assert.ok(r.at > cloud.at, "newer than the cloud row, so the trigger accepts it");
        const d = readDay(r.value, "d")!;
        assert.equal(d.evening?.mood, 2);
        assert.equal(d.morning?.priorities[0].done?.done, true);
      }
    }
  });
  it("no write back when the merge equals the cloud; an old echo changes nothing", () => {
    const v = closeOut(base, { mood: 5 }, T(20));
    assert.deepEqual(resolveRemote({ value: base, at: 900 }, false, { value: v, at: 1000 }, mergeCheckIn, 2000), { action: "take" });
    assert.deepEqual(resolveRemote({ value: v, at: 1000 }, false, { value: base, at: 900 }, mergeCheckIn, 2000), { action: "keep" });
  });
});

describe("with the reminder rules", async () => {
  const { dueReminders, readReminders, setChannelLevel } = await import("./remindersModel.ts");
  const { dayStatus } = await import("./checkinModel.ts");
  const s = { ...setChannelLevel(readReminders(null), "push", "persistent", "2026-12-01T00:00:00Z"), evening: { on: true, time: "19:00" } };
  const due = (raw: unknown, now: string, zone = "America/Toronto") =>
    dueReminders({ settings: s, zone, nowMs: Date.parse(now), checkIns: { "2026-12-18": dayStatus(readDay(raw, "2026-12-18")) }, sent: {} });

  it("either part counts as checking in; the evening nudge looks at the evening part", () => {
    const set = setPriorities(null, ["Plan the week"], T(13), id);
    assert.deepEqual(due(set, "2026-12-18T19:00:00-05:00"), { morning: [], evening: ["push"] });
    assert.deepEqual(due(closeOut(set, {}, T(23)), "2026-12-18T19:00:00-05:00"), { morning: [], evening: [] });
    assert.deepEqual(due({ mood: 3, top3: [] }, "2026-12-18T19:00:00-05:00"), { morning: [], evening: [] }, "an old check-in is both parts");
  });

  it("a check-in saved in Madrid's morning (its own date) stops Toronto's 8 a.m. for that date", () => {
    const madridMorning = Date.parse("2026-12-18T08:00:00+01:00");
    assert.equal(dayIn(madridMorning, "Europe/Madrid"), "2026-12-18", "the card uses the device's zone");
    const set = setPriorities(null, ["See the old town"], new Date(madridMorning).toISOString(), id);
    assert.deepEqual(due(set, "2026-12-18T08:00:00-05:00").morning, []);
  });

  it("a time zone change mid-day keeps the day's key: nothing counted twice or skipped", () => {
    // Set in Toronto at 9 a.m.; after landing in Madrid at 1 a.m. local it's still that day (before 3 a.m.).
    assert.equal(dayIn(Date.parse("2026-12-17T09:00:00-05:00"), "America/Toronto"), "2026-12-17");
    assert.equal(dayIn(Date.parse("2026-12-18T01:00:00+01:00"), "Europe/Madrid"), "2026-12-17");
    const st = streak({ "2026-12-16": { set: true }, "2026-12-17": { set: true, closed: true } }, "2026-12-18");
    assert.equal(st.inARow, 2);
    assert.equal(st.suns.filter((x) => x.set || x.closed).length, 2);
  });
});

describe("week numbers", () => {
  it("count Monday to today: priorities finished and average mood (no gym: that's Fitness's now)", () => {
    let mon = setPriorities(null, ["A", "B"], T(9), id);
    mon = tick(mon, mon.morning!.priorities[0].id, true, T(10));
    mon = closeOut(mon, { mood: 4 }, T(22));
    const tue = closeOut(setPriorities(null, ["C"], T(9), id), { mood: 3 }, T(22));
    const lastSun = closeOut(null, { mood: 1 }, T(22));
    const w = weekNumbers({ "2026-12-14": readDay(mon, "2026-12-14"), "2026-12-15": readDay(tue, "2026-12-15"), "2026-12-13": readDay(lastSun, "2026-12-13") }, "2026-12-17");
    assert.deepEqual(w, { finished: 1, set: 3, mood: 3.5 });
  });
  it("closing out again keeps an old gym answer as stored, and never writes a new one", () => {
    const old = { v: 2, evening: { at: T(22), mood: 2, gym: "went" } };
    const again = closeOut(old, { mood: 4 }, T(23));
    assert.equal(again.evening?.gym, "went");
    assert.equal(closeOut(null, { mood: 4, gym: "went" } as never, T(23)).evening?.gym, undefined);
    // The recap doesn't mention it.
    assert.doesNotMatch(recap(readDay(again, "2026-12-17")!), /gym|rest/i);
  });
});

describe("Collapse after I close out the day", () => {
  const id = () => "p1";
  it("is on by default; a saved choice is kept", () => {
    assert.equal(readCheckinSettings(undefined).collapseAfterClose, true);
    assert.equal(readCheckinSettings({ v: 1, collapseAfterClose: false }).collapseAfterClose, false);
    assert.equal(readCheckinSettings({ v: 1, collapseAfterClose: "no" }).collapseAfterClose, true);
  });
  it("collapses from the data: closed out on another device collapses it here", () => {
    const on = readCheckinSettings(undefined);
    const morning = readDay(setPriorities(null, ["Call the bank"], "2026-12-17T13:00:00.000Z", id), "2026-12-17");
    assert.equal(checkinAutoCollapse(on, morning), false);
    // The Mac closed out the day; the phone reads the synced day.
    const closed = readDay(closeOut(setPriorities(null, ["Call the bank"], "2026-12-17T13:00:00.000Z", id), { mood: 4 }, "2026-12-18T02:00:00.000Z"), "2026-12-17");
    assert.equal(checkinAutoCollapse(on, closed), true);
    assert.equal(isCollapsed(undefined, "2026-12-17", checkinAutoCollapse(on, closed)), true);
    // Expanded by hand today: stays open today.
    assert.equal(isCollapsed({ collapsed: false, day: "2026-12-17" }, "2026-12-17", checkinAutoCollapse(on, closed)), false);
    // At 3 a.m. it's a new day with no evening yet: open again, nothing stored to clear.
    assert.equal(isCollapsed({ collapsed: false, day: "2026-12-17" }, "2026-12-18", checkinAutoCollapse(on, undefined)), false);
  });
  it("an old-style check-in counts as closed", () => {
    const old = readDay({ mood: 3, gym: "went", savedAt: "2026-12-17T22:00:00.000Z" }, "2026-12-17");
    assert.equal(checkinAutoCollapse(readCheckinSettings(undefined), old), true);
  });
  it("with the setting off there's no rule", () => {
    assert.equal(checkinAutoCollapse(readCheckinSettings({ v: 1, collapseAfterClose: false }), undefined), null);
  });
});
