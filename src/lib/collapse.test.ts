// Collapsed widgets on phones. Made-up ids and dates. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isCollapsed, readChoices, setChoice } from "./collapse.ts";

describe("readChoices", () => {
  it("keeps well-formed choices only", () => {
    assert.deepEqual(readChoices(null), {});
    assert.deepEqual(readChoices("x"), {});
    assert.deepEqual(
      readChoices({ news: { collapsed: true, day: "2026-12-17" }, bad: { collapsed: "yes" }, worse: null, odd: { collapsed: false } }),
      { news: { collapsed: true, day: "2026-12-17" } },
    );
  });
  it("setChoice replaces one widget's choice", () => {
    const a = setChoice({}, "news", true, "2026-12-17");
    const b = setChoice(a, "news", false, "2026-12-18");
    assert.deepEqual(b, { news: { collapsed: false, day: "2026-12-18" } });
    assert.deepEqual(a, { news: { collapsed: true, day: "2026-12-17" } });
  });
});

describe("isCollapsed: widgets without a rule", () => {
  it("expanded until collapsed, and it stays that way on later days", () => {
    assert.equal(isCollapsed(undefined, "2026-12-17", null), false);
    assert.equal(isCollapsed({ collapsed: true, day: "2026-12-01" }, "2026-12-17", null), true);
    assert.equal(isCollapsed({ collapsed: false, day: "2026-12-01" }, "2026-12-17", null), false);
  });
});

describe("isCollapsed: check-in's 'Collapse after I close out the day'", () => {
  const today = "2026-12-17";
  it("collapses once today's evening part is done (on any device), not before", () => {
    assert.equal(isCollapsed(undefined, today, false), false);
    assert.equal(isCollapsed(undefined, today, true), true);
  });
  it("expanding by hand today keeps it open for the rest of today", () => {
    assert.equal(isCollapsed({ collapsed: false, day: today }, today, true), false);
  });
  it("…and from 3 a.m. the next day the rule decides again (open for the morning)", () => {
    // The next LifeHQ day: evening not done yet, yesterday's hand-expand no longer counts.
    assert.equal(isCollapsed({ collapsed: false, day: today }, "2026-12-18", false), false);
    assert.equal(isCollapsed({ collapsed: true, day: today }, "2026-12-18", false), false);
    // And when that day is closed out, it collapses again.
    assert.equal(isCollapsed({ collapsed: false, day: today }, "2026-12-18", true), true);
  });
  it("collapsing by hand during the day holds for that day only", () => {
    assert.equal(isCollapsed({ collapsed: true, day: today }, today, false), true);
    assert.equal(isCollapsed({ collapsed: true, day: today }, "2026-12-18", false), false);
  });
  it("with the setting off (no rule), check-in is like any other widget", () => {
    assert.equal(isCollapsed({ collapsed: true, day: "2026-12-01" }, today, null), true);
  });
});
