"use client";

import { useId, type RefObject } from "react";
import { CheckIcon, PlusIcon } from "@/components/icons";
import { SlidePanel } from "@/components/SlidePanel";
import { TRANSIT_SERVICES, useTransitTabs } from "@/lib/transit";
import { servicesByRegion } from "@/lib/transitTabs";

/**
 * Every transit service the widget can show, under its region ("Ontario, Canada"), each with its icon,
 * operator name and one line. Add puts it at the end of the tabs (several can be added in one go); one
 * already shown says Added.
 */
export function AddTransitList({ t, level = "h5" }: { t: ReturnType<typeof useTransitTabs>; level?: "h3" | "h5" }) {
  const H = level;
  const shown = new Set(t.tabs.map((x) => x.id));
  const headingId = useId();
  return (
    <div className="grid gap-4">
      {servicesByRegion(TRANSIT_SERVICES).map((g, gi) => (
        <section key={g.region} className="grid gap-2" aria-labelledby={`${headingId}-${gi}`}>
          <H id={`${headingId}-${gi}`} className="label">
            {g.region}
          </H>
          <ul className="grid gap-2" aria-label={`Services to add in ${g.region}`}>
            {g.services.map((s) => {
              const added = shown.has(s.id);
              return (
                <li key={s.id} className="flex items-center gap-3 rounded-xl bg-sunk p-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-ink" aria-hidden="true">
                    <s.Icon width={22} height={22} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{s.name}</p>
                    <p className="text-sm text-muted">{s.description}</p>
                  </div>
                  {added ? (
                    <span className="inline-flex shrink-0 items-center gap-1 px-2 text-sm font-medium text-muted">
                      <CheckIcon width={18} height={18} /> Added
                    </span>
                  ) : (
                    <button type="button" className="btn inline-flex shrink-0 items-center gap-1 font-medium" aria-label={`Add ${s.name}`} onClick={() => t.add(s.id)}>
                      <PlusIcon width={18} height={18} /> Add
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The card's Add transit panel (the empty state's button). */
export function AddTransitPanel({ open, onClose, returnFocusRef }: { open: boolean; onClose: () => void; returnFocusRef: RefObject<HTMLElement | null> }) {
  const t = useTransitTabs();
  return (
    <SlidePanel open={open} onClose={onClose} title="Add transit" closeLabel="Close add transit" returnFocusRef={returnFocusRef}>
      <div className="grid gap-4 px-2 pb-4">
        <p className="text-sm text-muted">Each one you add becomes a tab on the card, in the order you add them.</p>
        <AddTransitList t={t} level="h3" />
        <button type="button" className="btn btn-primary justify-self-start font-medium" onClick={onClose}>
          Done
        </button>
      </div>
    </SlidePanel>
  );
}
