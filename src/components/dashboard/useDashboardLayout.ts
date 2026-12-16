"use client";

import { useMemo, useSyncExternalStore } from "react";
import { hideWidget, LAYOUT_KEY, resolveLayout, setPhoneHidden, showWidget, type SavedLayout } from "@/lib/dashboard";
import { useStored, useSyncState } from "@/lib/store";
import { movableWidgets } from "@/widgets/registry";

const IDS = movableWidgets.map((w) => w.id);

/**
 * The dashboard's layout (synced `dashboard` key): order, removed widgets and widgets hidden on
 * phones, resolved against the
 * registry. `waiting` is true while a signed-in device that has never saved a layout is still
 * pulling from the cloud, so it doesn't flash the default layout before the synced one arrives.
 */
export function useDashboardLayout() {
  const [saved, setSaved] = useStored<SavedLayout>(LAYOUT_KEY);
  const { ready, status } = useSyncState();
  const layout = useMemo(() => resolveLayout(saved, IDS), [saved]);
  const waiting = !saved && !ready && status !== "offline" && status !== "error";

  // Every write goes through here with all three lists, so none is ever dropped.
  const save = (l: SavedLayout) => setSaved({ order: [...l.order], hidden: [...l.hidden], phoneHidden: [...l.phoneHidden] });
  return {
    ...layout,
    waiting,
    save,
    /** The layout as saved (for Undo). */
    snapshot: (): SavedLayout => ({ order: layout.order, hidden: layout.hidden, phoneHidden: layout.phoneHidden }),
    /** Order only (a drag or keyboard move ended). */
    saveOrder: (order: string[]) => save({ ...layout, order }),
    remove: (id: string) => save(hideWidget(layout, id)),
    add: (id: string) => save(showWidget(layout, id)),
    setPhoneHidden: (id: string, off: boolean) => save(setPhoneHidden(layout, id, off)),
    reset: () => save({ order: [...IDS], hidden: [], phoneHidden: [] }),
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
