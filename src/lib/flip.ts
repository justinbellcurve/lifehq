// FLIP keyframes for dashboard cards whose size or place changes (a width step, its Undo, a move in
// edit mode). Pure, no DOM: the hook in `components/dashboard/useCardFlip.ts` measures and plays them.
//
// The card's frame slides and scales from where it was to where it now is. Its content is already
// laid out at the final size (it never re-wraps frame by frame): it gets the inverse scale, so it
// isn't stretched, and when the width changed it fades in over the last FADE_MS as the frame settles.

export const FLIP_MS = 250;
export const FADE_MS = 150;
/** Samples per animation: the eased path is baked into the keyframes (linear between them). */
const STEPS = 20;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type FlipFrame = {
  offset: number;
  transform: string;
  opacity?: number;
};
export interface FlipPlan {
  frame: FlipFrame[];
  /** Null when the size is unchanged (the content just rides along). */
  content: FlipFrame[] | null;
}

/** Cubic ease-out. */
export const easeOut = (t: number) => 1 - (1 - t) ** 3;

const round = (n: number) => Math.round(n * 10000) / 10000;
const near = (a: number, b: number) => Math.abs(a - b) < 0.5;

/** The keyframes taking a card from `from` to `to` (both in page coordinates); null if it didn't move. */
export function flipPlan(from: Box, to: Box): FlipPlan | null {
  if (!to.w || !to.h || !from.w || !from.h) return null;
  const resized = !near(from.w, to.w) || !near(from.h, to.h);
  if (near(from.x, to.x) && near(from.y, to.y) && !resized) return null;
  const fade = !near(from.w, to.w);
  const dx = from.x - to.x, dy = from.y - to.y;
  const sx0 = from.w / to.w, sy0 = from.h / to.h;
  const frame: FlipFrame[] = [];
  const content: FlipFrame[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const p = easeOut(t);
    const sx = sx0 + (1 - sx0) * p, sy = sy0 + (1 - sy0) * p;
    frame.push({ offset: t, transform: `translate(${round(dx * (1 - p))}px, ${round(dy * (1 - p))}px) scale(${round(sx)}, ${round(sy)})` });
    if (resized) {
      const k: FlipFrame = { offset: t, transform: `scale(${round(1 / sx)}, ${round(1 / sy)})` };
      if (fade) k.opacity = round(Math.min(1, Math.max(0, (t * FLIP_MS - (FLIP_MS - FADE_MS)) / FADE_MS)));
      content.push(k);
    }
  }
  return { frame, content: resized ? content : null };
}
