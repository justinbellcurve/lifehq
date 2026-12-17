/*
 * How a cloud row meets this device's copy of a key (pure; used by sync.ts, tested in sync.test.ts).
 *
 * Most keys: last write wins on the time each change was made. Keys with a merge function
 * (`checkin:<date>`: each part and each tick keeps its own time) are merged instead, whichever side is
 * newer, so a phone that ticked a priority offline and a Mac that closed out the day both keep their
 * change. The result is written back only when it differs from the cloud, with a time newer than the
 * cloud row (the table's keep-newest trigger rejects older writes), so two devices settle on the same
 * value instead of rewriting each other.
 */

/** JSON with sorted keys: jsonb reorders object keys, so plain strings can't be compared. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

export type Merge = (local: unknown, remote: unknown) => unknown;

export interface Side {
  value: unknown;
  /** When it was changed (ms). */
  at: number;
}

export type Resolution =
  /** Nothing to do: this device's copy stands (and is pushed if it's dirty). */
  | { action: "keep" }
  /** Take the cloud's value as it is (in step with the cloud, not dirty). */
  | { action: "take" }
  /** Store the merged value and push it, at `at` (newer than the cloud row). */
  | { action: "write"; value: unknown; at: number };

/**
 * A cloud row arrived (a pull or Realtime). `local` is null when this device has no value; `dirty`:
 * this device has a change the cloud hasn't seen.
 */
export function resolveRemote(local: Side | null, dirty: boolean, remote: Side, merge: Merge | null, now: number): Resolution {
  if (!local) return { action: "take" };
  if (local.value === null || local.value === undefined || !merge) return remote.at > local.at ? { action: "take" } : { action: "keep" };
  // Already in step with something at least this new: an old echo carries nothing new.
  if (!dirty && local.at >= remote.at) return { action: "keep" };
  if (stable(local.value) === stable(remote.value)) return { action: "take" };
  const merged = merge(local.value, remote.value);
  if (stable(merged) === stable(remote.value)) return { action: "take" };
  return { action: "write", value: merged, at: Math.max(now, remote.at + 1, local.at + 1) };
}
