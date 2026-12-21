"use client";

import { createContext, useContext, useEffect, type SyntheticEvent } from "react";
import { ChevronDownIcon, NarrowerIcon, PencilIcon, WiderIcon } from "@/components/icons";
import { openMenuAt } from "@/components/menu/menuNav";

export interface TileResize {
  canNarrow: boolean;
  canWiden: boolean;
  /** Cards are still animating from the last step: the arrows wait (aria-disabled, so focus stays). */
  busy: boolean;
  narrow: () => void;
  widen: () => void;
}

/** Collapsing a widget on a phone (below 768 px; see `src/lib/collapse.ts`). */
export interface TileCollapse {
  /** The screen is narrow enough for collapsing (below md). */
  narrow: boolean;
  /** Collapsed now (only ever true while narrow). */
  collapsed: boolean;
  toggle: () => void;
  /** The id of the tile's body, for aria-controls. */
  bodyId: string;
}
/** What a widget tells its tile: the collapsed header's one-line summary, and its own collapse rule. */
export interface TileReport {
  summary: (text: string | null) => void;
  auto: (collapsed: boolean | null) => void;
}

/** Which dashboard tile a widget is in (set by the Dashboard around each widget). */
export const WidgetTileContext = createContext<{
  id: string;
  title: string;
  editing: boolean;
  resize?: TileResize;
  collapse?: TileCollapse;
  report?: TileReport;
} | null>(null);

/**
 * The one line a collapsed widget shows under its name on a phone ("Toronto · 3° Cloudy"). Call it with
 * data the widget already has; null = just the name; undefined = leave it to a part that reports it
 * (My teams: the shown team's slide). The widget stays mounted while collapsed.
 */
export function useTileSummary(text: string | null | undefined) {
  const report = useContext(WidgetTileContext)?.report;
  useEffect(() => {
    if (text !== undefined) report?.summary(text);
  }, [report, text]);
}

/** A widget's own collapse rule, from its data (check-in: closed out with the setting on); null = none. */
export function useTileAutoCollapse(collapsed: boolean | null) {
  const report = useContext(WidgetTileContext)?.report;
  useEffect(() => report?.auto(collapsed), [report, collapsed]);
}

/** True while this widget is collapsed (e.g. a slideshow holds still so its summary does). */
export const useTileCollapsed = () => !!useContext(WidgetTileContext)?.collapse?.collapsed;

/** The chevron that collapses or expands a widget on a phone: 44px, labelled by the widget's name. */
export function CollapseButton({ collapse, title, className = "" }: { collapse: TileCollapse; title: string; className?: string }) {
  return (
    <button
      type="button"
      data-collapse-toggle
      className={`${ROUND} ${className}`}
      aria-label={title}
      aria-expanded={!collapse.collapsed}
      aria-controls={collapse.bodyId}
      title={collapse.collapsed ? `Expand ${title}` : `Collapse ${title}`}
      {...guard}
      onClick={(e) => {
        e.stopPropagation();
        collapse.toggle();
      }}
    >
      <ChevronDownIcon width={20} height={20} className={`motion-safe:transition-transform ${collapse.collapsed ? "" : "rotate-180"}`} />
    </button>
  );
}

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
  // Phones (below md): the chevron to collapse the widget, right of the pencil.
  const chevron = tile.collapse?.narrow ? <CollapseButton collapse={tile.collapse} title={tile.title} /> : null;
  if (!r)
    return chevron ? (
      <div className={`flex shrink-0 items-center gap-5 ${className}`}>
        {pencil}
        {chevron}
      </div>
    ) : (
      pencil
    );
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
      {chevron}
    </div>
  );
}
