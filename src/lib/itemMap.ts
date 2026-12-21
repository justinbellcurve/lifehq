/*
 * Synced maps merged item by item: `{ v: 1, items: { [id]: { ..., at } } }`. Each item carries `at`
 * (ms, when it last changed); a merge keeps the newer copy of each item, so items added or edited on two
 * devices all survive. A delete leaves a small marker (`deleted: true`) kept for a year, so a device
 * that was offline for months can't bring the item back. Pure (tested through fitness.test.ts and
 * notify.test.ts); used by Fitness, the notification centre and Birthdays (sync.ts MERGES).
 */

export interface Stamped {
  /** When this item last changed (ms). */
  at: number;
}
export interface Items<T extends Stamped> {
  v: 1;
  items: Record<string, T>;
}

export function readItems<T extends Stamped>(raw: unknown): Items<T> {
  const items = raw && typeof raw === "object" && (raw as Items<T>).items && typeof (raw as Items<T>).items === "object" ? (raw as Items<T>).items : {};
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(items)) if (v && typeof v === "object" && typeof (v as T).at === "number") out[k] = v as T;
  return { v: 1, items: out };
}

/** JSON with sorted keys, so a tie is broken the same way on every device. */
const canon = (v: unknown): string =>
  v && typeof v === "object"
    ? `{${Object.keys(v as object)
        .sort()
        .map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`)
        .join(",")}}`
    : JSON.stringify(v ?? null);

/** Merge two copies item by item: newer `at` wins; a tie picks the same one whichever side is local. */
export function mergeItems(a: unknown, b: unknown): unknown {
  const x = readItems<Stamped>(a).items;
  const y = readItems<Stamped>(b).items;
  const items: Record<string, Stamped> = { ...x };
  for (const [k, v] of Object.entries(y)) {
    const mine = items[k];
    if (!mine || v.at > mine.at || (v.at === mine.at && canon(v) > canon(mine))) items[k] = v;
  }
  return { v: 1, items };
}

export const TOMBSTONE_MS = 365 * 86_400_000;

/** Drop delete markers older than a year (on local writes only, never in a merge). */
export function pruneDeleted<T extends Stamped & { deleted?: true }>(m: Items<T>, now: number): Items<T> {
  const items = Object.fromEntries(Object.entries(m.items).filter(([, v]) => !(v.deleted && now - v.at > TOMBSTONE_MS)));
  return { v: 1, items };
}

