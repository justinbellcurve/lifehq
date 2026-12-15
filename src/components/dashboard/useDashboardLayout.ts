"use client";

import { useMemo, useSyncExternalStore } from "react";
import { hideWidget, LAYOUT_KEY, resolveLayout, showWidget, type SavedLayout } from "@/lib/dashboard";
import { useStored, useSyncState } from "@/lib/store";
import { movableWidgets } from "@/widgets/registry";

const IDS = movableWidgets.map((w) => w.id);

/**
 * The dashboard's layout (synced `dashboard` key): order and removed widgets, resolved against the
 * registry. `waiting` is true while a signed-in device that has never saved a layout is still
 * pulling from the cloud, so it doesn't flash the default layout before the synced one arrives.
 */
export function useDashboardLayout() {
  const [saved, setSaved] = useStored<SavedLayout>(LAYOUT_KEY);
  const { ready, status } = useSyncState();
  const layout = useMemo(() => resolveLayout(saved, IDS), [saved]);
  const waiting = !saved && !ready && status !== "offline" && status !== "error";

  const save = (l: SavedLayout) => setSaved({ order: [...l.order], hidden: [...l.hidden] });
  return {
    ...layout,
    waiting,
    save,
    /** Order only (a drag or keyboard move ended). */
    saveOrder: (order: string[]) => save({ order, hidden: layout.hidden }),
    remove: (id: string) => save(hideWidget(layout, id)),
    add: (id: string) => save(showWidget(layout, id)),
    reset: () => save({ order: [...IDS], hidden: [] }),
  };
}

export type DashboardLayout = ReturnType<typeof useDashboardLayout>;

const DESKTOP = "(min-width: 1024px)";
/** Desktop "wall" (lg, 12 columns) vs phone "glance" (one column). False while server rendering. */
export function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(DESKTOP);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  );
}

const REDUCED = "(prefers-reduced-motion: reduce)";
export function useReducedMotion() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(REDUCED);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
}
