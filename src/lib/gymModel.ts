/*
 * Gym days: the Fitness widget's "Gym today?" (Went / Going / Rest), the week strip, the weekly goal,
 * the gym reminder's rule and the move of old check-in answers. Pure (tested in gym.test.ts).
 *
 * Synced `fitness:gym` { v: 1, items: { [date]: GymItem } }, merged per day (sync.ts MERGES covers
 * `fitness:`). Dates are LifeHQ days on the device that answered (they end at 3:00 a.m.), like check-ins.
 * No answer = no `answer` (a cleared day keeps its item with a newer `at`, so the clear syncs too).
 */
import type { Day } from "./checkinModel.ts";
import { readItems, type Items, type Stamped } from "./itemMap.ts";
import { CHANNELS, changedAfterTime, DEFAULT_REMINDERS, isPaused, latest, type Channel, type Reminders } from "./remindersModel.ts";
import { addDays, dayIn, daysFrom, minutesIntoDay, parseTime, wallIn, weekdayOf } from "./zoneTime.ts";

export const GYM_KEY = "fitness:gym";
export type Answer = "went" | "going" | "rest";
export const ANSWERS: Answer[] = ["went", "going", "rest"];
export const ANSWER_LABELS: Record<Answer, string> = { went: "Went", going: "Going", rest: "Rest" };

export interface GymItem extends Stamped {
  answer?: Answer;
  /** Went because something was logged (not tapped): removing every log of the day puts `before` back. */
  auto?: boolean;
  /** The answer that logging replaced (absent = none). */
  before?: Answer;
  /** "Finish workout" (ms): the day's workout is done until something else is logged after it. */
  finished?: number;
}
export type GymMap = Items<GymItem>;

const isAnswer = (a: unknown): a is Answer => ANSWERS.includes(a as Answer);
export const readGym = (raw: unknown): GymMap => readItems<GymItem>(raw);
export const answerOn = (raw: unknown, date: string): Answer | undefined => {
  const a = readGym(raw).items[date]?.answer;
  return isAnswer(a) ? a : undefined;
};

const later = (m: GymMap, date: string, now: number) => Math.max(now, (m.items[date]?.at ?? 0) + 1);

/** An answer tapped by hand (or cleared with undefined): it's mine, so logging rules no longer touch it. */
export function setAnswer(raw: unknown, date: string, answer: Answer | undefined, now: number): GymMap {
  const m = readGym(raw);
  return { v: 1, items: { ...m.items, [date]: { ...(answer ? { answer } : {}), ...keepFinished(m, date), at: later(m, date, now) } } };
}

const keepFinished = (m: GymMap, date: string) => (m.items[date]?.finished ? { finished: m.items[date].finished } : {});

/** "Finish workout": the day's workout is marked done (logging again later picks it up again). */
export function setFinished(raw: unknown, date: string, now: number): GymMap {
  const m = readGym(raw);
  return { v: 1, items: { ...m.items, [date]: { ...m.items[date], finished: now, at: later(m, date, now) } } };
}
/** A workout is in progress until it's finished, and again when something is logged after that. */
export const inProgress = (raw: unknown, date: string, lastLog: number | null) => lastLog !== null && (readGym(raw).items[date]?.finished ?? 0) < lastLog;

/** Something was logged on `date`: the day counts as Went (remembering what it was, unless it already was Went). */
export function markLogged(raw: unknown, date: string, now: number): GymMap {
  const m = readGym(raw);
  const cur = m.items[date];
  if (cur?.answer === "went") return m;
  const before = isAnswer(cur?.answer) ? cur.answer : undefined;
  return { v: 1, items: { ...m.items, [date]: { answer: "went", auto: true, ...(before ? { before } : {}), ...keepFinished(m, date), at: later(m, date, now) } } };
}

/** Every log of `date` was removed: a Went that logging set goes back to what it was; one I tapped stays. */
export function markUnlogged(raw: unknown, date: string, now: number): GymMap {
  const m = readGym(raw);
  const cur = m.items[date];
  if (!cur?.auto) return m;
  return { v: 1, items: { ...m.items, [date]: { ...(cur.before ? { answer: cur.before } : {}), ...keepFinished(m, date), at: later(m, date, now) } } };
}

/**
 * Old check-in answers (`evening.gym`) as gym days: went → Went, rest and skipped → Rest (Skipping and
 * Rest are one answer now). A day Fitness already has is never touched, and each item's `at` comes from
 * the check-in, so two devices moving the same history write identical items. Null when there's nothing
 * to add.
 */
export function migrateGym(raw: unknown, days: Record<string, Day | null | undefined>): GymMap | null {
  const m = readGym(raw);
  let items: GymMap["items"] | null = null;
  for (const [date, d] of Object.entries(days)) {
    const gym = d?.evening?.gym;
    if (!gym || m.items[date]) continue;
    const at = Math.max(1, Date.parse(d.evening?.at ?? "") || 1);
    items ??= { ...m.items };
    items[date] = { answer: gym === "went" ? "went" : "rest", at };
  }
  return items ? { v: 1, items } : null;
}

// ---------- the card ----------

export interface GymDay {
  date: string;
  answer?: Answer;
  today: boolean;
  future: boolean;
}

/** Monday to Sunday of today's week. Going counts only today (a past Going is no answer). */
export function gymWeek(raw: unknown, today: string): { days: GymDay[]; count: number } {
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
  const days: GymDay[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i);
    const a = answerOn(raw, date);
    const answer = a === "going" && date !== today ? undefined : a;
    days.push({ date, ...(answer ? { answer } : {}), today: date === today, future: daysFrom(today, date) > 0 });
  }
  return { days, count: days.filter((d) => d.answer === "went").length };
}

/** Any gym day ever answered (Went, Going or Rest): the card leaves its empty state. */
export const everAnswered = (raw: unknown) => Object.values(readGym(raw).items).some((i) => isAnswer(i.answer));

/** The evening starts at 5 p.m. (like the check-in's) and runs to the end of the LifeHQ day at 3 a.m. */
export const EVENING_HOUR = 17;
export const isEvening = (hour: number) => hour >= EVENING_HOUR || hour < 3;

/** What the card asks: "Gym today?" normally; "Did you make it?" while today is still Going in the evening. */
export const gymQuestion = (answer: Answer | undefined, hour: number): "today" | "made-it" => (answer === "going" && isEvening(hour) ? "made-it" : "today");

/** "2 of 3 this week" (goal met: "3 of 3 this week · Goal met"); goal Off (0): "2 gym days this week". */
export function goalLine(count: number, goal: number): string {
  if (!goal) return `${count} gym day${count === 1 ? "" : "s"} this week`;
  return `${count} of ${goal} this week${count >= goal ? " · Goal met" : ""}`;
}

// ---------- the reminder ----------

export const GYM_REMINDERS_KEY = "notifications.fitness";
export const DEFAULT_GYM_REMINDERS: Reminders = { ...DEFAULT_REMINDERS, time: "18:00" };
export const GYM_REMINDER_WORDS = { none: "No gym reminders.", only: "only if you haven't answered “Gym today?” or it's still Going" };

export interface GymDueInput {
  settings: Reminders;
  /** The profile's time zone. */
  zone: string;
  nowMs: number;
  /** The gym days (`fitness:gym`). */
  gym: unknown;
  /** Per channel, the LifeHQ date it was last sent for. */
  sent: Partial<Record<Channel, string>>;
}

/**
 * Which channels' gym reminder is due now: today (the LifeHQ day in the profile zone) is one of the
 * channel's days (Light: Sundays, Average: Wednesdays and Saturdays, Persistent: every day), it's at or
 * past the time, and today has no answer or is still Going. Never twice for a date, not while paused,
 * and a channel or time changed after today's time waits for its next day.
 */
export function dueGymReminders({ settings, zone, nowMs, gym, sent }: GymDueInput): Channel[] {
  const today = dayIn(nowMs, zone);
  if (isPaused(settings, today)) return [];
  const w = wallIn(nowMs, zone);
  const [h, mi] = parseTime(settings.time) ?? [18, 0];
  const timeMin = minutesIntoDay(h, mi);
  if (minutesIntoDay(w.hour, w.minute) < timeMin) return [];
  const answer = answerOn(gym, today);
  if (answer && answer !== "going") return [];
  const weekday = weekdayOf(today);
  return CHANNELS.filter((c) => {
    const ch = settings.channels[c];
    if (ch.level === "off" || !ch.days.includes(weekday)) return false;
    const last = sent[c];
    if (last && today <= last) return false;
    return !changedAfterTime(latest(ch.at, settings.timeAt), zone, today, timeMin);
  });
}

/** The reminder's id (banner and notification): one per LifeHQ day, the same on every device. */
export const gymReminderId = (date: string) => `fitness:gym:${date}`;

// ---------- the banner's X (synced `alerts:fitness`) ----------

export const GYM_DISMISS_KEY = "alerts:fitness";
const DISMISS_KEEP_MS = 2 * 86_400_000;
export interface DismissedGym {
  v: 1;
  dismissed: Record<string, number>;
}
export function readDismissedGym(raw: unknown): DismissedGym {
  const d = (raw as Partial<DismissedGym> | null)?.dismissed;
  const dismissed: Record<string, number> = {};
  if (d && typeof d === "object") for (const [k, v] of Object.entries(d)) if (typeof v === "number") dismissed[k] = v;
  return { v: 1, dismissed };
}
export function dismissGym(raw: unknown, date: string, now: number): DismissedGym {
  const kept = Object.fromEntries(Object.entries(readDismissedGym(raw).dismissed).filter(([, at]) => now - at < DISMISS_KEEP_MS));
  kept[date] = now;
  return { v: 1, dismissed: kept };
}
