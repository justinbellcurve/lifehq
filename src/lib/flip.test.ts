// FLIP keyframes for dashboard cards. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FADE_MS, FLIP_MS, easeOut, flipPlan } from "./flip.ts";

const parse = (t: string) => {
  const m = t.match(/translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\((-?[\d.]+), (-?[\d.]+)\)/);
  if (m) return { tx: +m[1], ty: +m[2], sx: +m[3], sy: +m[4] };
  const s = t.match(/scale\((-?[\d.]+), (-?[\d.]+)\)/)!;
  return { tx: 0, ty: 0, sx: +s[1], sy: +s[2] };
};

describe("flipPlan", () => {
  it("does nothing for a card that stayed put (sub-pixel noise ignored)", () => {
    assert.equal(flipPlan({ x: 10, y: 20, w: 300, h: 200 }, { x: 10.2, y: 19.8, w: 300.3, h: 200 }), null);
    assert.equal(flipPlan({ x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: 300, h: 200 }), null);
  });

  it("starts where the card was and ends where it is", () => {
    const plan = flipPlan({ x: 100, y: 50, w: 300, h: 200 }, { x: 400, y: 80, w: 600, h: 250 })!;
    const first = parse(plan.frame[0].transform), last = parse(plan.frame.at(-1)!.transform);
    assert.deepEqual(first, { tx: -300, ty: -30, sx: 0.5, sy: 0.8 });
    assert.deepEqual(last, { tx: 0, ty: 0, sx: 1, sy: 1 });
    assert.equal(plan.frame[0].offset, 0);
    assert.equal(plan.frame.at(-1)!.offset, 1);
  });

  it("eases out: most of the way early, never past the end", () => {
    const plan = flipPlan({ x: 0, y: 0, w: 300, h: 200 }, { x: 0, y: 0, w: 600, h: 200 })!;
    const sx = plan.frame.map((f) => parse(f.transform).sx);
    for (let i = 1; i < sx.length; i++) assert.ok(sx[i] >= sx[i - 1] && sx[i] <= 1);
    const mid = sx[Math.floor(sx.length / 2)];
    assert.ok(mid > 0.5 + 0.5 * 0.8, `halfway in time is past 80% of the way (${mid})`);
    assert.equal(easeOut(0), 0);
    assert.equal(easeOut(1), 1);
  });

  it("content keeps its final size: its scale undoes the frame's at every step", () => {
    const plan = flipPlan({ x: 0, y: 0, w: 230, h: 300 }, { x: 0, y: 0, w: 480, h: 260 })!;
    assert.equal(plan.content!.length, plan.frame.length);
    plan.frame.forEach((f, i) => {
      const a = parse(f.transform), b = parse(plan.content![i].transform);
      assert.ok(Math.abs(a.sx * b.sx - 1) < 1e-3 && Math.abs(a.sy * b.sy - 1) < 1e-3, `step ${i}`);
    });
  });

  it("a new width fades the content in over the last 150 ms; a move alone doesn't touch it", () => {
    const plan = flipPlan({ x: 0, y: 0, w: 230, h: 300 }, { x: 250, y: 0, w: 480, h: 300 })!;
    const at = (ms: number) => plan.content!.find((k) => Math.abs(k.offset * FLIP_MS - ms) < 1e-6)!.opacity;
    assert.equal(at(0), 0);
    assert.equal(at(FLIP_MS - FADE_MS), 0);
    assert.ok(at(FLIP_MS - FADE_MS / 2)! > 0.4 && at(FLIP_MS - FADE_MS / 2)! < 0.6);
    assert.equal(at(FLIP_MS), 1);

    const moved = flipPlan({ x: 0, y: 400, w: 480, h: 300 }, { x: 0, y: 340, w: 480, h: 300 })!;
    assert.equal(moved.content, null);
    assert.deepEqual(parse(moved.frame[0].transform), { tx: 0, ty: 60, sx: 1, sy: 1 });
  });

  it("only the height changed (a taller neighbour): counter-scaled, no fade", () => {
    const plan = flipPlan({ x: 0, y: 0, w: 480, h: 300 }, { x: 0, y: 0, w: 480, h: 360 })!;
    assert.ok(plan.content && plan.content.every((k) => k.opacity === undefined));
  });
});
