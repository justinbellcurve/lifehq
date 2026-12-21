"use client";

import { useRef, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { followOffset, swipeLock, swipeStep } from "./swipe";

const SNAP = "transform 150ms ease-out";
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Swipe between a slideshow's slides on a touch screen: left = next, right = previous (`onStep(1 | -1)`;
 * the widget wraps the same way as its arrows and dots). Spread `bind` on the swipe area; elements
 * inside it marked `data-swipe-follow` follow the finger a little, then snap back (still with Reduce
 * Motion: the slide just switches).
 *
 * Touch only (mouse and pen are untouched), and only a clearly sideways gesture (`swipeLock`): the
 * area is `touch-action: pan-y`, so the page still scrolls, and a gesture that starts vertical is
 * ignored to the end. The click that follows a swipe is swallowed (the card doesn't open); a tap
 * never moves far enough to count, so buttons and the card's own tap work as before. Edit mode's
 * hold cancels itself once the finger moves, and edit mode makes the card inert, so they never meet.
 */
export function useSwipe(count: number, onStep: (step: 1 | -1) => void) {
  const g = useRef<{ id: number; x: number; y: number; t: number; lock: "x" | "y" | null; area: HTMLElement } | null>(null);
  const swallow = useRef(false);

  const follow = (area: HTMLElement, x: number, animate: boolean) => {
    for (const el of area.querySelectorAll<HTMLElement>("[data-swipe-follow]")) {
      el.style.transition = animate ? SNAP : "none";
      el.style.transform = x ? `translateX(${x}px)` : "";
    }
  };
  const end = (dx: number | null) => {
    const s = g.current;
    g.current = null;
    if (!s || s.lock !== "x") return;
    const step = dx === null ? 0 : swipeStep(dx, performance.now() - s.t);
    follow(s.area, 0, !reduced());
    if (!step) return;
    swallow.current = true;
    setTimeout(() => (swallow.current = false), 0);
    onStep(step);
  };

  const bind = {
    style: { touchAction: "pan-y" } as CSSProperties,
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (count < 2 || e.pointerType !== "touch" || !e.isPrimary) return;
      g.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), lock: null, area: e.currentTarget };
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const s = g.current;
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (!s.lock) s.lock = swipeLock(dx, dy);
      if (s.lock === "y") return void (g.current = null);
      if (s.lock === "x" && !reduced()) follow(s.area, followOffset(dx), false);
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      if (g.current && e.pointerId === g.current.id) end(e.clientX - g.current.x);
    },
    onPointerCancel(e: PointerEvent<HTMLElement>) {
      if (g.current && e.pointerId === g.current.id) end(null);
    },
    onClickCapture(e: MouseEvent) {
      if (!swallow.current) return;
      swallow.current = false;
      e.stopPropagation();
      e.preventDefault();
    },
  };
  return bind;
}
