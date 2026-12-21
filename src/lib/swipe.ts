// Swipe between slides on touch screens: the pure rules behind `useSwipe` (tested in swipe.test.ts).

/** Movement (px) before a gesture picks a direction. */
export const SWIPE_LOCK = 10;
/** How far (px) a slow swipe must go to change slide. */
export const SWIPE_MIN = 40;
/** A quicker flick (px/ms) changes slide from FLICK_MIN px. */
export const FLICK_SPEED = 0.5;
export const FLICK_MIN = 20;
/** The slide follows the finger by this share of the distance, up to FOLLOW_MAX px. */
export const FOLLOW = 0.35;
export const FOLLOW_MAX = 48;

/**
 * Which way a gesture is going once it has moved SWIPE_LOCK px: "x" only when it's clearly sideways
 * (farther sideways than down), "y" otherwise (the page scrolls; the slide never changes), null
 * while it's still too short to tell.
 */
export function swipeLock(dx: number, dy: number): "x" | "y" | null {
  if (Math.hypot(dx, dy) < SWIPE_LOCK) return null;
  return Math.abs(dx) > Math.abs(dy) ? "x" : "y";
}

/** On release: 1 = next (swiped left), -1 = previous (swiped right), 0 = stay. */
export function swipeStep(dx: number, ms: number): -1 | 0 | 1 {
  const far = Math.abs(dx) >= SWIPE_MIN;
  const flick = Math.abs(dx) >= FLICK_MIN && Math.abs(dx) / Math.max(ms, 1) >= FLICK_SPEED;
  if (!far && !flick) return 0;
  return dx < 0 ? 1 : -1;
}

/** How far the slide sits from rest while the finger moves. */
export function followOffset(dx: number): number {
  return Math.sign(dx) * Math.min(FOLLOW_MAX, Math.abs(dx) * FOLLOW);
}

/** The slide `step` away from `index`, wrapping like the arrows and dots. */
export function wrapIndex(index: number, step: number, count: number): number {
  return count ? (((index + step) % count) + count) % count : 0;
}
