/*
 * The notification centre's data: one synced item map, `notifications:inbox`, shared by every widget.
 * Pure (tested in notify.test.ts).
 *
 *   { v: 1, items: { [id]: { widget, title, text, time, link?, read?, at } } }
 *
 * - `id` is chosen by the widget and stable for the event ("sports:<gameId>", "birthday:<person>:<year>"),
 *   so adding it again (on another device, after a reload) never makes a second one.
 * - A new notice's `at` is its event `time`, not the moment a device saw it: two devices adding the same
 *   id write the same item, and a later mark-read or clear (at = now) always beats a late add. Texts must
 *   not depend on the moment (no "in 9 min").
 * - Merged per item (itemMap.ts `mergeItems`, sync.ts MERGES), so read state matches across devices.
 * - Kept 30 days from `time`: older ones (and the markers cleared ones leave) are dropped on local writes
 *   and never shown.
 */
import { readItems, type Items, type Stamped } from "./itemMap.ts";

export const NOTIFY_PREFIX = "notifications:";
export const INBOX_KEY = "notifications:inbox";
export const KEEP_MS = 30 * 86_400_000;

/** What to open: a widget, and something inside it (a team's key, a person's id). */
export interface NoticeLink {
  widget: string;
  target?: string;
}
export interface NewNotice {
  id: string;
  /** The widget's registry id (its icon and name in the list). */
  widget: string;
  title: string;
  /** One line. */
  text: string;
  /** When it happened (ms). */
  time: number;
  link?: NoticeLink;
}
export interface Notice extends Stamped {
  widget: string;
  title: string;
  text: string;
  time: number;
  link?: NoticeLink;
  read?: boolean;
  /** Cleared: a marker (widget and time kept) so the same id isn't added again. */
  deleted?: true;
}
export type ShownNotice = Notice & { id: string };

export const readInbox = (raw: unknown) => readItems<Notice>(raw);

const fresh = (n: Notice, now: number) => typeof n.time === "number" && now - n.time <= KEEP_MS;

/** Drop everything more than 30 days old (local writes only). */
function prune(m: Items<Notice>, now: number): Items<Notice> {
  return { v: 1, items: Object.fromEntries(Object.entries(m.items).filter(([, n]) => fresh(n, now))) };
}

/** Already there (shown, read or cleared): adding it again changes nothing. */
export const hasNotice = (raw: unknown, id: string) => !!readInbox(raw).items[id];

/** Add a notice unless its id is already there. Returns the same object when nothing changes. */
export function addNotice(raw: unknown, n: NewNotice, now: number): Items<Notice> {
  const m = readInbox(raw);
  if (m.items[n.id] || now - n.time > KEEP_MS) return m;
  const { id, link, ...rest } = n;
  return prune({ v: 1, items: { ...m.items, [id]: { ...rest, ...(link ? { link } : {}), at: n.time } } }, now);
}

const later = (n: Notice, now: number) => Math.max(now, n.at + 1);

export function markRead(raw: unknown, ids: readonly string[], read: boolean, now: number): Items<Notice> {
  const m = readInbox(raw);
  const items = { ...m.items };
  for (const id of ids) {
    const n = items[id];
    if (!n || n.deleted || !!n.read === read) continue;
    items[id] = { ...n, read, at: later(n, now) };
  }
  return prune({ v: 1, items }, now);
}

/** Clear notices: each leaves a marker until it's 30 days old, so it isn't added again. */
export function clearNotices(raw: unknown, ids: readonly string[], now: number): Items<Notice> {
  const m = readInbox(raw);
  const items = { ...m.items };
  for (const id of ids) {
    const n = items[id];
    if (!n || n.deleted) continue;
    items[id] = { widget: n.widget, title: "", text: "", time: n.time, deleted: true, at: later(n, now) };
  }
  return prune({ v: 1, items }, now);
}

/** Undo a clear: the old copies come back, newer than the markers. */
export function restoreNotices(raw: unknown, old: readonly ShownNotice[], now: number): Items<Notice> {
  const m = readInbox(raw);
  const items = { ...m.items };
  for (const { id, ...n } of old) items[id] = { ...n, at: later(items[id] ?? n, now) };
  return prune({ v: 1, items }, now);
}

/** The notices to show, newest first (cleared and month-old ones left out). */
export function listNotices(raw: unknown, now: number): ShownNotice[] {
  return Object.entries(readInbox(raw).items)
    .filter(([, n]) => !n.deleted && fresh(n, now))
    .map(([id, n]) => ({ ...n, id }))
    .sort((a, b) => b.time - a.time || (a.id < b.id ? -1 : 1));
}

export const unreadCount = (list: readonly ShownNotice[]) => list.filter((n) => !n.read).length;

/** "Clear read": every notice already read. */
export const readIds = (list: readonly ShownNotice[]) => list.filter((n) => n.read).map((n) => n.id);

/** When, for the list: "just now", "5 min ago", "3 h ago", "yesterday", "Dec 15"; a time still ahead (a game start) "in 5 min", else its clock time. */
export function noticeTime(time: number, now: number): string {
  const ahead = Math.round((time - now) / 60_000);
  if (ahead >= 1) return ahead < 60 ? `in ${ahead} min` : new Date(time).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" });
  const min = Math.max(0, Math.round((now - time) / 60_000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} d ago`;
  return new Date(time).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

/** Today's (by the device's clock) and older, each newest first. */
export function groupByDay(list: readonly ShownNotice[], now: number): { today: ShownNotice[]; earlier: ShownNotice[] } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return { today: list.filter((n) => n.time >= start.getTime()), earlier: list.filter((n) => n.time < start.getTime()) };
}

/** The badge: the number, 99+ past that; none at 0. */
export const badgeText = (n: number) => (n <= 0 ? "" : n > 99 ? "99+" : String(n));
