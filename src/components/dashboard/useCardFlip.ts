"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { FLIP_MS, flipPlan, type Box } from "@/lib/flip";

interface Pending {
  boxes: Map<string, Box>;
  /** The layout when measured: the animation plays on the first render whose layout differs. */
  layout: string;
  timer: number;
}

/**
 * Animates dashboard cards to their new size and place (FLIP). Call `capture()` in the handler,
 * right before the change that moves cards (a width step, its Undo, a move or removal in edit mode):
 * it measures every card; after the next render with a different `layout` each card whose box changed
 * slides and scales from the old box to the new one (`flipPlan`). `animating` is true from the capture
 * until every card has settled (the width arrows are off meanwhile, so clicks can't stack).
 *
 * Off when `enabled` is false (below lg, Reduce Motion); never on load or a synced change, since only
 * a capture starts one. A capture mid-animation starts from where the cards are on screen.
 */
export function useCardFlip(layout: string, enabled: boolean) {
  const pending = useRef<Pending | null>(null);
  const running = useRef<Animation[]>([]);
  const [animating, setAnimating] = useState(false);

  function capture() {
    if (!enabled) return;
    const boxes = new Map<string, Box>();
    for (const el of cards()) boxes.set(el.dataset.widget!, box(el));
    for (const a of running.current) a.cancel();
    for (const el of cards()) el.style.overflow = "";
    running.current = [];
    if (pending.current) clearTimeout(pending.current.timer);
    // If nothing changes (e.g. an Undo to the same layout), don't leave the arrows off.
    const timer = window.setTimeout(() => {
      pending.current = null;
      setAnimating(false);
    }, FLIP_MS);
    pending.current = { boxes, layout, timer };
    setAnimating(true);
  }

  useLayoutEffect(() => {
    const p = pending.current;
    if (!p || p.layout === layout) return;
    pending.current = null;
    const anims: Animation[] = [];
    for (const el of cards()) {
      const from = p.boxes.get(el.dataset.widget!);
      const plan = from && flipPlan(from, box(el));
      if (!plan) continue;
      const opts: KeyframeAnimationOptions = { duration: FLIP_MS, easing: "linear" };
      // The frame scales from its top left; the content's inverse scale keeps it at its final size.
      el.style.transformOrigin = "0 0";
      anims.push(el.animate(plan.frame as Keyframe[], opts));
      const body = el.querySelector<HTMLElement>(":scope > .tile-clip > .tile-body");
      if (plan.content && body) {
        body.style.transformOrigin = "0 0";
        // The content is already its final size: keep it inside the frame while that catches up (not in
        // edit mode, where the remove button sits over the corner).
        if (!el.classList.contains("edit-tile")) el.style.overflow = "clip";
        anims.push(body.animate(plan.content as Keyframe[], opts));
      }
    }
    // Nothing moved: the capture's timer turns `animating` off.
    if (!anims.length) return;
    clearTimeout(p.timer);
    running.current = anims;
    Promise.all(anims.map((a) => a.finished)).then(
      () => {
        if (running.current !== anims) return;
        running.current = [];
        for (const el of cards()) {
          el.style.transformOrigin = "";
          el.style.overflow = "";
          el.querySelector<HTMLElement>(":scope > .tile-clip > .tile-body")?.style.removeProperty("transform-origin");
        }
        setAnimating(false);
      },
      () => {}, // cancelled by a newer capture, which owns `animating` now
    );
  }, [layout]);

  return { capture, animating };
}

function cards() {
  return document.querySelectorAll<HTMLElement>("section[data-widget]");
}

/** The card's box on the page (scroll-proof: focus may scroll between the two measurements). */
function box(el: HTMLElement): Box {
  const r = el.getBoundingClientRect();
  return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
}
