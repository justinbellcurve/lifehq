/*
 * Widget widths on the desktop grid (lg and up): 25%, 50%, 75% or 100% of the 12 columns (3, 6, 9 or
 * 12). Rows are packed in order and always total 100%. Pure (no imports), tested in widths.test.ts.
 *
 * "Chosen" widths are the user's (saved in the synced `dashboard` key, else the registry default);
 * the widths shown can be wider only where a row can't reach 100% otherwise (a widget that doesn't
 * fit starts the next row, so the row before it grows).
 */

export const COLS = 12;
export const STEP = 3;
export type Cols = 3 | 6 | 9 | 12;

export interface WidthSpec {
  /** The narrowest the widget allows. */
  min: Cols;
  /** Its width until someone changes it. */
  def: Cols;
}

export type Widths = Record<string, number>;

const isCols = (n: unknown): n is Cols => n === 3 || n === 6 || n === 9 || n === 12;

/** Each widget's chosen width: the saved one when valid (never under its minimum), else the default. */
export function chosenWidths(ids: readonly string[], saved: Widths | null | undefined, specs: (id: string) => WidthSpec): Map<string, Cols> {
  const out = new Map<string, Cols>();
  for (const id of ids) {
    const s = specs(id);
    const v = saved?.[id];
    out.set(id, isCols(v) ? (Math.max(v, s.min) as Cols) : s.def);
  }
  return out;
}

export interface Placed {
  id: string;
  cols: Cols;
  row: number;
}

/**
 * Rows in order: a widget that doesn't fit starts the next row, at its chosen width. A row left short
 * (the next widget doesn't fit) grows its widgets from the right, 3 columns at a time, to 100%.
 */
export function pack(ids: readonly string[], chosen: ReadonlyMap<string, Cols>): Placed[] {
  const rows: { id: string; cols: number }[][] = [];
  let used = COLS;
  for (const id of ids) {
    const cols = chosen.get(id) ?? COLS;
    if (used + cols > COLS) {
      rows.push([]);
      used = 0;
    }
    rows.at(-1)!.push({ id, cols });
    used += cols;
  }
  return rows.flatMap((row, r) => {
    let spare = COLS - row.reduce((n, x) => n + x.cols, 0);
    for (let i = row.length - 1; spare > 0; i = i > 0 ? i - 1 : row.length - 1) {
      if (row[i].cols < COLS) {
        row[i].cols += STEP;
        spare -= STEP;
      }
    }
    return row.map((x) => ({ id: x.id, cols: x.cols as Cols, row: r }));
  });
}

export interface Resize {
  /** The new chosen widths to save (every shown widget). */
  widths: Widths;
  placed: Placed[];
}

function apply(ids: readonly string[], chosen: ReadonlyMap<string, Cols>, set: Record<string, number>): Resize {
  const next = new Map(chosen);
  for (const [id, cols] of Object.entries(set)) next.set(id, cols as Cols);
  return { widths: Object.fromEntries(next), placed: pack(ids, next) };
}

/** The row's widgets as shown, and where `id` is among them. */
function rowOf(placed: Placed[], id: string) {
  const me = placed.find((p) => p.id === id);
  if (!me) return null;
  const row = placed.filter((p) => p.row === me.row);
  return { me, row, i: row.findIndex((p) => p.id === id) };
}

/** The row as shown becomes the chosen widths of its widgets (the one the user just changed). */
const freeze = (row: Placed[]) => Object.fromEntries(row.map((p) => [p.id, p.cols]));

/**
 * One step narrower (25%): the freed columns go to the widget on its right in the row, else its left.
 * Alone in its row, the next widget moves up beside it if it fits at its width; else null (the
 * button is disabled), as it is at the widget's minimum.
 */
export function narrower(ids: readonly string[], chosen: ReadonlyMap<string, Cols>, specs: (id: string) => WidthSpec, id: string): Resize | null {
  const placed = pack(ids, chosen);
  const at = rowOf(placed, id);
  if (!at || at.me.cols - STEP < specs(id).min) return null;
  const { me, row, i } = at;
  const other = row[i + 1] ?? row[i - 1];
  if (other) return apply(ids, chosen, { ...freeze(row), [id]: me.cols - STEP, [other.id]: other.cols + STEP });
  const r = apply(ids, chosen, { [id]: me.cols - STEP });
  return r.placed.find((p) => p.id === id)!.cols < me.cols ? r : null;
}

/**
 * One step wider (25%): from the widget on its right in the row, else its left, if that one is above
 * its minimum. If neither can shrink, the row's last widget moves down to the next row (rows below
 * keep their chosen widths wherever they still fit). Null at 100%.
 */
export function wider(ids: readonly string[], chosen: ReadonlyMap<string, Cols>, specs: (id: string) => WidthSpec, id: string): Resize | null {
  const placed = pack(ids, chosen);
  const at = rowOf(placed, id);
  if (!at || at.me.cols >= COLS) return null;
  const { me, row, i } = at;
  const give = [row[i + 1], row[i - 1]].find((p) => p && p.cols - STEP >= specs(p.id).min);
  if (give) return apply(ids, chosen, { ...freeze(row), [id]: me.cols + STEP, [give.id]: give.cols - STEP });
  return apply(ids, chosen, { ...freeze(row), [id]: me.cols + STEP });
}
