/*
 * The daily check-in: a morning part (up to three priorities, ticked off during the day) and an
 * evening part (mood, energy, one line). Pure, tested in checkin.test.ts.
 *
 * Stored as one synced key per day, `checkin:<YYYY-MM-DD>`, the date being the LifeHQ day on the
 * device that saved it (its own zone; a day ends at 3:00 a.m., see zoneTime.ts).
 *   { v: 2, morning?: { at, priorities: [{ id, text, done?: { done, at } }] },
 *           evening?: { at, mood?, energy?, line?, gotDone? } } (an old `gym` stays, unread)
 * Older check-ins `{ mood, energy, gym, top3, savedAt }` are read as both parts done, never rewritten
 * until that day is edited, and never recorded what got done: their top 3 aren't offered again and
 * don't count in "priorities finished".
 * Devices merge a day part by part (`mergeCheckIn`): the newer morning, the newer evening, and for each
 * priority the newer tick, so a tick and an untick both carry their own time.
 */

import type { DayStatus } from "./remindersModel.ts";
import { addDays, DAY_END_HOUR, daysFrom, weekdayOf } from "./zoneTime.ts";

export const CHECKIN_PREFIX = "checkin:";
export const MAX_PRIORITIES = 3;
/** The evening part starts at 5 p.m. */
export const EVENING_HOUR = 17;

/** An old gym answer. Gym days are Fitness's now (gymModel.ts); the check-in never asks, shows or counts them. */
export type Gym = "went" | "rest" | "skipped";

export interface Tick {
  done: boolean;
  /** ISO time it was ticked or unticked. */
  at: string;
}
export interface Priority {
  id: string;
  text: string;
  done?: Tick;
}
export interface Morning {
  at: string;
  priorities: Priority[];
}
export interface Evening {
  at: string;
  mood?: number;
  energy?: number;
  /** Old answers only: kept as stored and read by nothing but Fitness's one-time move (`migrateGym`). */
  gym?: Gym;
  line?: string;
  /** "What did you get done?", when no priorities were set. */
  gotDone?: string;
}
export interface CheckInV2 {
  v: 2;
  morning?: Morning;
  evening?: Evening;
}
interface Legacy {
  mood?: number;
  energy?: number;
  gym?: string;
  top3?: string[];
  savedAt?: string;
}

/** A day as the app reads it. `legacy`: an older check-in (both parts done, nothing ticked). */
export interface Day {
  date: string;
  morning?: Morning;
  evening?: Evening;
  legacy?: boolean;
}

const isV2 = (raw: unknown): raw is CheckInV2 => !!raw && typeof raw === "object" && (raw as CheckInV2).v === 2;
const isLegacy = (raw: unknown): raw is Legacy =>
  !!raw && typeof raw === "object" && !isV2(raw) && ("top3" in raw || "mood" in raw || "energy" in raw || "gym" in raw);
const score = (n: unknown) => (typeof n === "number" && n >= 1 && n <= 5 ? Math.round(n) : undefined);
const GYMS: Gym[] = ["went", "rest", "skipped"];

function legacyToV2(raw: Legacy): CheckInV2 {
  const at = typeof raw.savedAt === "string" ? raw.savedAt : "1970-01-01T00:00:00.000Z";
  const texts = (Array.isArray(raw.top3) ? raw.top3 : []).filter((t): t is string => typeof t === "string" && !!t.trim());
  const gym = GYMS.includes(raw.gym as Gym) ? (raw.gym as Gym) : undefined; // "Going later" had no answer
  return {
    v: 2,
    morning: { at, priorities: texts.map((text, i) => ({ id: `old-${i}`, text })) },
    evening: { at, ...(score(raw.mood) ? { mood: score(raw.mood) } : {}), ...(score(raw.energy) ? { energy: score(raw.energy) } : {}), ...(gym ? { gym } : {}) },
  };
}

/** A stored value → a Day (null when there's nothing). */
export function readDay(raw: unknown, date: string): Day | null {
  if (isLegacy(raw)) {
    const v = legacyToV2(raw);
    return { date, morning: v.morning, evening: v.evening, legacy: true };
  }
  if (!isV2(raw)) return null;
  const morning = raw.morning && Array.isArray(raw.morning.priorities) ? raw.morning : undefined;
  const evening = raw.evening && typeof raw.evening.at === "string" ? raw.evening : undefined;
  if (!morning && !evening) return null;
  return { date, ...(morning ? { morning } : {}), ...(evening ? { evening } : {}) };
}

/** For the reminder rules: either part counts as checking in; `closed` is the evening part. */
export const dayStatus = (d: Day | null | undefined): DayStatus => ({ set: !!d?.morning, closed: !!d?.evening });

/** The value to edit: a v2 copy (an older check-in becomes v2 only now, when it's edited). */
export function editable(raw: unknown): CheckInV2 {
  if (isV2(raw)) return raw;
  if (isLegacy(raw)) return legacyToV2(raw);
  return { v: 2 };
}

// ---------- edits ----------

/**
 * Set (or change) the day's priorities. Texts that were already there keep their id and tick; empty
 * ones are dropped. `newId` makes ids for new ones.
 */
export function setPriorities(raw: unknown, texts: string[], at: string, newId: () => string): CheckInV2 {
  const cur = editable(raw);
  const old = [...(cur.morning?.priorities ?? [])];
  const priorities = texts
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, MAX_PRIORITIES)
    .map((text) => {
      const i = old.findIndex((p) => p.text.trim().toLowerCase() === text.toLowerCase());
      const kept = i >= 0 ? old.splice(i, 1)[0] : null;
      return kept ? { ...kept, text } : { id: newId(), text };
    });
  return { ...cur, morning: { at, priorities } };
}

/** Tick or untick one priority (its own time, so devices merge it). */
export function tick(raw: unknown, id: string, done: boolean, at: string): CheckInV2 {
  const cur = editable(raw);
  if (!cur.morning) return cur;
  return { ...cur, morning: { ...cur.morning, priorities: cur.morning.priorities.map((p) => (p.id === id ? { ...p, done: { done, at } } : p)) } };
}

export type EveningInput = Omit<Evening, "at" | "gym">;

/** Close out the day (or change it). Empty answers are left out. */
export function closeOut(raw: unknown, input: EveningInput, at: string): CheckInV2 {
  const cur = editable(raw);
  const line = input.line?.trim();
  const gotDone = input.gotDone?.trim();
  return {
    ...cur,
    evening: {
      at,
      ...(score(input.mood) ? { mood: score(input.mood) } : {}),
      ...(score(input.energy) ? { energy: score(input.energy) } : {}),
      // An old gym answer stays as it was stored (unread here), so Fitness can still move it.
      ...(cur.evening?.gym ? { gym: cur.evening.gym } : {}),
      ...(line ? { line } : {}),
      ...(gotDone ? { gotDone } : {}),
    },
  };
}

// ---------- merging two devices' copies ----------

const time = (iso: string | undefined) => (iso ? Date.parse(iso) || 0 : -1);
/** The newer of two parts; on a tie the same one on every device (by content). */
function newer<T extends { at: string }>(a: T | undefined, b: T | undefined): T | undefined {
  if (!a || !b) return a ?? b;
  const d = time(a.at) - time(b.at);
  if (d !== 0) return d > 0 ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}
function newerTick(a: Tick | undefined, b: Tick | undefined): Tick | undefined {
  if (!a || !b) return a ?? b;
  const d = time(a.at) - time(b.at);
  return d > 0 || (d === 0 && a.done) ? a : b;
}

/** Merge two copies of one day, part by part. The same result whichever side is local. */
export function mergeCheckIn(a: unknown, b: unknown): unknown {
  if (!isV2(a) && !isV2(b)) {
    // Two older check-ins: the later save wins (as before).
    const ta = time((a as Legacy | null)?.savedAt);
    const tb = time((b as Legacy | null)?.savedAt);
    return ta === tb ? (JSON.stringify(a) >= JSON.stringify(b) ? a : b) : ta > tb ? a : b;
  }
  const x = editable(a);
  const y = editable(b);
  const morning = newer(x.morning, y.morning);
  const other = morning === x.morning ? y.morning : x.morning;
  const evening = newer(x.evening, y.evening);
  const out: CheckInV2 = { v: 2 };
  if (morning) {
    out.morning = {
      ...morning,
      priorities: morning.priorities.map((p) => {
        const done = newerTick(p.done, other?.priorities.find((q) => q.id === p.id)?.done);
        const { done: _d, ...rest } = p;
        void _d;
        return done ? { ...rest, done } : rest;
      }),
    };
  }
  if (evening) out.evening = evening;
  return out;
}

// ---------- what the card shows ----------

export type Phase = "morning" | "day" | "evening" | "closed";

/** Minutes since the LifeHQ day began (3:00 a.m.). */
const sinceDayStart = (hour: number, minute: number) => ((((hour - DAY_END_HOUR) * 60 + minute) % 1440) + 1440) % 1440;

/**
 * The card's state: closed once the evening part is saved; from 5 p.m. (until the day ends at 3 a.m.)
 * the evening part, even with no priorities set; before that, the morning form until the day is set.
 */
export function cardPhase(day: Day | null, hour: number, minute: number): Phase {
  if (day?.evening) return "closed";
  if (sinceDayStart(hour, minute) >= sinceDayStart(EVENING_HOUR, 0)) return "evening";
  return day?.morning ? "day" : "morning";
}

export const doneCount = (d: Day | null | undefined) => d?.morning?.priorities.filter((p) => p.done?.done).length ?? 0;
export const unfinished = (d: Day | null | undefined) => (d?.legacy ? [] : (d?.morning?.priorities ?? []).filter((p) => !p.done?.done));

/**
 * Yesterday's unfinished priorities to offer today ("Add to today"; never added by itself), minus
 * any already on today's list. Older check-ins never recorded what got done, so they offer nothing.
 */
export function carryOver(yesterday: Day | null, todayTexts: string[]): Priority[] {
  const have = new Set(todayTexts.map((t) => t.trim().toLowerCase()).filter(Boolean));
  return unfinished(yesterday).filter((p) => !have.has(p.text.trim().toLowerCase()));
}

/** Yesterday was set but not closed out: offer "Finish yesterday". */
export const needsFinish = (yesterday: Day | null) => !!yesterday?.morning && !yesterday.evening && !yesterday.legacy;

const NUMBERS = ["no", "one", "two", "three"];

/** "2 of 3 done, mood 4, energy 3. “Book a haircut” will be waiting tomorrow." */
export function recap(d: Day): string {
  const parts: string[] = [];
  const n = d.morning?.priorities.length ?? 0;
  if (n && !d.legacy) parts.push(`${doneCount(d)} of ${n} done`);
  if (d.evening?.mood) parts.push(`mood ${d.evening.mood}`);
  if (d.evening?.energy) parts.push(`energy ${d.evening.energy}`);
  let out = parts.length ? `${parts[0][0].toUpperCase()}${parts.join(", ").slice(1)}.` : "Closed out.";
  const left = unfinished(d);
  if (left.length === 1) out += ` “${left[0].text}” will be waiting tomorrow.`;
  else if (left.length > 1) out += ` ${left.length === (d.morning?.priorities.length ?? 0) ? "All" : "The other"} ${NUMBERS[left.length]} will be waiting tomorrow.`;
  return out;
}

/** "You set three things this morning. 2 of 3 done so far." */
export function progressLine(d: Day | null): string {
  const n = d?.morning?.priorities.length ?? 0;
  if (!n) return "You didn’t set priorities today. You can still close it out.";
  const things = n === 1 ? "one thing" : `${NUMBERS[n]} things`;
  return `You set ${things} this morning. ${doneCount(d)} of ${n} done so far.`;
}

// ---------- streak and the week ----------

export interface Sun {
  date: string;
  set: boolean;
  closed: boolean;
  today: boolean;
}

/** A day counts if either half is done. */
const counts = (s: DayStatus | undefined) => !!(s?.set || s?.closed);

/**
 * The last `n` days (oldest first, today last) and the days in a row. Today doesn't break the streak
 * until it's over: with nothing yet today, the count runs to yesterday.
 */
export function streak(statuses: Record<string, DayStatus | undefined>, today: string, n = 14): { suns: Sun[]; inARow: number } {
  const suns: Sun[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const s = statuses[date];
    suns.push({ date, set: !!s?.set, closed: !!s?.closed, today: i === 0 });
  }
  let inARow = 0;
  let d = counts(statuses[today]) ? today : addDays(today, -1);
  while (counts(statuses[d])) {
    inARow++;
    d = addDays(d, -1);
  }
  return { suns, inARow };
}

/** "Last 14 days: 9 full days, 3 half days, 1 missed, and today not started". */
export function streakLabel(suns: Sun[]): string {
  const past = suns.filter((s) => !s.today);
  const full = past.filter((s) => s.set && s.closed).length;
  const half = past.filter((s) => s.set !== s.closed).length;
  const missed = past.length - full - half;
  const t = suns.find((s) => s.today);
  const today = !t || (!t.set && !t.closed) ? "not started" : t.set && t.closed ? "full" : "half done";
  const plural = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  return `Last ${suns.length} days: ${plural(full, "full day")}, ${plural(half, "half day")}, ${missed} missed, and today ${today}`;
}

/** One sun, for screen readers: "Tue, Dec 15: day set and closed out". */
export function sunLabel(s: Sun, dateLabel: string): string {
  const what = s.set && s.closed ? "day set and closed out" : s.set ? "day set, not closed out" : s.closed ? "closed out" : s.today ? "not started yet" : "missed";
  return `${s.today ? "Today" : dateLabel}: ${what}`;
}

export interface WeekNumbers {
  finished: number;
  set: number;
  /** Average mood, one decimal; null without any. */
  mood: number | null;
}

/** This week so far (Monday to today). Older check-ins count for mood, not priorities. */
export function weekNumbers(days: Record<string, Day | null | undefined>, today: string): WeekNumbers {
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
  let finished = 0;
  let set = 0;
  const moods: number[] = [];
  for (let d = monday; daysFrom(d, today) >= 0; d = addDays(d, 1)) {
    const day = days[d];
    if (!day) continue;
    if (!day.legacy) {
      set += day.morning?.priorities.length ?? 0;
      finished += doneCount(day);
    }
    if (day.evening?.mood) moods.push(day.evening.mood);
  }
  return { finished, set, mood: moods.length ? Math.round((moods.reduce((a, b) => a + b, 0) / moods.length) * 10) / 10 : null };
}

// ---------- settings ----------

/** Check-in's own settings (synced): "Collapse after I close out the day", on by default (phones only). */
export const CHECKIN_SETTINGS_KEY = "checkinSettings";
export interface CheckinSettings {
  v: 1;
  collapseAfterClose: boolean;
}
export function readCheckinSettings(raw: unknown): CheckinSettings {
  const r = raw && typeof raw === "object" ? (raw as Partial<CheckinSettings>) : {};
  return { v: 1, collapseAfterClose: typeof r.collapseAfterClose === "boolean" ? r.collapseAfterClose : true };
}

/**
 * Check-in's collapse rule on a phone (`isCollapsed`'s `auto`): with the setting on, collapsed once the
 * day's evening part is done (whichever device closed it out); null with the setting off (no rule).
 */
export const checkinAutoCollapse = (settings: CheckinSettings, day: Day | null | undefined): boolean | null =>
  settings.collapseAfterClose ? !!day?.evening : null;
