"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";

/**
 * A row that swipes sideways when its items don't fit, never with a scrollbar (even with "Show scroll
 * bars: Always") and never vertically. A soft fade marks each edge with more past it. `current` (any
 * value that changes with the selection) scrolls the selected item (aria-selected / aria-pressed)
 * into view, sideways only, so the page itself never jumps.
 */
export function ScrollRow({ current, className = "", children, ...rest }: HTMLAttributes<HTMLDivElement> & { current?: unknown; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  // Keep the selected item in view while items change size (names load in late) until the user
  // scrolls the row themselves.
  const follow = useRef(true);

  const reveal = useCallback(() => {
    const el = ref.current;
    const sel = el?.querySelector<HTMLElement>('[aria-selected="true"], [aria-pressed="true"]');
    if (!el || !sel) return;
    const pad = 24; // clear of the fade
    const left = sel.offsetLeft; // the row is the offset parent (relative)
    const right = left + sel.offsetWidth;
    if (right - left > el.clientWidth - pad * 2 || left < el.scrollLeft + pad) el.scrollLeft = Math.max(0, left - pad);
    else if (right > el.scrollLeft + el.clientWidth - pad) el.scrollLeft = right - el.clientWidth + pad;
  }, []);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const start = el.scrollLeft > 1;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (follow.current) reveal();
      measure();
    });
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    const stop = () => (follow.current = false);
    el.addEventListener("scroll", measure, { passive: true });
    for (const type of ["pointerdown", "wheel", "touchstart"] as const) el.addEventListener(type, stop, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", measure);
      for (const type of ["pointerdown", "wheel", "touchstart"] as const) el.removeEventListener(type, stop);
    };
  }, [measure, reveal, children]);

  useLayoutEffect(() => {
    follow.current = true;
    reveal();
  }, [current, reveal]);

  const fade = 24;
  const mask =
    edges.start || edges.end
      ? `linear-gradient(to right, ${edges.start ? "transparent" : "#000"}, #000 ${edges.start ? fade : 0}px, #000 calc(100% - ${edges.end ? fade : 0}px), ${edges.end ? "transparent" : "#000"})`
      : undefined;

  return (
    <div
      ref={ref}
      {...rest}
      className={`no-scrollbar relative flex overflow-x-auto overflow-y-hidden overscroll-x-contain ${className}`}
      style={{ ...rest.style, maskImage: mask, WebkitMaskImage: mask }}
    >
      {children}
    </div>
  );
}
