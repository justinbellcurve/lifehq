"use client";

import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { ChevronLeftIcon, CloseIcon } from "@/components/icons";

export interface SubView {
  /** Identifies the sub-view; focus moves to its back button when this changes. */
  key: string;
  title: string;
  content: ReactNode;
}

interface Props {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** aria-label for the close button, e.g. "Close menu". */
  closeLabel: string;
  /** Focused again when the panel closes (the button that opened it). */
  returnFocusRef: RefObject<HTMLElement | null>;
  /**
   * Levels that slide in on top, each with Back: one view, or a stack (deepest last), e.g.
   * Menu > Widget settings > Weather. Only the top level is interactive.
   */
  sub?: SubView | SubView[] | null;
  /** Back on any level: the owner drops the top level. */
  onBack?: () => void;
  size?: "sm" | "md";
  /** A back button before the main title, for a main view one level down (e.g. a trip, back to the list). */
  back?: { label: string; onClick: () => void };
  backButtonRef?: RefObject<HTMLButtonElement | null>;
  /** Changing it starts the main view fresh, scrolled to the top. */
  mainKey?: string;
  children: ReactNode;
}

interface Level {
  sub: SubView;
  /** A new number each time a level opens, so its content mounts fresh (no stale form state). */
  gen: number;
  open: boolean;
}

/*
 * The app's slide-in panel: from the right on desktop, full screen on phones.
 * Built on <dialog> + showModal(): the page behind is inert and Esc closes it natively.
 * Used by the app menu and the trip, weather and sports focus views.
 * Focus: opening a level focuses its Back; going back returns focus to what opened that level.
 */
/**
 * Each level's content area: the only part of a panel that scrolls. Relative, so sr-only and other
 * absolutely positioned content is placed (and clipped) inside it, never stretching the panel.
 */
const SCROLL = "relative min-h-0 flex-1 overflow-y-auto px-2 pb-6";
// Moving focus inside the panel must never scroll it (the headers would slide out of view).
const NO_SCROLL = { preventScroll: true } as const;
/** The slide-in of a level (`.slide-subpanel`), so content can wait for it to finish. */
const SLIDE_MS = 280;

/**
 * Scrolls `el` to the top of its panel level's content area, and only that (unlike scrollIntoView,
 * which scrolls every ancestor). Done again once the level has slid in, so it's in view when it lands.
 */
export function scrollIntoPanel(el: HTMLElement | null) {
  const area = el?.closest<HTMLElement>("[data-panel-scroll]");
  if (!el || !area) return;
  const go = () => {
    if (!el.isConnected) return;
    const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    area.scrollTop += el.getBoundingClientRect().top - area.getBoundingClientRect().top - margin;
  };
  go();
  setTimeout(go, SLIDE_MS + 40);
}

export function SlidePanel({ open, onClose, title, closeLabel, returnFocusRef, sub, onBack, size = "sm", back, backButtonRef, mainKey, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const backRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const subCloseRefs = useRef<(HTMLButtonElement | null)[]>([]);
  /** What opened each level (by depth), to focus again when it closes. */
  const triggers = useRef<(HTMLElement | null)[]>([]);
  /** Set while opening straight into a sub-view, so the sub-view effect leaves focus on its close button. */
  const openedIntoSub = useRef(false);
  const titleId = useId();
  const subTitleId = useId();

  const stack = sub ? (Array.isArray(sub) ? sub : [sub]) : [];
  const depth = stack.length;

  // Keep closed levels rendered while they slide back out; a level that (re)opens gets a new generation.
  const [levels, setLevels] = useState<Level[]>([]);
  {
    let gen = Math.max(0, ...levels.map((l) => l.gen));
    let changed = false;
    const next: Level[] = [];
    for (let i = 0; i < Math.max(depth, levels.length); i++) {
      const s = stack[i];
      const l = levels[i];
      if (s) {
        if (l?.open && l.sub.key === s.key) next.push(l);
        else {
          next.push({ sub: s, gen: ++gen, open: true });
          changed = true;
        }
      } else if (l) {
        next.push(l.open ? { ...l, open: false } : l);
        changed ||= l.open;
      }
    }
    if (changed) setLevels(next);
  }

  const topKey = stack.at(-1)?.key ?? null;
  const topRef = useRef({ depth, topKey });
  useEffect(() => {
    topRef.current = { depth, topKey };
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      triggers.current = [];
      // Focus the close button of the view that's showing (everything under the top level is inert).
      const d = topRef.current.depth;
      openedIntoSub.current = d > 0;
      (d > 0 ? subCloseRefs.current[d - 1] : closeRef.current)?.focus(NO_SCROLL);
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // A level opened: remember what opened it, focus its Back. A level closed: focus what opened it.
  const prevDepth = useRef(depth);
  useEffect(() => {
    const was = prevDepth.current;
    prevDepth.current = depth;
    const dialog = dialogRef.current;
    if (!dialog?.open) return;
    if (openedIntoSub.current) {
      openedIntoSub.current = false;
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    if (depth > was) {
      // Pushed (one or more levels): the opener is in the level below.
      triggers.current[depth - 1] = active;
      backRefs.current[depth - 1]?.focus(NO_SCROLL);
    } else if (depth < was) {
      const t = triggers.current[depth];
      triggers.current.length = depth;
      const usable = t?.isConnected && dialog.contains(t) && !t.closest("[inert]");
      (usable ? t : depth > 0 ? backRefs.current[depth - 1] : closeRef.current)?.focus(NO_SCROLL);
    } else if (depth > 0) {
      // The top level was swapped for another (e.g. a list inside a sub-view). That can only start
      // inside it (all below is inert), and its old content is gone, so keep the original opener.
      triggers.current[depth - 1] ??= active;
      backRefs.current[depth - 1]?.focus(NO_SCROLL);
    }
  }, [depth, topKey]);

  function onBackdropClick(e: MouseEvent<HTMLDialogElement>) {
    if (e.target !== e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) e.currentTarget.close();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`slide-panel ${size === "md" ? "slide-panel-md" : ""}`}
      // Every way of closing (close button, backdrop, Esc) ends up here.
      onClose={() => {
        onClose();
        returnFocusRef.current?.focus();
      }}
      onClick={onBackdropClick}
    >
      {/* Clipped, not hidden: overflow: hidden can still be scrolled by code (scrollIntoView, focus),
          which would slide the headers out of view. Only each level's content area scrolls. */}
      <div className="relative h-full overflow-clip">
        <div className="absolute inset-0 flex flex-col" inert={depth > 0}>
          <header className={`flex items-center gap-1 py-3 pr-2 ${back ? "pl-2" : "pl-4"}`}>
            {back && (
              <button ref={backButtonRef} type="button" className="icon-btn" aria-label={back.label} onClick={back.onClick}>
                <ChevronLeftIcon />
              </button>
            )}
            <h2 id={titleId} className="min-w-0 flex-1 truncate font-display text-xl font-bold">
              {title}
            </h2>
            <button
              ref={closeRef}
              type="button"
              className="icon-btn"
              aria-label={closeLabel}
              onClick={() => dialogRef.current?.close()}
            >
              <CloseIcon />
            </button>
          </header>
          <div key={mainKey} data-panel-scroll className={SCROLL}>
            {children}
          </div>
        </div>

        {levels.map((level, i) => {
          // Live content while open; the last seen while sliding out.
          const view = (level.open && stack[i]) || level.sub;
          const top = level.open && i === depth - 1;
          return (
            <section
              key={i}
              data-sub={i}
              className={`slide-subpanel absolute inset-0 flex flex-col bg-bg ${level.open ? "translate-x-0" : "translate-x-full"}`}
              inert={!top}
              aria-labelledby={`${subTitleId}-${i}`}
            >
              <header className="flex items-center gap-1 px-2 py-3">
                <button
                  ref={(el) => {
                    backRefs.current[i] = el;
                  }}
                  type="button"
                  className="icon-btn"
                  aria-label="Back"
                  onClick={onBack}
                >
                  <ChevronLeftIcon />
                </button>
                <h3 id={`${subTitleId}-${i}`} className="min-w-0 flex-1 truncate font-display text-xl font-bold">
                  {view.title}
                </h3>
                {/* Every level can close the whole drawer; Back goes up one level. */}
                <button
                  ref={(el) => {
                    subCloseRefs.current[i] = el;
                  }}
                  type="button"
                  className="icon-btn"
                  aria-label={closeLabel}
                  onClick={() => dialogRef.current?.close()}
                >
                  <CloseIcon />
                </button>
              </header>
              <div key={level.gen} data-panel-scroll className={SCROLL}>
                {view.content}
              </div>
            </section>
          );
        })}
      </div>
    </dialog>
  );
}
