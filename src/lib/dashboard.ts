/*
 * Dashboard layout: which widgets show, in what order, and how they pack into rows. Pure (no React,
 * no registry import), so it's easy to test and to port. The saved layout is one synced key.
 */

/** Width on the desktop "wall" grid (12 columns). */
export type WidgetSize = "full" | "wide" | "half" | "third";

export const COLUMNS = 12;
export const SIZE_SPAN: Record<WidgetSize, number> = { full: 12, wide: 8, half: 6, third: 4 };

/** The synced `dashboard` key: the order of the widgets and the ones taken off. */
export interface SavedLayout {
  order: string[];
  hidden: string[];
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
  // New widgets (and any the order lost) go at the end; a hidden one stays hidden.
  for (const id of ids) if (!order.includes(id)) order.push(id);
  const off = new Set(hidden);
  return { order, hidden, shown: order.filter((id) => !off.has(id)) };
}

/**
 * Packs widgets into 12-column rows in order: a widget that doesn't fit starts a new row. Then the
 * widgets in any short row are widened (the spare columns shared out evenly, left first) so every
 * row is full and no gap is left. Returns each widget's column span.
 */
export function packRows<T extends { id: string; size: WidgetSize }>(items: readonly T[]): { item: T; span: number; row: number }[] {
  const rows: T[][] = [];
  let used = COLUMNS;
  for (const item of items) {
    const span = SIZE_SPAN[item.size];
    if (used + span > COLUMNS) {
      rows.push([]);
      used = 0;
    }
    rows.at(-1)!.push(item);
    used += span;
  }
  return rows.flatMap((row, r) => {
    const spare = COLUMNS - row.reduce((n, i) => n + SIZE_SPAN[i.size], 0);
    const each = Math.floor(spare / row.length);
    const extra = spare % row.length;
    return row.map((item, i) => ({ item, span: SIZE_SPAN[item.size] + each + (i < extra ? 1 : 0), row: r }));
  });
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

/** Takes a widget off (its data stays: this only hides it). */
export function hideWidget(layout: { order: string[]; hidden: string[] }, id: string): SavedLayout {
  return { order: [...layout.order], hidden: layout.hidden.includes(id) ? [...layout.hidden] : [...layout.hidden, id] };
}

/** Puts a widget back, at the end. */
export function showWidget(layout: { order: string[]; hidden: string[] }, id: string): SavedLayout {
  return { order: [...layout.order.filter((o) => o !== id), id], hidden: layout.hidden.filter((h) => h !== id) };
}
