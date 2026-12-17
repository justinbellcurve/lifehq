"use client";

import { createContext, useContext, type SyntheticEvent } from "react";
import { PencilIcon } from "@/components/icons";
import { openMenuAt } from "@/components/menu/menuNav";

/** Which dashboard tile a widget is in (set by the Dashboard around each widget). */
export const WidgetTileContext = createContext<{ id: string; title: string; editing: boolean } | null>(null);

const stop = (e: SyntheticEvent) => e.stopPropagation();

/**
 * The pencil at the top right of a widget's header: opens the menu straight at that widget's
 * settings (Back: the Widget settings list; X closes it all and focus comes back here). `section` is
 * where in them to open (Transit: the current tab, or "add"). Always visible (phones have no hover),
 * subtle, with a 44px tap area that doesn't grow the header (negative margin). Presses never reach
 * the card (its focus view, or holding to edit); hidden in edit mode, where the remove button shows.
 */
export function WidgetSettingsButton({ section, className = "" }: { section?: string; className?: string }) {
  const tile = useContext(WidgetTileContext);
  if (!tile || tile.editing) return null;
  return (
    <button
      type="button"
      data-widget-settings
      className={`-m-2.5 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-ink/70 transition-colors hover:bg-ink/10 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent ${className}`}
      aria-label={`${tile.title} settings`}
      aria-haspopup="dialog"
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      onKeyDown={stop}
      onClick={(e) => {
        e.stopPropagation();
        openMenuAt("widgets", e.currentTarget, { id: tile.id, section });
      }}
    >
      <PencilIcon width={17} height={17} />
    </button>
  );
}
