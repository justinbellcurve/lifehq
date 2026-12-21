// Swipe between slides: direction lock, threshold, flick, wrap. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FOLLOW_MAX, SWIPE_MIN, followOffset, swipeLock, swipeStep, wrapIndex } from "./swipe.ts";

describe("swipeLock", () => {
  it("waits until the gesture is long enough to tell", () => {
    assert.equal(swipeLock(4, 3), null);
    assert.equal(swipeLock(-6, 6), null);
  });
  it("sideways only when it moves farther sideways than down", () => {
    assert.equal(swipeLock(12, 3), "x");
    assert.equal(swipeLock(-12, -5), "x");
    assert.equal(swipeLock(3, 14), "y");
    assert.equal(swipeLock(-4, -20), "y");
  });
  it("a perfect diagonal is a scroll, never a slide", () => {
    assert.equal(swipeLock(10, 10), "y");
    assert.equal(swipeLock(-10, 10), "y");
  });
});

describe("swipeStep", () => {
  it("left = next, right = previous, past the threshold", () => {
    assert.equal(swipeStep(-SWIPE_MIN, 400), 1);
    assert.equal(swipeStep(SWIPE_MIN + 30, 400), -1);
  });
  it("a short slow drag springs back", () => {
    assert.equal(swipeStep(-30, 400), 0);
    assert.equal(swipeStep(15, 20), 0);
  });
  it("a quick flick counts from 20 px", () => {
    assert.equal(swipeStep(-25, 40), 1);
    assert.equal(swipeStep(25, 40), -1);
    assert.equal(swipeStep(25, 0), -1);
  });
});

describe("followOffset", () => {
  it("follows the finger a little, capped", () => {
    assert.equal(followOffset(0), 0);
    assert.equal(followOffset(40), 14);
    assert.equal(followOffset(-40), -14);
    assert.equal(followOffset(1000), FOLLOW_MAX);
    assert.equal(followOffset(-1000), -FOLLOW_MAX);
  });
});

describe("wrapIndex", () => {
  it("wraps both ways, like the arrows", () => {
    assert.equal(wrapIndex(0, -1, 3), 2);
    assert.equal(wrapIndex(2, 1, 3), 0);
    assert.equal(wrapIndex(1, 1, 3), 2);
    assert.equal(wrapIndex(0, 1, 0), 0);
  });
});
