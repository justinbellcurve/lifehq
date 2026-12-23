"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useTileCollapsed } from "@/components/dashboard/WidgetSettingsButton";
import { fillStart, fillStep, type FillState } from "./fill";

const WIDE = "(min-width: 1024px)";
/** The dashboard's grid (lg and up). Below it every widget is one column and shows its minimum. */
function useGrid() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/**
 * A list that fills its row's spare height: renders `min` items, and on the desktop grid adds whole items
 * while they fit in the list area (up to `max` and `total`). Put `style` and `ref={attach}` (a callback) on the list area:
 * a flex child of the widget's growing column, `flex: 1 1 0` with a min-height of its first `min` items,
 * so the widget's natural height (what sizes the row) is always the minimum and extras never grow the row.
 * Items are the area's descendants matching `itemSelector`, in order. Re-measures (debounced) on resize,
 * width changes, font loads and `dataKey` changes. No animation, so nothing moves with Reduce Motion.
 */
export function useFillCount<T extends HTMLElement = HTMLDivElement>({
  min,
  max,
  total,
  itemSelector = "[data-fill-item]",
  dataKey = "",
}: {
  min: number;
  max: number;
  total: number;
  itemSelector?: string;
  dataKey?: string;
}) {
  const grid = useGrid();
  const collapsed = useTileCollapsed();
  const on = grid && !collapsed;
  // The list area (a callback ref: the effects below follow the element itself).
  const [el, setEl] = useState<T | null>(null);
  const elRef = useRef<T | null>(null);
  useLayoutEffect(() => {
    elRef.current = el;
  }, [el]);
  const limits = { min, max, total };
  const [state, setState] = useState<FillState>(() => fillStart(limits));
  const [minPx, setMinPx] = useState<number | null>(null);
  const timer = useRef<number | null>(null);
  const live = useRef({ on, min, max, total, itemSelector });
  useLayoutEffect(() => {
    live.current = { on, min, max, total, itemSelector };
  });

  /** Measure now: the min items' height (the area's floor) and whether the last item shown fits. */
  const measure = useCallback(() => {
    const el = elRef.current;
    const { on, min, max, total, itemSelector } = live.current;
    if (!el || !on) return;
    const items = el.querySelectorAll<HTMLElement>(itemSelector);
    const box = el.getBoundingClientRect();
    if (!items.length) return setMinPx((p) => (p === null ? p : null));
    const floorItem = items[Math.min(min, items.length) - 1];
    const floor = Math.ceil(floorItem.getBoundingClientRect().bottom - box.top);
    setMinPx((p) => (p !== null && Math.abs(p - floor) < 1 ? p : floor));
    const last = items[items.length - 1].getBoundingClientRect();
    const fits = last.bottom <= box.top + el.clientHeight + 0.5;
    setState((s) => fillStep(s, fits, { min, max, total }));
  }, []);
  const schedule = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      requestAnimationFrame(measure);
    }, 100);
  }, [measure]);

  // A new height or width: forget what didn't fit and check again from the current count (it shrinks or
  // grows one item at a time, so nothing flashes back to the minimum first).
  const restart = useCallback(() => {
    setState((s) => (s.ceiling === null ? s : { count: s.count, ceiling: null }));
    schedule();
  }, [schedule]);

  // Phones, a collapsed tile, or new data: back to the minimum.
  const [seen, setSeen] = useState({ on, dataKey, min, total });
  if (seen.on !== on || seen.dataKey !== dataKey || seen.min !== min || seen.total !== total) {
    setSeen({ on, dataKey, min, total });
    setState(fillStart(limits));
    if (!on) setMinPx(null);
  }

  // After each count change, check again (each step adds or removes one item, then stops).
  useEffect(() => {
    if (on && el) requestAnimationFrame(measure);
  }, [on, el, state.count, measure, dataKey]);

  useEffect(() => {
    if (!el || !on) return;
    let size = { w: 0, h: 0 };
    const ro = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      if (Math.abs(w - size.w) < 0.5 && Math.abs(h - size.h) < 0.5) return;
      size = { w, h };
      restart();
    });
    ro.observe(el);
    const fonts = document.fonts;
    fonts?.ready.then(schedule);
    fonts?.addEventListener?.("loadingdone", schedule);
    return () => {
      ro.disconnect();
      fonts?.removeEventListener?.("loadingdone", schedule);
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [on, el, restart, schedule]);

  const style: CSSProperties | undefined =
    on && minPx !== null ? { flex: "1 1 0px", minHeight: minPx, overflow: "clip", overflowClipMargin: 4 } : undefined;
  return { attach: setEl, count: on ? state.count : Math.min(min, total), style };
}
