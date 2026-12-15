"use client";

import { useEffect, useRef, type PointerEvent } from "react";

const HOLD_MS = 500;
/** Moving further than this (px) is a scroll or a drag, not a hold. */
const SLOP = 10;
/** Where a hold never starts: controls keep their own press. */
const INTERACTIVE = "a, button, input, textarea, select, label, summary, [contenteditable], [role=button], [role=slider], [role=switch], [tabindex]:not([tabindex='-1']):not(section)";

/**
 * Press and hold (~500 ms) on an element, with mouse or touch, to fire `onHold` (enter edit mode).
 * Never from a control; cancelled if the pointer moves (a scroll); text selection and the iOS
 * callout are off while held (`data-holding`, see globals.css); the click after a hold is swallowed
 * so the widget doesn't open on release.
 */
export function useHold(onHold: () => void, enabled: boolean) {
  const hold = useRef<{ timer: number; x: number; y: number; el: HTMLElement } | null>(null);
  const fire = useRef(onHold);
  useEffect(() => {
    fire.current = onHold;
  });

  const cancel = () => {
    const h = hold.current;
    if (!h) return;
    clearTimeout(h.timer);
    h.el.removeAttribute("data-holding");
    hold.current = null;
  };
  useEffect(() => cancel, []);

  if (!enabled) return {};
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest(INTERACTIVE)) return;
      cancel();
      const el = e.currentTarget;
      el.setAttribute("data-holding", "");
      const timer = window.setTimeout(() => {
        cancel();
        window.getSelection()?.removeAllRanges();
        // The release that follows mustn't open the widget.
        const swallow = (ev: Event) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        window.addEventListener("click", swallow, { capture: true, once: true });
        const stop = () => setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
        window.addEventListener("pointerup", stop, { capture: true, once: true });
        window.addEventListener("pointercancel", stop, { capture: true, once: true });
        navigator.vibrate?.(10);
        fire.current();
      }, HOLD_MS);
      hold.current = { timer, x: e.clientX, y: e.clientY, el };
    },
    onPointerMove(e: PointerEvent) {
      const h = hold.current;
      if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > SLOP) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu(e: React.MouseEvent) {
      // A long touch opens the context menu on Android; not while holding.
      if (hold.current) e.preventDefault();
    },
  };
}
