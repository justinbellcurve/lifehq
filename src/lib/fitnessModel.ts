/*
 * The Fitness widget's data and rules: settings, saved exercises, personal records, units and the gym
 * week from check-ins. Pure (tested in fitness.test.ts).
 *
 * Synced keys:
 *   fitness          { v: 1, goal: 3, unit: "lb" | "kg" }                     last write wins
 *   fitness:saved    { v: 1, items: { [exerciseId]: { on, at } } }            merged per item
 *   fitness:types    { v: 1, items: { [exerciseId]: { kind, at } } }          merged per item
 *   fitness:prs      { v: 1, items: { [entryId]: PrEntry } }                  merged per item
 * Every `fitness:` key merges item by item, newest `at` wins (sync.ts MERGES), so a PR logged on the
 * phone and one on the Mac both survive. A delete keeps a marker (`deleted`, no values) for a year, so
 * a device that was offline for months can't bring the entry back.
 * Weights are stored in kg, exactly (lb × 0.45359237, never rounded); only the display rounds.
 */
import type { Day } from "./checkinModel.ts";
import type { RecordKind } from "./exerciseMap.ts";
import { addDays, daysFrom, weekdayOf } from "./zoneTime.ts";

// ---------- settings ----------

export const FITNESS_KEY = "fitness";
export type Unit = "lb" | "kg";
export interface FitnessSettings {
  v: 1;
  goal: number;
  unit: Unit;
}
export const DEFAULT_FITNESS: FitnessSettings = { v: 1, goal: 3, unit: "lb" };

export function readFitnessSettings(raw: unknown): FitnessSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<FitnessSettings>;
  const goal = typeof r.goal === "number" && r.goal >= 1 && r.goal <= 7 ? Math.round(r.goal) : DEFAULT_FITNESS.goal;
  return { v: 1, goal, unit: r.unit === "kg" ? "kg" : "lb" };
}

// ---------- item maps (saved, types, records), merged per item ----------

export const FITNESS_PREFIX = "fitness:";
export const SAVED_KEY = "fitness:saved";
export const TYPES_KEY = "fitness:types";
export const PRS_KEY = "fitness:prs";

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

// ---------- saved exercises and record types ----------

export interface SavedItem extends Stamped {
  on: boolean;
}
export const savedIds = (raw: unknown) => new Set(Object.entries(readItems<SavedItem>(raw).items).filter(([, v]) => v.on).map(([k]) => k));
export function setSaved(raw: unknown, id: string, on: boolean, now: number): Items<SavedItem> {
  const m = readItems<SavedItem>(raw);
  return { v: 1, items: { ...m.items, [id]: { on, at: Math.max(now, (m.items[id]?.at ?? 0) + 1) } } };
}

export interface TypeItem extends Stamped {
  kind: RecordKind;
}
const KINDS: RecordKind[] = ["weight", "reps", "time"];
/** The record type chosen for an exercise, else the one its data suggests. */
export function kindFor(raw: unknown, id: string, fallback: RecordKind): RecordKind {
  const k = readItems<TypeItem>(raw).items[id]?.kind;
  return k && KINDS.includes(k) ? k : fallback;
}
export function setKind(raw: unknown, id: string, kind: RecordKind, now: number): Items<TypeItem> {
  const m = readItems<TypeItem>(raw);
  return { v: 1, items: { ...m.items, [id]: { kind, at: Math.max(now, (m.items[id]?.at ?? 0) + 1) } } };
}

// ---------- personal records ----------

export interface PrValues {
  kind: RecordKind;
  /** Weight in kg, exact (weight records). */
  kg?: number;
  /** Reps (weight and reps records). */
  reps?: number;
  /** Seconds (time records). */
  sec?: number;
}
export interface PrEntry extends Stamped, PrValues {
  /** Exercise id. */
  ex: string;
  /** The day it was done, "YYYY-MM-DD". */
  date: string;
  note?: string;
  /** When it was first logged (ms): orders same-day entries. */
  created: number;
}
/** A deleted entry: only the marker is kept. */
export interface PrDeleted extends Stamped {
  deleted: true;
  ex?: string;
}
export type PrItem = PrEntry | PrDeleted;
export type PrMap = Items<PrItem>;

const isEntry = (v: PrItem): v is PrEntry =>
  !("deleted" in v && v.deleted) && typeof (v as PrEntry).ex === "string" && typeof (v as PrEntry).date === "string" && KINDS.includes((v as PrEntry).kind);

/** Live entries (not deleted), with their ids. */
export function entries(raw: unknown, ex?: string): (PrEntry & { id: string })[] {
  return Object.entries(readItems<PrItem>(raw).items)
    .filter((e): e is [string, PrEntry] => isEntry(e[1]) && (!ex || e[1].ex === ex))
    .map(([id, v]) => ({ ...v, id }));
}
export const exercisesWithPrs = (raw: unknown) => new Set(entries(raw).map((e) => e.ex));

/** Valid values for a kind (weight > 0 with 1+ reps; reps 1+; time 1+ s), else null. */
export function cleanValues(v: PrValues): PrValues | null {
  const pos = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n > 0;
  if (v.kind === "weight") return pos(v.kg) && pos(v.reps) ? { kind: "weight", kg: v.kg, reps: Math.round(v.reps!) } : null;
  if (v.kind === "reps") return pos(v.reps) ? { kind: "reps", reps: Math.round(v.reps!) } : null;
  return pos(v.sec) ? { kind: "time", sec: Math.round(v.sec!) } : null;
}

export function addEntry(raw: unknown, id: string, entry: Omit<PrEntry, "at" | "created">, now: number): PrMap {
  const m = pruneDeleted(readItems<PrItem>(raw), now);
  return { v: 1, items: { ...m.items, [id]: { ...entry, at: now, created: now } } };
}

/** Change an entry's values, date or note (kept as one entry: same id, newer `at`). */
export function editEntry(raw: unknown, id: string, patch: Partial<Omit<PrEntry, "at" | "created" | "ex">>, now: number): PrMap {
  const m = pruneDeleted(readItems<PrItem>(raw), now);
  const cur = m.items[id];
  if (!cur || !isEntry(cur)) return m;
  const next: PrEntry = { ...cur, ...patch, at: Math.max(now, cur.at + 1) };
  if (next.kind !== "weight") delete next.kg;
  if (next.kind === "time") delete next.reps;
  if (next.kind !== "time") delete next.sec;
  if (!next.note) delete next.note;
  return { v: 1, items: { ...m.items, [id]: next } };
}

export function deleteEntry(raw: unknown, id: string, now: number): PrMap {
  const m = pruneDeleted(readItems<PrItem>(raw), now);
  const cur = m.items[id];
  if (!cur) return m;
  return { v: 1, items: { ...m.items, [id]: { deleted: true, ...(isEntry(cur) ? { ex: cur.ex } : {}), at: Math.max(now, cur.at + 1) } } };
}

/** Undo a delete or an edit: the earlier copy comes back, with a newer time so it wins the merge. */
export function restoreEntry(raw: unknown, id: string, before: PrEntry, now: number): PrMap {
  const m = readItems<PrItem>(raw);
  const cur = m.items[id];
  const { id: _i, ...clean } = before as PrEntry & { id?: string };
  void _i;
  return { v: 1, items: { ...m.items, [id]: { ...clean, at: Math.max(now, (cur?.at ?? 0) + 1) } } };
}

const EPS = 1e-9;
/** > 0 when a beats b for this kind: heavier, or the same weight for more reps; more reps; longer. */
export function compare(a: PrValues, b: PrValues): number {
  if (a.kind === "weight") {
    const d = (a.kg ?? 0) - (b.kg ?? 0);
    if (Math.abs(d) > EPS) return d;
    return (a.reps ?? 0) - (b.reps ?? 0);
  }
  if (a.kind === "reps") return (a.reps ?? 0) - (b.reps ?? 0);
  return (a.sec ?? 0) - (b.sec ?? 0);
}

/** Oldest first: by the day done, then when logged. */
const chrono = (a: PrEntry, b: PrEntry) => a.date.localeCompare(b.date) || a.created - b.created;

/** The best entry of a kind (the earliest wins a tie: it got there first). */
export function best<T extends PrEntry>(list: T[], kind: RecordKind): T | null {
  let top: T | null = null;
  for (const e of [...list].filter((e) => e.kind === kind).sort(chrono)) if (!top || compare(e, top) > 0) top = e;
  return top;
}

/**
 * Ids of entries that set a new record when they were done: beat every earlier entry of the same
 * exercise and kind (an exact tie doesn't). The first entry of an exercise is its first record.
 */
export function prIds(list: PrEntry[]): Set<string> {
  const out = new Set<string>();
  const tops = new Map<string, PrEntry>();
  for (const e of [...list].sort(chrono)) {
    const k = `${e.ex}|${e.kind}`;
    const top = tops.get(k);
    if (!top || compare(e, top) > 0) {
      tops.set(k, e);
      out.add((e as PrEntry & { id: string }).id);
    }
  }
  return out;
}

/** The most recent record-setting entry across all exercises, or null. */
export function latestPr<T extends PrEntry & { id: string }>(list: T[]): T | null {
  const ids = prIds(list);
  return [...list].filter((e) => ids.has(e.id)).sort(chrono).at(-1) ?? null;
}

/** Newest first, for the history list. */
export const newestFirst = <T extends PrEntry>(list: T[]) => [...list].sort((a, b) => chrono(b, a));

/** The trend line's values, oldest first (kg, reps or seconds); only with 3+ entries of the kind. */
export function trend(list: PrEntry[], kind: RecordKind): number[] | null {
  const xs = list.filter((e) => e.kind === kind).sort(chrono);
  if (xs.length < 3) return null;
  return xs.map((e) => (kind === "weight" ? e.kg! : kind === "reps" ? e.reps! : e.sec!));
}

// ---------- units ----------

/** Exact, by definition. */
export const KG_PER_LB = 0.45359237;
export const toKg = (value: number, unit: Unit) => (unit === "kg" ? value : value * KG_PER_LB);
export const fromKg = (kg: number, unit: Unit) => (unit === "kg" ? kg : kg / KG_PER_LB);
/** For display and the edit form: one decimal at most, no trailing ".0" ("185", "83.9"). */
export const weightNumber = (kg: number, unit: Unit) => String(Math.round(fromKg(kg, unit) * 10) / 10);
export const formatWeight = (kg: number, unit: Unit) => `${weightNumber(kg, unit)} ${unit}`;

/** "1:30", "1:02:05" (h:mm:ss past an hour), "45 s". */
export function formatTime(sec: number): string {
  const s = Math.round(sec);
  if (s < 60) return `${s} s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/** "90", "1:30" or "1:02:05" → seconds; null when it isn't a time. */
export function parseTime(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(:\d{1,2}){0,2}$/.test(t)) return null;
  const parts = t.split(":").map(Number);
  if (parts.slice(1).some((p) => p >= 60)) return null;
  const sec = parts.reduce((acc, p) => acc * 60 + p, 0);
  return sec > 0 ? sec : null;
}

/** "185 lb × 5", "20 reps", "1:30". */
export function formatValues(v: PrValues, unit: Unit): string {
  if (v.kind === "weight") return `${formatWeight(v.kg ?? 0, unit)} × ${v.reps ?? 0}`;
  if (v.kind === "reps") return `${v.reps} rep${v.reps === 1 ? "" : "s"}`;
  return formatTime(v.sec ?? 0);
}

/** For screen readers: "185 pounds for 5 reps". */
export function spokenValues(v: PrValues, unit: Unit): string {
  const units = unit === "lb" ? "pounds" : "kilograms";
  if (v.kind === "weight") return `${weightNumber(v.kg ?? 0, unit)} ${units} for ${v.reps} rep${v.reps === 1 ? "" : "s"}`;
  if (v.kind === "reps") return `${v.reps} rep${v.reps === 1 ? "" : "s"}`;
  const s = Math.round(v.sec ?? 0);
  const m = Math.floor(s / 60);
  return [m && `${m} minute${m === 1 ? "" : "s"}`, s % 60 && `${s % 60} second${s % 60 === 1 ? "" : "s"}`].filter(Boolean).join(" ");
}

// ---------- the gym week, from check-ins ----------

export interface GymDay {
  date: string;
  went: boolean;
  today: boolean;
  future: boolean;
}

/** Monday to Sunday of today's week: a day counts when its check-in says "Went" (older check-ins too). */
export function gymWeek(days: Record<string, Day | null | undefined>, today: string): { days: GymDay[]; count: number } {
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
  const out: GymDay[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i);
    out.push({ date, went: days[date]?.evening?.gym === "went", today: date === today, future: daysFrom(today, date) > 0 });
  }
  return { days: out, count: out.filter((d) => d.went).length };
}

/** Whether any check-in ever said "Went". */
export const everWent = (days: Record<string, Day | null | undefined>) => Object.values(days).some((d) => d?.evening?.gym === "went");

/** "Tue" within the last 6 days, else "Dec 3" (or "Dec 3, 2025" in another year). */
export function shortDay(date: string, today: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const back = daysFrom(date, today);
  if (back >= 0 && back < 7) return back === 0 ? "today" : d.toLocaleDateString("en-CA", { weekday: "short", timeZone: "UTC" });
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }), timeZone: "UTC" });
}
