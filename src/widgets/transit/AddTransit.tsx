"use client";

import type { RefObject } from "react";
import { CheckIcon, PlusIcon } from "@/components/icons";
import { SlidePanel } from "@/components/SlidePanel";
import { TRANSIT_SERVICES, useTransitTabs } from "@/lib/transit";

/**
 * Every transit service the widget can show, each with its icon, name and one line. Add puts it at the
 * end of the tabs (several can be added in one go); one already shown says Added.
 */
export function AddTransitList({ t }: { t: ReturnType<typeof useTransitTabs> }) {
  const shown = new Set(t.tabs.map((x) => x.id));
  return (
    <ul className="grid gap-2" aria-label="Services to add">
      {TRANSIT_SERVICES.map((s) => {
        const added = shown.has(s.id);
        return (
          <li key={s.id} className="flex items-center gap-3 rounded-xl bg-sunk p-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-ink" aria-hidden="true">
              <s.Icon width={22} height={22} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{s.label}</p>
              <p className="text-sm text-muted">{s.description}</p>
            </div>
            {added ? (
              <span className="inline-flex shrink-0 items-center gap-1 px-2 text-sm font-medium text-muted">
                <CheckIcon width={18} height={18} /> Added
              </span>
            ) : (
              <button type="button" className="btn inline-flex shrink-0 items-center gap-1 font-medium" aria-label={`Add ${s.label}`} onClick={() => t.add(s.id)}>
                <PlusIcon width={18} height={18} /> Add
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The card's Add transit panel (the empty state's button). */
export function AddTransitPanel({ open, onClose, returnFocusRef }: { open: boolean; onClose: () => void; returnFocusRef: RefObject<HTMLElement | null> }) {
  const t = useTransitTabs();
  return (
    <SlidePanel open={open} onClose={onClose} title="Add transit" closeLabel="Close add transit" returnFocusRef={returnFocusRef}>
      <div className="grid gap-4 px-2 pb-4">
        <p className="text-sm text-muted">Each one you add becomes a tab on the card, in the order you add them.</p>
        <AddTransitList t={t} />
        <button type="button" className="btn btn-primary justify-self-start font-medium" onClick={onClose}>
          Done
        </button>
      </div>
    </SlidePanel>
  );
}
