/*
 * Workout logs: what was done, set by set, and the records worked out from them. Pure (tested in
 * logs.test.ts).
 *
 * Synced `fitness:logs` { v: 1, items: { [id]: LogEntry | LogDeleted } }, merged per entry (sync.ts
 * MERGES covers `fitness:`), with a year-long delete marker like the other item maps. One entry = one
 * exercise on one LifeHQ day (`date`), its sets in order. A simple log is stored as identical sets, so
 * the detailed view shows the same data and switching never loses anything. Weights are kg and
 * distances km, both exact; only the display rounds.
 */
import type { RecordKind } from "./exerciseMap.ts";
import { compare, formatTime, formatWeight, fromKg, KG_PER_LB, type DistanceUnit, type PrItem, type PrValues, type Unit } from "./fitnessModel.ts";
import { pruneDeleted, readItems, type Items, type Stamped } from "./itemMap.ts";

export const LOGS_KEY = "fitness:logs";
export type { Detail, DistanceUnit } from "./fitnessModel.ts";
/** Exact, by definition. */
export const KM_PER_MI = 1.609344;
export const toKm = (value: number, u: DistanceUnit) => (u === "km" ? value : value * KM_PER_MI);
export const fromKm = (km: number, u: DistanceUnit) => (u === "km" ? km : km / KM_PER_MI);

export interface LogSet {
  /** kg, exact (weight). */
  kg?: number;
  /** Reps (weight and reps). */
  reps?: number;
  /** Seconds (time). */
  sec?: number;
  /** km, exact (optional, cardio). */
  km?: number;
  warmup?: boolean;
}
export interface LogEntry extends Stamped {
  /** Exercise id. */
  ex: string;
  kind: RecordKind;
  /** The LifeHQ day it was done. */
  date: string;
  /** When it was logged (ms): orders a day's logs and starts its workout. */
  time: number;
  sets: LogSet[];
  note?: string;
  created: number;
  /** Moved from a hand-entered PR. */
  from?: "pr";
}
export interface LogDeleted extends Stamped {
  deleted: true;
  ex?: string;
  date?: string;
}
export type LogItem = LogEntry | LogDeleted;
export type LogMap = Items<LogItem>;
export type Log = LogEntry & { id: string };

const KINDS: RecordKind[] = ["weight", "reps", "time"];
const isLog = (v: LogItem): v is LogEntry =>
  !("deleted" in v && v.deleted) && typeof (v as LogEntry).ex === "string" && typeof (v as LogEntry).date === "string" && KINDS.includes((v as LogEntry).kind) && Array.isArray((v as LogEntry).sets);

export const readLogs = (raw: unknown): LogMap => readItems<LogItem>(raw);
/** Live logs (not deleted), with their ids. */
export function logList(raw: unknown): Log[] {
  return Object.entries(readLogs(raw).items)
    .filter((e): e is [string, LogEntry] => isLog(e[1]))
    .map(([id, v]) => ({ ...v, id }));
}

// ---------- sets ----------

const pos = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** A valid set for a kind (weight > 0 with 1+ reps; 1+ reps; 1+ s, with an optional distance), else null. */
export function cleanSet(kind: RecordKind, s: LogSet): LogSet | null {
  const w = s.warmup ? { warmup: true } : {};
  if (kind === "weight") return pos(s.kg) && pos(s.reps) ? { kg: s.kg, reps: Math.round(s.reps), ...w } : null;
  if (kind === "reps") return pos(s.reps) ? { reps: Math.round(s.reps), ...w } : null;
  return pos(s.sec) ? { sec: Math.round(s.sec), ...(pos(s.km) ? { km: s.km } : {}), ...w } : null;
}
/** Every set clean, or null if any isn't (or there are none). */
export function cleanSets(kind: RecordKind, sets: LogSet[]): LogSet[] | null {
  const out = sets.map((s) => cleanSet(kind, s));
  return out.length && out.every(Boolean) ? (out as LogSet[]) : null;
}

const EPS = 1e-9;
const same = (a?: number, b?: number) => (a === undefined || b === undefined ? a === b : Math.abs(a - b) < EPS);
const sameSet = (a: LogSet, b: LogSet) => same(a.kg, b.kg) && same(a.reps, b.reps) && same(a.sec, b.sec) && same(a.km, b.km) && !!a.warmup === !!b.warmup;

/** Simple mode can show these sets: every set the same and none a warm-up. */
export const isUniform = (sets: LogSet[]) => sets.length > 0 && !sets.some((s) => s.warmup) && sets.every((s) => sameSet(s, sets[0]));
/** Simple mode's "3 × 10 at 50 lb" → identical sets. */
export const fromSimple = (count: number, set: LogSet): LogSet[] => Array.from({ length: Math.max(1, Math.round(count)) }, () => ({ ...set }));
/** Identical sets → simple mode's count and set; null when they differ (detailed only). */
export const toSimple = (sets: LogSet[]): { count: number; set: LogSet } | null => (isUniform(sets) ? { count: sets.length, set: { ...sets[0] } } : null);

/** A new set row in detailed mode: a copy of the row before (not its warm-up flag). */
export function nextSet(sets: LogSet[]): LogSet {
  const last = sets.at(-1);
  if (!last) return {};
  const { warmup: _w, ...rest } = last;
  void _w;
  return { ...rest };
}

/** What a new log starts with: my last log of the exercise, set by set; else a plain default. */
export function prefill(last: Log | null | undefined, kind: RecordKind): LogSet[] {
  if (last && last.kind === kind && last.sets.length) return last.sets.map((s) => ({ ...s }));
  if (kind === "time") return [{ sec: 600 }];
  return fromSimple(3, { reps: 10 });
}

/** Seconds per km (or mile), from a set with both a time and a distance. */
export const paceOf = (s: LogSet, u: DistanceUnit = "km") => (pos(s.sec) && pos(s.km) ? s.sec / fromKm(s.km, u) : null);
/** "5:12 /km". */
export const formatPace = (secPer: number, u: DistanceUnit) => `${formatTime(secPer).replace(/ s$/, "")} /${u}`;
/** "5 km", "3.1 mi" (two decimals at most). */
export const formatDistance = (km: number, u: DistanceUnit) => `${Math.round(fromKm(km, u) * 100) / 100} ${u}`;

/** One set: "50 lb × 10", "12 reps", "25:00", "5 km in 25:00". */
export function formatSet(kind: RecordKind, s: LogSet, unit: Unit, du: DistanceUnit): string {
  if (kind === "weight") return `${formatWeight(s.kg ?? 0, unit)} × ${s.reps ?? 0}`;
  if (kind === "reps") return `${s.reps ?? 0} rep${s.reps === 1 ? "" : "s"}`;
  const t = formatTime(s.sec ?? 0);
  return s.km ? `${formatDistance(s.km, du)} in ${t}` : t;
}

/** A log in one line: "3 × 10 at 50 lb", "3 × 12", "25:00", else each set ("W 20 lb × 10, 50 lb × 8"). */
export function formatLog(kind: RecordKind, sets: LogSet[], unit: Unit, du: DistanceUnit): string {
  const simple = toSimple(sets);
  if (simple && kind !== "time") {
    const { count, set } = simple;
    return kind === "weight" ? `${count} × ${set.reps} at ${formatWeight(set.kg ?? 0, unit)}` : `${count} × ${set.reps}`;
  }
  if (simple && simple.count === 1) {
    const s = simple.set;
    const pace = paceOf(s, du);
    return formatSet(kind, s, unit, du) + (pace ? ` · ${formatPace(pace, du)}` : "");
  }
  return sets.map((s) => `${s.warmup ? "W " : ""}${formatSet(kind, s, unit, du)}`).join(", ");
}

// ---------- edits ----------

export function addLog(raw: unknown, id: string, entry: Omit<LogEntry, "at" | "created">, now: number): LogMap {
  const m = pruneDeleted(readLogs(raw), now);
  return { v: 1, items: { ...m.items, [id]: { ...entry, at: now, created: now } } };
}
/** Change a log's sets, kind, date or note (same id, newer `at`). */
export function editLog(raw: unknown, id: string, patch: Partial<Omit<LogEntry, "at" | "created" | "ex">>, now: number): LogMap {
  const m = pruneDeleted(readLogs(raw), now);
  const cur = m.items[id];
  if (!cur || !isLog(cur)) return m;
  const next: LogEntry = { ...cur, ...patch, at: Math.max(now, cur.at + 1) };
  if (!next.note) delete next.note;
  return { v: 1, items: { ...m.items, [id]: next } };
}
export function deleteLog(raw: unknown, id: string, now: number): LogMap {
  const m = pruneDeleted(readLogs(raw), now);
  const cur = m.items[id];
  if (!cur) return m;
  return { v: 1, items: { ...m.items, [id]: { deleted: true, ...(isLog(cur) ? { ex: cur.ex, date: cur.date } : {}), at: Math.max(now, cur.at + 1) } } };
}
/** Undo a delete or an edit: the earlier copy, with a newer time so it wins the merge. */
export function restoreLog(raw: unknown, id: string, before: LogEntry, now: number): LogMap {
  const m = readLogs(raw);
  const { id: _i, ...clean } = before as LogEntry & { id?: string };
  void _i;
  return { v: 1, items: { ...m.items, [id]: { ...clean, at: Math.max(now, (m.items[id]?.at ?? 0) + 1) } } };
}

// ---------- order, last log, recent ----------

/** Oldest first: by the day done, then when logged. */
export const chrono = (a: LogEntry, b: LogEntry) => a.date.localeCompare(b.date) || a.time - b.time || a.created - b.created;
export const newestFirst = <T extends LogEntry>(list: T[]) => [...list].sort((a, b) => chrono(b, a));

/** My last log of an exercise (any kind), or null. */
export const lastLogOf = (list: Log[], ex: string): Log | null => list.filter((l) => l.ex === ex).sort(chrono).at(-1) ?? null;

/** Exercises logged most recently first, each once. */
export function recentExercises(list: Log[], max = 8): string[] {
  const out: string[] = [];
  for (const l of newestFirst(list)) if (!out.includes(l.ex) && out.push(l.ex) >= max) break;
  return out;
}

// ---------- records ----------

export type PrKind = "weight" | "reps" | "time" | "pace" | "distance";
export const PR_LABELS: Record<PrKind, string> = { weight: "Heaviest", reps: "Most reps", time: "Longest time", pace: "Fastest pace", distance: "Longest distance" };

const working = (sets: LogSet[]) => {
  const w = sets.filter((s) => !s.warmup);
  return w.length ? w : [];
};

/** A log's best working set for its kind (warm-ups never count): heaviest (then most reps), most reps, longest. */
export function bestSet(log: Pick<LogEntry, "kind" | "sets">): PrValues | null {
  let top: PrValues | null = null;
  for (const s of working(log.sets)) {
    const v: PrValues = { kind: log.kind, ...(s.kg !== undefined ? { kg: s.kg } : {}), ...(s.reps !== undefined ? { reps: s.reps } : {}), ...(s.sec !== undefined ? { sec: s.sec } : {}) };
    if (!top || compare(v, top) > 0) top = v;
  }
  return top;
}
/** Longest distance (km) and fastest pace (s/km) among a log's working sets with a distance. */
function cardioBest(log: LogEntry): { km: number | null; pace: number | null } {
  let km: number | null = null;
  let pace: number | null = null;
  for (const s of working(log.sets)) {
    if (pos(s.km)) km = Math.max(km ?? 0, s.km);
    const p = paceOf(s);
    if (p !== null) pace = pace === null ? p : Math.min(pace, p);
  }
  return { km, pace };
}

/**
 * For each log, the records it set when it was done: it beat every earlier log of the exercise (oldest
 * first) on heaviest for its reps (weight), most reps, longest time, or, for logs with a distance,
 * longest distance and fastest pace. An exact tie isn't a record; the first log of an exercise is its
 * first record. Weights compare in exact kg, so a unit change never makes a PR.
 */
export function prsOf(list: Log[]): Map<string, PrKind[]> {
  const out = new Map<string, PrKind[]>();
  const tops = new Map<string, PrValues>();
  const far = new Map<string, number>();
  const fast = new Map<string, number>();
  for (const l of [...list].sort(chrono)) {
    const kinds: PrKind[] = [];
    const b = bestSet(l);
    const k = `${l.ex}|${l.kind}`;
    if (b) {
      const top = tops.get(k);
      if (!top || compare(b, top) > 0) {
        tops.set(k, b);
        kinds.push(l.kind);
      }
    }
    if (l.kind === "time") {
      const c = cardioBest(l);
      if (c.km !== null && (!far.has(l.ex) || c.km > far.get(l.ex)! + EPS)) {
        far.set(l.ex, c.km);
        kinds.push("distance");
      }
      if (c.pace !== null && (!fast.has(l.ex) || c.pace < fast.get(l.ex)! - EPS)) {
        fast.set(l.ex, c.pace);
        kinds.push("pace");
      }
    }
    if (kinds.length) out.set(l.id, kinds);
  }
  return out;
}

/** The records an exercise holds now, each with the log that set it (newest record first). */
export function recordsOf(list: Log[], ex: string): { kind: PrKind; log: Log }[] {
  const mine = list.filter((l) => l.ex === ex);
  const prs = prsOf(mine);
  const latest = new Map<PrKind, Log>();
  for (const l of [...mine].sort(chrono)) for (const k of prs.get(l.id) ?? []) latest.set(k, l);
  return [...latest.entries()].map(([kind, log]) => ({ kind, log })).sort((a, b) => chrono(b.log, a.log));
}

/** A record's value in words: "185 lb × 5", "20 reps", "45:00", "10 km", "4:50 /km". */
export function recordValue(kind: PrKind, log: LogEntry, unit: Unit, du: DistanceUnit): string {
  if (kind === "distance") return formatDistance(cardioBest(log).km ?? 0, du);
  if (kind === "pace") return formatPace((cardioBest(log).pace ?? 0) * (du === "mi" ? KM_PER_MI : 1), du);
  const b = bestSet(log);
  return b ? formatSet(log.kind, b, unit, du) : "";
}

/** The most recent log that set a record, or null. */
export function latestPrLog(list: Log[]): Log | null {
  const prs = prsOf(list);
  return [...list].filter((l) => prs.has(l.id)).sort(chrono).at(-1) ?? null;
}

/** The trend line's values (oldest first): each log's best set (kg, reps or seconds); 3+ logs of the kind. */
export function trendOf(list: Log[], ex: string, kind: RecordKind): number[] | null {
  const xs = list.filter((l) => l.ex === ex && l.kind === kind).sort(chrono);
  const vals = xs.map((l) => bestSet(l)).filter((b): b is PrValues => !!b).map((b) => (kind === "weight" ? b.kg! : kind === "reps" ? b.reps! : b.sec!));
  return vals.length >= 3 ? vals : null;
}

// ---------- the day's workout ----------

export interface Workout {
  date: string;
  logs: Log[];
  exercises: number;
  /** Working sets (warm-ups not counted). */
  sets: number;
  /** First and last log (ms). */
  start: number;
  end: number;
  /** Whole minutes from the first log to the last. */
  minutes: number;
}

/** A LifeHQ day's logs as one workout (no start or stop: logging starts it), or null. */
export function workoutOf(list: Log[], date: string): Workout | null {
  const logs = list.filter((l) => l.date === date).sort(chrono);
  if (!logs.length) return null;
  const start = Math.min(...logs.map((l) => l.time));
  const end = Math.max(...logs.map((l) => l.time));
  return { date, logs, exercises: new Set(logs.map((l) => l.ex)).size, sets: logs.reduce((n, l) => n + working(l.sets).length, 0), start, end, minutes: Math.round((end - start) / 60_000) };
}

/** "3 exercises · 24 min" (no minutes under one). */
export function workoutLine(w: Workout): string {
  const ex = `${w.exercises} exercise${w.exercises === 1 ? "" : "s"}`;
  return w.minutes >= 1 ? `${ex} · ${w.minutes} min` : ex;
}

/** Days with logs, newest first. */
export const loggedDays = (list: Log[]) => [...new Set(list.map((l) => l.date))].sort().reverse();

// ---------- hand-entered PRs become logs ----------

/**
 * Each hand-entered PR (`fitness:prs`) as a one-set log `pr-<id>`, keeping its date, note and times.
 * A log that exists (or was deleted: its marker stays) is never written again, and the result is the
 * same on every device. Null when there's nothing to add.
 */
export function migratePrs(logsRaw: unknown, prsRaw: unknown): LogMap | null {
  const m = readLogs(logsRaw);
  let items: LogMap["items"] | null = null;
  for (const [id, p] of Object.entries(readItems<PrItem>(prsRaw).items)) {
    if (("deleted" in p && p.deleted) || !("ex" in p) || typeof p.ex !== "string" || !("date" in p) || !KINDS.includes((p as PrValues).kind)) continue;
    const lid = `pr-${id}`;
    if (m.items[lid]) continue;
    const e = p as PrItem & PrValues & { ex: string; date: string; note?: string; created?: number };
    const set = cleanSet(e.kind, { kg: e.kg, reps: e.reps, sec: e.sec });
    if (!set) continue;
    const created = typeof e.created === "number" ? e.created : e.at;
    items ??= { ...m.items };
    items[lid] = { ex: e.ex, kind: e.kind, date: e.date, time: created, sets: [set], ...(e.note ? { note: e.note } : {}), created, at: e.at, from: "pr" };
  }
  return items ? { v: 1, items } : null;
}

/** Weight steps for the steppers: 5 lb or 2.5 kg, in kg. */
export const weightStep = (unit: Unit) => (unit === "lb" ? 5 * KG_PER_LB : 2.5);
/** Rounds a kg value to the nearest step of the unit (the stepper never leaves odd numbers). */
export const snapWeight = (kg: number, unit: Unit) => {
  const step = unit === "lb" ? 5 : 2.5;
  const v = Math.round(fromKg(kg, unit) / step) * step;
  return unit === "lb" ? v * KG_PER_LB : v;
};
