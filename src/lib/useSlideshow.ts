"use client";

import { useEffect, useRef, useState, type FocusEvent, type PointerEvent } from "react";

/** Default time on each slide (the trip overview's header). */
export const SLIDE_MS = 5000;
/** Time on each slide of a dashboard card (trip, My teams), and how long they crossfade. */
export const CARD_SLIDE_MS = 6000;
export const CARD_FADE = "transition-opacity duration-1000 ease-in-out motion-reduce:transition-none";

/**
 * The shown index of a cycling set (trips or cities), advancing every `ms` (default SLIDE_MS) unless paused.
 * `key` identifies the set: when it changes, the index goes back to `initial`. `go` jumps to an
 * item and restarts the timer.
 */
export function useSlideshow(key: string, count: number, initial: number, paused: boolean, ms = SLIDE_MS) {
  const [state, setState] = useState({ key, index: initial, tick: 0 });
  const mine = state.key === key && state.index < count;
  const index = mine ? state.index : Math.max(0, Math.min(initial, count - 1));
  const tick = mine ? state.tick : 0;
  useEffect(() => {
    if (paused || count < 2) return;
    const t = setTimeout(() => setState({ key, index: (index + 1) % count, tick: tick + 1 }), ms);
    return () => clearTimeout(t);
  }, [paused, count, index, tick, key, ms]);
  const go = (i: number) => setState({ key, index: i, tick: tick + 1 });
  return [index, go] as const;
}

/**
 * Pauses for a slideshow: `true` while a mouse is moving over the element (and briefly after it
 * stops; a pointer just resting there doesn't count) or while keyboard focus is inside it.
 */
export function useSlideshowPause(idleMs = 1500) {
  const [moving, setMoving] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const handlers = {
    onPointerMove: (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      setMoving(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setMoving(false), idleMs);
    },
    onPointerLeave: () => {
      clearTimeout(timer.current);
      setMoving(false);
    },
    // Only keyboard focus pauses: focus left on a clicked button (or returned to it) doesn't.
    onFocus: (e: FocusEvent) => setKeyboard((e.target as Element).matches(":focus-visible")),
    onBlur: (e: FocusEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setKeyboard(false);
    },
  };
  return { paused: moving || keyboard, handlers };
}
