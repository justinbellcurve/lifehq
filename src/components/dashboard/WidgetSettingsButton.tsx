"use client";

import { createContext, useContext, type SyntheticEvent } from "react";
import { NarrowerIcon, PencilIcon, WiderIcon } from "@/components/icons";
import { openMenuAt } from "@/components/menu/menuNav";

export interface TileResize {
  canNarrow: boolean;
  canWiden: boolean;
  /** Cards are still animating from the last step: the arrows wait (aria-disabled, so focus stays). */
  busy: boolean;
  narrow: () => void;
  widen: () => void;
}

/** Which dashboard tile a widget is in (set by the Dashboard around each widget). */
export const WidgetTileContext = createContext<{ id: string; title: string; editing: boolean; resize?: TileResize } | null>(null);

const stop = (e: SyntheticEvent) => e.stopPropagation();
const guard = { onPointerDown: stop, onMouseDown: stop, onTouchStart: stop, onKeyDown: stop };
/** After a step, if this arrow is now disabled (a limit), keep keyboard focus on the other one. */
function keepFocus(btn: HTMLButtonElement) {
  const tools = btn.closest("[data-widget-tools]");
  const id = btn.closest("[data-widget]")?.getAttribute("data-widget");
  requestAnimationFrame(() => {
    const scope = (id && document.querySelector(`[data-widget="${id}"] [data-widget-tools]`)) || tools;
    const same = scope?.querySelector<HTMLButtonElement>(btn.hasAttribute("data-widget-narrower") ? "[data-widget-narrower]" : "[data-widget-wider]");
    if (same && !same.disabled) return same.focus({ preventScroll: true });
    scope?.querySelector<HTMLButtonElement>("[data-widget-narrower]:not(:disabled), [data-widget-wider]:not(:disabled), [data-widget-settings]")?.focus({ preventScroll: true });
  });
}

const ROUND = "-m-2.5 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-ink/70 transition-colors hover:bg-ink/10 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent";

/**
 * The pencil at the top right of a widget's header: opens the menu straight at that widget's
 * settings (Back: the Widget settings list; X closes it all and focus comes back here). `section` is
 * where in them to open (Transit: the current tab, or "add"). Always visible (phones have no hover),
 * subtle, with a 44px tap area that doesn't grow the header (negative margin). Presses never reach
 * the card (its focus view, or holding to edit); hidden in edit mode, where the remove button shows.
 *
 * On desktop (lg) it has "Make narrower" / "Make wider" beside it, one 25% step each: shown while the
 * card is hovered or has keyboard focus (always on touch-only screens), disabled at the widget's
 * limits. `className` places the whole group.
 */
export function WidgetSettingsButton({ section, className = "" }: { section?: string; className?: string }) {
  const tile = useContext(WidgetTileContext);
  if (!tile || tile.editing) return null;
  const r = tile.resize;
  const pencil = (
    <button
      type="button"
      data-widget-settings
      className={`${ROUND} ${r ? "" : className}`}
      aria-label={`${tile.title} settings`}
      aria-haspopup="dialog"
      {...guard}
      onClick={(e) => {
        e.stopPropagation();
        openMenuAt("widgets", e.currentTarget, { id: tile.id, section });
      }}
    >
      <PencilIcon width={17} height={17} />
    </button>
  );
  if (!r) return pencil;
  // The arrows' 44px boxes overlap their neighbours' by nothing: 24px apart in layout + a 20px gap.
  const arrow =
    "disabled:cursor-default disabled:text-ink/30 disabled:hover:bg-transparent aria-disabled:cursor-default aria-disabled:text-ink/30 aria-disabled:hover:bg-transparent";
  const wait = r.busy ? { "aria-disabled": true } : {};
  const reveal =
    "hidden lg:grid lg:opacity-0 lg:transition-opacity lg:group-hover/tile:opacity-100 lg:group-focus-within/tile:opacity-100 lg:[@media(hover:none)]:opacity-100";
  return (
    <div className={`flex shrink-0 items-center gap-5 ${className}`} data-widget-tools>
      <button type="button" data-widget-narrower className={`${ROUND} ${arrow} ${reveal}`} aria-label="Make narrower" title="Make narrower" disabled={!r.canNarrow} {...wait} {...guard} onClick={(e) => (e.stopPropagation(), !r.busy && (r.narrow(), keepFocus(e.currentTarget)))}>
        <NarrowerIcon width={18} height={18} />
      </button>
      <button type="button" data-widget-wider className={`${ROUND} ${arrow} ${reveal}`} aria-label="Make wider" title="Make wider" disabled={!r.canWiden} {...wait} {...guard} onClick={(e) => (e.stopPropagation(), !r.busy && (r.widen(), keepFocus(e.currentTarget)))}>
        <WiderIcon width={18} height={18} />
      </button>
      {pencil}
    </div>
  );
}
