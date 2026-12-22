/*
 * The Fitness widget's data and rules: settings, saved exercises, personal records and units (gym days
 * are in gymModel.ts). Pure (tested in fitness.test.ts).
 *
 * Synced keys:
 *   fitness          { v: 1, goal: 0–7 (0 = Off), unit: lb|kg, distance: km|mi, detail, rest }   last write wins
 *   fitness:saved    { v: 1, items: { [exerciseId]: { on, at } } }            merged per item
 *   fitness:types    { v: 1, items: { [exerciseId]: { kind?, detail?, at } } } merged per item
 *   fitness:prs      { v: 1, items: { [entryId]: PrEntry } }                  merged per item
 * Every `fitness:` key merges item by item, newest `at` wins (sync.ts MERGES), so a PR logged on the
 * phone and one on the Mac both survive. A delete keeps a marker (`deleted`, no values) for a year, so
 * a device that was offline for months can't bring the entry back.
 * Weights are stored in kg, exactly (lb × 0.45359237, never rounded); only the display rounds.
 */
import type { RecordKind } from "./exerciseMap.ts";
import { daysFrom } from "./zoneTime.ts";

// ---------- settings ----------

export const FITNESS_KEY = "fitness";
export type Unit = "lb" | "kg";
export type DistanceUnit = "km" | "mi";
export type Detail = "simple" | "detailed";
export const REST_TIMES = [0, 60, 90, 120] as const;
export interface FitnessSettings {
  v: 1;
  /** Gym days per week: 1–7, or 0 = Off. */
  goal: number;
  /** Weights. */
  unit: Unit;
  /** Cardio distance and pace, separate from weights (lb for weights and km for runs is common). */
  distance: DistanceUnit;
  /** Logging detail: one line per exercise, or set by set (each exercise can override it). */
  detail: Detail;
  /** Rest timer after each set in detailed logging, seconds (0 = off). */
  rest: number;
}
export const DEFAULT_FITNESS: FitnessSettings = { v: 1, goal: 3, unit: "lb", distance: "km", detail: "simple", rest: 0 };

export function readFitnessSettings(raw: unknown): FitnessSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<FitnessSettings>;
  // Gym days per week: 1–7, or 0 = Off (no goal, just the count).
  const goal = typeof r.goal === "number" && r.goal >= 0 && r.goal <= 7 ? Math.round(r.goal) : DEFAULT_FITNESS.goal;
  return {
    v: 1,
    goal,
    unit: r.unit === "kg" ? "kg" : "lb",
    distance: r.distance === "mi" ? "mi" : "km",
    detail: r.detail === "detailed" ? "detailed" : "simple",
    rest: REST_TIMES.includes(r.rest as (typeof REST_TIMES)[number]) ? (r.rest as number) : 0,
  };
}

// ---------- item maps (saved, types, records), merged per item ----------

export const FITNESS_PREFIX = "fitness:";
export const SAVED_KEY = "fitness:saved";
export const TYPES_KEY = "fitness:types";
export const PRS_KEY = "fitness:prs";

// The generic per-item map (read, merge, delete markers) lives in itemMap.ts, shared with other widgets.
export { mergeItems, pruneDeleted, readItems, TOMBSTONE_MS, type Items, type Stamped } from "./itemMap.ts";
import { pruneDeleted, readItems, type Items, type Stamped } from "./itemMap.ts";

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
  kind?: RecordKind;
  /** This exercise's logging detail, overriding the setting. */
  detail?: Detail;
}
const KINDS: RecordKind[] = ["weight", "reps", "time"];
/** The record type chosen for an exercise, else the one its data suggests. */
export function kindFor(raw: unknown, id: string, fallback: RecordKind): RecordKind {
  const k = readItems<TypeItem>(raw).items[id]?.kind;
  return k && KINDS.includes(k) ? k : fallback;
}
export function setKind(raw: unknown, id: string, kind: RecordKind, now: number): Items<TypeItem> {
  const m = readItems<TypeItem>(raw);
  return { v: 1, items: { ...m.items, [id]: { ...m.items[id], kind, at: Math.max(now, (m.items[id]?.at ?? 0) + 1) } } };
}
/** The logging detail for an exercise: its own choice, else the setting. */
export function detailFor(raw: unknown, id: string, fallback: Detail): Detail {
  const d = readItems<TypeItem>(raw).items[id]?.detail;
  return d === "simple" || d === "detailed" ? d : fallback;
}
export function setDetail(raw: unknown, id: string, detail: Detail, now: number): Items<TypeItem> {
  const m = readItems<TypeItem>(raw);
  return { v: 1, items: { ...m.items, [id]: { ...m.items[id], detail, at: Math.max(now, (m.items[id]?.at ?? 0) + 1) } } };
}

// ---------- hand-entered PRs (before logs) ----------
// Read only by the one-time move into logs (logModel.migratePrs); PRs are now worked out from logs.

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

// ---------- dates ----------

/** "Tue" within the last 6 days, else "Dec 3" (or "Dec 3, 2025" in another year). */
export function shortDay(date: string, today: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const back = daysFrom(date, today);
  if (back >= 0 && back < 7) return back === 0 ? "today" : d.toLocaleDateString("en-CA", { weekday: "short", timeZone: "UTC" });
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }), timeZone: "UTC" });
}
