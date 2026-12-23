// Lists that fill a taller row's spare height (Birthdays, News, Transit): the pure rules, tested in
// fill.test.ts; the hook is useFillCount.ts. A widget's natural height is always its minimum count (the
// list area is `flex: 1 1 0` with a min-height of its first `min` items), so extra items can never make
// the row taller and two fill widgets in one row can't feed each other. Extras are added one whole item
// at a time, each tried and kept only if it fits completely.

export interface FillState {
  count: number;
  /** The smallest count that didn't fit at the current height (cleared when the height or data change). */
  ceiling: number | null;
}

export interface FillLimits {
  min: number;
  max: number;
  /** How many items there are to show at all. */
  total: number;
}

/** The count to try first, and after a height or data change: the minimum (or fewer, if that's all). */
export const fillStart = ({ min, total }: FillLimits): FillState => ({ count: Math.min(min, Math.max(0, total)), ceiling: null });

/**
 * One step, after measuring the current count: the last item fits → try one more (below max, the data
 * and the known ceiling); it doesn't → one fewer (never below the minimum), and remember that ceiling.
 * Returns the same object when nothing changes, so the hook can stop.
 */
export function fillStep(s: FillState, lastFits: boolean, { min, max, total }: FillLimits): FillState {
  const floor = Math.min(min, total);
  const cap = Math.min(max, total);
  if (s.count > cap) return { count: cap, ceiling: s.ceiling };
  if (s.count < floor) return { count: floor, ceiling: null };
  if (!lastFits) return s.count > floor ? { count: s.count - 1, ceiling: s.count } : s;
  if (s.count < cap && (s.ceiling === null || s.count + 1 < s.ceiling)) return { count: s.count + 1, ceiling: s.ceiling };
  return s;
}

/**
 * The count a list settles on (what the hook arrives at, step by step): items of these heights with this
 * gap, under the first `min` of them in a list area this tall. For tests and reasoning; the hook
 * measures the real items instead.
 */
export function settleFill(heights: readonly number[], gap: number, available: number, min: number, max: number): number {
  const limits = { min, max, total: heights.length };
  const bottom = (n: number) => heights.slice(0, n).reduce((a, h) => a + h, 0) + Math.max(0, n - 1) * gap;
  const area = Math.max(available, bottom(Math.min(min, heights.length)));
  let s = fillStart(limits);
  for (let i = 0; i < 100; i++) {
    const next = fillStep(s, bottom(s.count) <= area + 0.5, limits);
    if (next === s) return s.count;
    s = next;
  }
  throw new Error("fill did not settle");
}
