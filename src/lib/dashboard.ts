/*
 * Dashboard layout: which widgets show, in what order, and how they pack into rows. Pure (no React,
 * no registry import), so it's easy to test and to port. The saved layout is one synced key.
 */

/** The synced `dashboard` key: the order of the widgets, the ones taken off, and the ones kept off phones. */
export interface SavedLayout {
  order: string[];
  hidden: string[];
  /** On the dashboard, but not in the phone view. Layouts saved before this existed have none. */
  phoneHidden: string[];
  /**
   * Desktop widths the user chose, in columns (3, 6, 9 or 12; see widths.ts). A widget without one
   * uses its registry default; layouts saved before this existed have none.
   */
  widths?: Record<string, number>;
}

export const LAYOUT_KEY = "dashboard";

/**
 * The layout to show, from what's saved and the widgets that exist (registry order). Saved ids that
 * no longer exist are dropped; widgets the saved layout has never seen (new ones) go at the end.
 * Nothing saved = every widget, in registry order.
 */
export function resolveLayout(saved: SavedLayout | null | undefined, ids: readonly string[]) {
  const known = new Set(ids);
  const keep = (list: unknown) => {
    const seen = new Set<string>();
    return (Array.isArray(list) ? list : []).filter((id): id is string => typeof id === "string" && known.has(id) && !seen.has(id) && !!seen.add(id));
  };
  const order = keep(saved?.order);
  const hidden = keep(saved?.hidden);
  const phoneHidden = keep(saved?.phoneHidden);
  // New widgets (and any the order lost) go at the end; a hidden one stays hidden.
  for (const id of ids) if (!order.includes(id)) order.push(id);
  const off = new Set(hidden);
  const widths: Record<string, number> = {};
  const raw = saved?.widths;
  if (raw && typeof raw === "object") for (const id of order) if ([3, 6, 9, 12].includes(raw[id])) widths[id] = raw[id];
  return { order, hidden, phoneHidden, widths, shown: order.filter((id) => !off.has(id)) };
}

/**
 * Moves `active` to where `over` is, among the widgets this screen shows (`visible`), keeping every
 * other widget (e.g. desktop-only ones on a phone) in its place in the full order.
 */
export function moveAmong(order: readonly string[], visible: readonly string[], active: string, over: string): string[] {
  const from = visible.indexOf(active);
  const to = visible.indexOf(over);
  if (from < 0 || to < 0 || from === to) return [...order];
  const moved = [...visible];
  moved.splice(to, 0, ...moved.splice(from, 1));
  // The visible widgets fill the slots visible widgets had, in their new order.
  const show = new Set(visible);
  let i = 0;
  return order.map((id) => (show.has(id) ? moved[i++] : id));
}

/**
 * Takes a widget off (its data stays: this only hides it). Its "hide on mobile" goes too, so adding it
 * back starts fresh; Undo restores the whole layout from before.
 */
export function hideWidget(layout: SavedLayout, id: string): SavedLayout {
  return {
    order: [...layout.order],
    hidden: layout.hidden.includes(id) ? [...layout.hidden] : [...layout.hidden, id],
    phoneHidden: layout.phoneHidden.filter((p) => p !== id),
    widths: layout.widths,
  };
}

/** Puts a widget back, at the end, shown on phones too. */
export function showWidget(layout: SavedLayout, id: string): SavedLayout {
  return {
    order: [...layout.order.filter((o) => o !== id), id],
    hidden: layout.hidden.filter((h) => h !== id),
    phoneHidden: layout.phoneHidden.filter((p) => p !== id),
    widths: layout.widths,
  };
}

/** Keeps a widget off (or puts it back on) the phone view; desktop always shows it. */
export function setPhoneHidden(layout: SavedLayout, id: string, off: boolean): SavedLayout {
  const rest = layout.phoneHidden.filter((p) => p !== id);
  return { order: [...layout.order], hidden: [...layout.hidden], phoneHidden: off ? [...rest, id] : rest, widths: layout.widths };
}
