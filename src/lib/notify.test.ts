// The notification centre: dedupe by id, read state across devices, clearing, 30 days. Made-up data.
// Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mergeItems } from "./itemMap.ts";
import { addNotice, clearNotices, hasNotice, KEEP_MS, listNotices, markRead, readIds, restoreNotices, unreadCount, type NewNotice } from "./notifyModel.ts";
import { resolveRemote } from "./syncMerge.ts";

const T0 = Date.parse("2026-12-17T15:00:00Z");
const game: NewNotice = { id: "sports:401", widget: "sports", title: "Hawks at Owls", text: "Starts at 7:00 p.m.", time: T0, link: { widget: "sports", target: "nhl:90001" } };
const bday: NewNotice = { id: "birthday:p1:2026", widget: "birthdays", title: "Today is Alex's 30th birthday!", text: "Send them a message", time: T0 + 3_600_000 };

describe("adding", () => {
  it("adds once per id, newest first", () => {
    let m: unknown = addNotice(null, game, T0 + 1000);
    m = addNotice(m, bday, T0 + 3_600_000);
    const again = addNotice(m, { ...game, text: "changed" }, T0 + 5000);
    assert.equal(again, again); // same id: nothing changes
    assert.deepEqual(listNotices(again, T0 + 3_600_000).map((n) => n.id), ["birthday:p1:2026", "sports:401"]);
    assert.equal(listNotices(again, T0 + 3_600_000)[1].text, "Starts at 7:00 p.m.");
    assert.equal(hasNotice(again, "sports:401"), true);
  });
  it("two devices adding the same event write the same item (no duplicate, no conflict)", () => {
    const phone = addNotice(null, game, T0 + 2000);
    const mac = addNotice(null, game, T0 + 9000);
    assert.deepEqual(mergeItems(phone, mac), mergeItems(mac, phone));
    assert.equal(listNotices(mergeItems(phone, mac), T0).length, 1);
  });
  it("never adds one already more than 30 days old", () => {
    assert.equal(listNotices(addNotice(null, game, T0 + KEEP_MS + 1), T0).length, 0);
  });
});

describe("read state", () => {
  it("mark one, mark all, unread count", () => {
    let m: unknown = addNotice(addNotice(null, game, T0), bday, T0);
    assert.equal(unreadCount(listNotices(m, T0 + 4e6)), 2);
    m = markRead(m, ["sports:401"], true, T0 + 4e6);
    assert.equal(unreadCount(listNotices(m, T0 + 4e6)), 1);
    m = markRead(m, listNotices(m, T0 + 4e6).map((n) => n.id), true, T0 + 5e6);
    assert.equal(unreadCount(listNotices(m, T0 + 5e6)), 0);
    m = markRead(m, ["sports:401"], false, T0 + 6e6);
    assert.equal(unreadCount(listNotices(m, T0 + 6e6)), 1);
  });
  it("read on the Mac shows read on the phone, even if the phone adds it again later", () => {
    const shared = addNotice(null, game, T0);
    const mac = markRead(shared, ["sports:401"], true, T0 + 60_000);
    // The phone, offline, saw the game alert late and added it (same id) after the Mac read it.
    const phone = addNotice(null, game, T0 + 120_000);
    for (const merged of [mergeItems(mac, phone), mergeItems(phone, mac)]) assert.equal(listNotices(merged, T0 + 2e5)[0].read, true);
    // Through the sync merge too (cloud = Mac's copy, local = the phone's).
    const r = resolveRemote({ value: phone, at: T0 + 120_000 }, true, { value: mac, at: T0 + 60_000 }, mergeItems, T0 + 2e5);
    assert.equal(r.action, "take");
  });
});

describe("clearing", () => {
  it("clear read leaves markers, so the same id isn't added back; Undo restores", () => {
    let m: unknown = addNotice(addNotice(null, game, T0), bday, T0);
    m = markRead(m, ["sports:401"], true, T0 + 1e6);
    const before = listNotices(m, T0 + 4e6);
    const ids = readIds(before);
    assert.deepEqual(ids, ["sports:401"]);
    m = clearNotices(m, ids, T0 + 4e6);
    assert.deepEqual(listNotices(m, T0 + 4e6).map((n) => n.id), ["birthday:p1:2026"]);
    assert.equal(listNotices(addNotice(m, game, T0 + 5e6), T0 + 5e6).length, 1);
    // Another device that still has it unread doesn't bring it back.
    assert.equal(listNotices(mergeItems(addNotice(null, game, T0), m), T0 + 5e6).length, 1);
    m = restoreNotices(m, before.filter((n) => ids.includes(n.id)), T0 + 6e6);
    assert.equal(listNotices(m, T0 + 6e6).length, 2);
  });
  it("keeps 30 days: older ones are hidden, and dropped on the next write", () => {
    const m = addNotice(null, game, T0);
    assert.equal(listNotices(m, T0 + KEEP_MS).length, 1);
    assert.equal(listNotices(m, T0 + KEEP_MS + 1).length, 0);
    const later = addNotice(m, { ...bday, time: T0 + KEEP_MS + 10 }, T0 + KEEP_MS + 10);
    assert.deepEqual(Object.keys(later.items), ["birthday:p1:2026"]);
  });
});

describe("display", () => {
  it("badge, time and day groups", async () => {
    const { badgeText, noticeTime, groupByDay } = await import("./notifyModel.ts");
    assert.deepEqual([badgeText(0), badgeText(7), badgeText(120)], ["", "7", "99+"]);
    assert.equal(noticeTime(T0 - 20_000, T0), "just now");
    assert.equal(noticeTime(T0 - 5 * 60_000, T0), "5 min ago");
    assert.equal(noticeTime(T0 - 3 * 3_600_000, T0), "3 h ago");
    assert.equal(noticeTime(T0 - 30 * 3_600_000, T0), "yesterday");
    assert.equal(noticeTime(T0 + 10 * 60_000, T0), "in 10 min");
    assert.match(noticeTime(T0 + 3 * 3_600_000, T0), /\d:\d\d/);
    const midday = new Date(2026, 11, 17, 12).getTime();
    const g = groupByDay(listNotices(addNotice(addNotice(null, { ...game, time: midday - 3_600_000 }, midday), { ...bday, time: midday - 30 * 3_600_000 }, midday), midday), midday);
    assert.deepEqual([g.today.length, g.earlier.length], [1, 1]);
  });
});
