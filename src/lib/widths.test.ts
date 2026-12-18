// Widget widths on the desktop grid. Made-up widget ids. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chosenWidths, narrower, pack, wider, type Cols, type WidthSpec } from "./widths.ts";

const SPECS: Record<string, WidthSpec> = {
  checkin: { min: 6, def: 9 },
  weather: { min: 3, def: 3 },
  trip: { min: 6, def: 6 },
  sports: { min: 3, def: 6 },
  transit: { min: 3, def: 6 },
  news: { min: 3, def: 6 },
};
const spec = (id: string) => SPECS[id] ?? { min: 3, def: 6 };
const IDS = ["checkin", "weather", "trip", "sports", "transit", "news"];
/** Rows as "id:cols" lists. */
const rows = (ids: string[], chosen: Map<string, Cols>) => {
  const out: string[][] = [];
  for (const p of pack(ids, chosen)) (out[p.row] ??= []).push(`${p.id}:${p.cols}`);
  return out;
};
const W = (o: Record<string, number>) => new Map(Object.entries(o)) as Map<string, Cols>;
const after = (r: { placed: { id: string; cols: number; row: number }[] } | null) => {
  if (!r) return null;
  const out: string[][] = [];
  for (const p of r.placed) (out[p.row] ??= []).push(`${p.id}:${p.cols}`);
  return out;
};

describe("widths", () => {
  it("old layouts (no widths) use the defaults: rows of 100%", () => {
    assert.deepEqual(rows(IDS, chosenWidths(IDS, undefined, spec)), [["checkin:9", "weather:3"], ["trip:6", "sports:6"], ["transit:6", "news:6"]]);
  });

  it("saved widths: invalid ones fall back, none under the minimum", () => {
    const c = chosenWidths(IDS, { checkin: 3, weather: 4, trip: 12 }, spec);
    assert.equal(c.get("checkin"), 6, "under its minimum");
    assert.equal(c.get("weather"), 3, "4 isn't a step: default");
    assert.equal(c.get("trip"), 12);
  });

  it("a short row grows from the right to 100%; every row totals 12", () => {
    assert.deepEqual(rows(["a", "b", "c"], W({ a: 3, b: 3, c: 9 })), [["a:6", "b:6"], ["c:12"]], "spare shared from the right, 25% at a time");
    assert.deepEqual(rows(["a", "b", "c"], W({ a: 3, b: 6, c: 6 })), [["a:3", "b:9"], ["c:12"]]);
    assert.deepEqual(rows(["a", "b"], W({ a: 3, b: 3 })), [["a:6", "b:6"]]);
    for (const ids of [IDS, ["a", "b", "c", "d"]]) {
      const byRow = new Map<number, number>();
      for (const p of pack(ids, W({ a: 3, b: 9, c: 6, d: 3, checkin: 6, weather: 3, trip: 9, sports: 3, transit: 3, news: 9 }))) byRow.set(p.row, (byRow.get(p.row) ?? 0) + p.cols);
      assert.ok([...byRow.values()].every((n) => n === 12));
    }
  });

  it("narrower: the freed 25% goes to the right neighbour, else the left", () => {
    const c = chosenWidths(IDS, undefined, spec);
    assert.deepEqual(after(narrower(IDS, c, spec, "checkin")), [["checkin:6", "weather:6"], ["trip:6", "sports:6"], ["transit:6", "news:6"]]);
    assert.deepEqual(after(narrower(IDS, c, spec, "news")), [["checkin:9", "weather:3"], ["trip:6", "sports:6"], ["transit:9", "news:3"]]);
  });

  it("narrower: disabled at the minimum", () => {
    const c = chosenWidths(IDS, undefined, spec);
    assert.equal(narrower(IDS, c, spec, "weather"), null);
    assert.equal(narrower(IDS, c, spec, "trip"), null);
    assert.equal(narrower(IDS, W({ checkin: 6, weather: 6 }), spec, "checkin"), null);
  });

  it("narrower when alone: the next widget moves up if it fits at its width, else disabled", () => {
    const ids = ["a", "b", "c"];
    assert.deepEqual(after(narrower(ids, W({ a: 12, b: 3, c: 9 }), spec, "a")), [["a:9", "b:3"], ["c:12"]]);
    assert.equal(narrower(ids, W({ a: 12, b: 6, c: 6 }), spec, "a"), null, "b is 50%: doesn't fit beside a 75% widget");
    assert.equal(narrower(["a"], W({ a: 12 }), spec, "a"), null, "nothing below");
  });

  it("wider: takes from the right neighbour, else the left, if above its minimum", () => {
    const c = chosenWidths(IDS, undefined, spec);
    assert.deepEqual(after(wider(IDS, c, spec, "trip")), [["checkin:9", "weather:3"], ["trip:9", "sports:3"], ["transit:6", "news:6"]]);
    assert.deepEqual(after(wider(IDS, c, spec, "weather")), [["checkin:6", "weather:6"], ["trip:6", "sports:6"], ["transit:6", "news:6"]]);
    // sports: trip (its left) is at its minimum and nothing is on its right, so sports itself moves down.
    assert.deepEqual(after(wider(IDS, c, spec, "sports")), [["checkin:9", "weather:3"], ["trip:12"], ["sports:12"], ["transit:6", "news:6"]]);
    assert.equal(wider(["a"], W({ a: 12 }), spec, "a"), null, "already 100%");
  });

  it("wider when no neighbour can shrink: the row's last widget moves down; rows below keep chosen widths where they fit", () => {
    const strict = (id: string): WidthSpec => ({ min: 6, def: 6, ...(id === "d" ? { min: 3 } : {}) });
    const ids = ["a", "b", "c", "d", "e"];
    const c = W({ a: 6, b: 6, c: 6, d: 3, e: 3 });
    // a 75%: b (at its minimum) moves down; a's row can't reach 100% with b, so a fills it.
    const r = wider(ids, c, strict, "a");
    assert.deepEqual(after(r), [["a:12"], ["b:6", "c:6"], ["d:6", "e:6"]]);
    assert.equal(r!.widths.b, 6, "b keeps its width");
    assert.equal(r!.widths.d, 3, "d keeps its chosen 25% (shown wider only while its row needs it)");
  });

  it("wider cascade keeps chosen widths wherever they fit", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const fixed = (): WidthSpec => ({ min: 3, def: 3 });
    // [a3 b3 c3 d3] [e12]: b and c are at their minimum, so d moves down; d's row can't fit e (100%).
    const c = W({ a: 3, b: 3, c: 3, d: 3, e: 12 });
    const r = wider(ids, c, fixed, "a");
    assert.deepEqual(after(r), [["a:6", "b:3", "c:3"], ["d:12"], ["e:12"]]);
    assert.equal(r!.widths.d, 3, "d's chosen width is kept for when it fits again");
    // Later, e is removed: d is back at its 25% beside nothing else? No: alone, it fills its row.
    assert.deepEqual(rows(["a", "b", "c", "d"], new Map(Object.entries(r!.widths)) as Map<string, Cols>), [["a:6", "b:3", "c:3"], ["d:12"]]);
  });

  it("each widget at each width it allows packs to full rows", () => {
    for (const id of IDS) {
      for (const w of [3, 6, 9, 12] as Cols[]) {
        if (w < spec(id).min) continue;
        const c = chosenWidths(IDS, { [id]: w }, spec);
        const sums = new Map<number, number>();
        for (const p of pack(IDS, c)) sums.set(p.row, (sums.get(p.row) ?? 0) + p.cols);
        assert.ok([...sums.values()].every((n) => n === 12), `${id} at ${w}`);
        assert.ok(pack(IDS, c).find((p) => p.id === id)!.cols >= w, `${id} keeps at least its width`);
      }
    }
  });
});
