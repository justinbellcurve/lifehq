// Lists that fill spare height: the step rules and where they settle. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fillStart, fillStep, settleFill } from "./fill.ts";

const rows = (n: number, h = 56) => Array.from({ length: n }, () => h);

describe("fill", () => {
  it("fits 2 more: four 56px rows with 8px gaps need 248px; 376px holds six", () => {
    assert.equal(settleFill(rows(10), 8, 376, 4, 8), 6);
    assert.equal(settleFill(rows(10), 8, 375, 4, 8), 5); // the 6th would be cut off by 1px: not shown
  });
  it("fits 0: no spare height, or less than one whole item", () => {
    assert.equal(settleFill(rows(10), 8, 248, 4, 8), 4);
    assert.equal(settleFill(rows(10), 8, 300, 4, 8), 4);
    // A shorter area than the minimum needs never goes below the minimum (the area's floor is the min items).
    assert.equal(settleFill(rows(10), 8, 100, 4, 8), 4);
  });
  it("never exceeds max or the data", () => {
    assert.equal(settleFill(rows(20), 8, 5000, 4, 8), 8);
    assert.equal(settleFill(rows(5), 8, 5000, 4, 8), 5);
    assert.equal(settleFill(rows(2), 8, 5000, 4, 8), 2);
    assert.equal(settleFill([], 8, 5000, 4, 8), 0);
  });
  it("uneven heights: stops at the first item that doesn't fit whole", () => {
    // 4 × 56 + gaps = 248; then 80 (→ 336) fits in 340, the next 20 (→ 364) doesn't.
    assert.equal(settleFill([56, 56, 56, 56, 80, 20, 20], 8, 340, 4, 8), 5);
  });
  it("steps: grow one at a time, shrink once on overflow and remember it, so it never bounces", () => {
    const L = { min: 4, max: 8, total: 10 };
    let s = fillStart(L);
    assert.deepEqual(s, { count: 4, ceiling: null });
    s = fillStep(s, true, L);
    assert.equal(s.count, 5);
    s = fillStep(s, false, L); // the 5th didn't fit
    assert.deepEqual(s, { count: 4, ceiling: 5 });
    assert.equal(fillStep(s, true, L), s); // the 4th fits, but 5 is known not to: stays, same object
    assert.equal(fillStep({ count: 4, ceiling: null }, false, L).count, 4); // never below min
    assert.equal(fillStep({ count: 8, ceiling: null }, true, L).count, 8); // never above max
    assert.equal(fillStep({ count: 7, ceiling: null }, true, { ...L, total: 6 }).count, 6); // data shrank
  });
  it("two fill widgets in a row can't feed each other: each settles from its own area, which extras don't change", () => {
    // Row height comes from a taller neighbour (500px of list area each); each widget's natural height is its
    // minimum, so the row is the same whatever counts they settle on, and settling again gives the same answer.
    const a = settleFill(rows(10, 56), 8, 500, 4, 8);
    const b = settleFill(rows(10, 72), 12, 500, 4, 8);
    assert.deepEqual([a, b], [7, 6]);
    assert.deepEqual([settleFill(rows(10, 56), 8, 500, 4, 8), settleFill(rows(10, 72), 12, 500, 4, 8)], [a, b]);
  });
});
