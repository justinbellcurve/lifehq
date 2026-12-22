/*
 * Check-in reminder settings and the rules for when one is due. Pure (no React, no storage), so the
 * server job that will send them can use the same code. Tested in reminders.test.ts.
 *
 * Settings live per topic (`notifications.checkin`; other widgets add their own topic later and use
 * the same channels). Nothing is sent yet: these are the choices, saved for later.
 *
 * Days are LifeHQ days in the profile's time zone (they end at 3:00 a.m., see zoneTime.ts).
 * Check-ins are compared by their date keys, never by instants: a check-in saved in Madrid at 8 a.m.
 * (key = Madrid's date) must count for that date even though it's 2 a.m. in Toronto.
 */

import { addDays, dayIn, formatTime, minutesIntoDay, parseTime, wallIn, weekdayOf } from "./zoneTime.ts";

export const CHANNELS = ["push", "text", "email"] as const;
export type Channel = (typeof CHANNELS)[number];
export const LEVELS = ["off", "light", "average", "persistent"] as const;
export type Level = (typeof LEVELS)[number];
export type ReminderKind = "morning" | "evening";

export const LEVEL_LABELS: Record<Level, string> = { off: "Off", light: "Light", average: "Average", persistent: "Persistent" };
export const CHANNEL_LABELS: Record<Channel, string> = { push: "Push", text: "Text", email: "Email" };

/** Days of the week (0 = Sunday) each level reminds on. */
export const LEVEL_DAYS: Record<Level, number[]> = { off: [], light: [0], average: [3, 6], persistent: [0, 1, 2, 3, 4, 5, 6] };

export interface ChannelSetting {
  level: Level;
  /** Days of the week (0 = Sunday); the level's own unless changed. */
  days: number[];
  /** When this channel was last changed (ISO), so a change after today's time waits for the next one. */
  at?: string;
}

export interface CheckinReminders {
  v: 1;
  /** The reminder time, HH:MM in the profile's time zone. */
  time: string;
  /** When `time` last changed (ISO). */
  timeAt?: string;
  /** The optional evening nudge: same days and channels, only if the day isn't closed out. */
  evening: { on: boolean; time: string; at?: string };
  /** Paused before this date (YYYY-MM-DD); resumes by itself on it. */
  pauseUntil?: string;
  channels: Record<Channel, ChannelSetting>;
}

/** The same shape serves other topics (Fitness's gym reminder uses `time` and the channels). */
export type Reminders = CheckinReminders;

export const REMINDERS_KEY = "notifications.checkin";

export const DEFAULT_REMINDERS: CheckinReminders = {
  v: 1,
  time: "08:00",
  evening: { on: false, time: "19:00" },
  channels: { push: { level: "off", days: [] }, text: { level: "off", days: [] }, email: { level: "off", days: [] } },
};

/** A saved value, checked; anything missing or invalid falls back to the defaults (all Off). */
export function readReminders(raw: unknown, defaults: CheckinReminders = DEFAULT_REMINDERS): CheckinReminders {
  const o = (raw ?? {}) as Partial<CheckinReminders>;
  const time = typeof o.time === "string" && parseTime(o.time) ? o.time : defaults.time;
  const ev = (o.evening ?? {}) as Partial<CheckinReminders["evening"]>;
  const channels = {} as Record<Channel, ChannelSetting>;
  for (const c of CHANNELS) {
    const s = (o.channels?.[c] ?? {}) as Partial<ChannelSetting>;
    const level: Level = LEVELS.includes(s.level as Level) ? (s.level as Level) : "off";
    const days = Array.isArray(s.days) ? [...new Set(s.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : LEVEL_DAYS[level];
    channels[c] = { level, days: level === "off" ? [] : days, ...(typeof s.at === "string" ? { at: s.at } : {}) };
  }
  return {
    v: 1,
    time,
    ...(typeof o.timeAt === "string" ? { timeAt: o.timeAt } : {}),
    evening: {
      on: ev.on === true,
      time: typeof ev.time === "string" && parseTime(ev.time) ? ev.time : DEFAULT_REMINDERS.evening.time,
      ...(typeof ev.at === "string" ? { at: ev.at } : {}),
    },
    ...(typeof o.pauseUntil === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.pauseUntil) ? { pauseUntil: o.pauseUntil } : {}),
    channels,
  };
}

// ---------- editing ----------

const sameDays = (a: number[], b: number[]) => a.length === b.length && a.every((d, i) => d === b[i]);

/** Set one channel's level (its days become the level's). `at` is the change's time (ISO). */
export function setChannelLevel(s: CheckinReminders, c: Channel, level: Level, at: string): CheckinReminders {
  return { ...s, channels: { ...s.channels, [c]: { level, days: [...LEVEL_DAYS[level]], at } } };
}

/** Set every channel's level at once (the top choice); `only`: the channels that can be used (no phone: no text). */
export function setAllLevels(s: CheckinReminders, level: Level, at: string, only: readonly Channel[] = CHANNELS): CheckinReminders {
  return only.reduce((acc, c) => setChannelLevel(acc, c, level, at), s);
}

/** Pause until a date (YYYY-MM-DD), or resume (null). */
export function setPause(s: CheckinReminders, until: string | null): CheckinReminders {
  const { pauseUntil, ...rest } = s;
  void pauseUntil;
  return until ? { ...rest, pauseUntil: until } : rest;
}

/** Turn one day on or off for a channel. A channel left with no days is Off. */
export function toggleDay(s: CheckinReminders, c: Channel, day: number, at: string): CheckinReminders {
  const cur = s.channels[c];
  const days = cur.days.includes(day) ? cur.days.filter((d) => d !== day) : [...cur.days, day].sort();
  const level: Level = days.length === 0 ? "off" : cur.level === "off" ? "light" : cur.level;
  return { ...s, channels: { ...s.channels, [c]: { level, days, at } } };
}

/** The top choice: one level when every usable channel has it with its own days, else "custom". */
export function overallLevel(s: CheckinReminders, only: readonly Channel[] = CHANNELS): Level | "custom" {
  const first = s.channels[only[0]];
  return only.every((c) => s.channels[c].level === first.level && sameDays(s.channels[c].days, LEVEL_DAYS[first.level]))
    ? first.level
    : "custom";
}

/** Whether a channel's days are not its level's own. */
export const customDays = (s: ChannelSetting) => s.level !== "off" && !sameDays(s.days, LEVEL_DAYS[s.level]);

export const isPaused = (s: CheckinReminders, today: string) => !!s.pauseUntil && today < s.pauseUntil;
export const anyOn = (s: CheckinReminders) => CHANNELS.some((c) => s.channels[c].level !== "off" && s.channels[c].days.length > 0);

// ---------- when one is due ----------

/** What a day's check-in has: either part counts as checking in; `closed` is the evening part. */
export interface DayStatus {
  set?: boolean;
  closed?: boolean;
}

/** For each reminder kind and channel, the LifeHQ date (in the profile zone) it was last sent for. */
export type SentDates = Partial<Record<ReminderKind, Partial<Record<Channel, string>>>>;

export interface DueInput {
  settings: CheckinReminders;
  /** The profile's time zone. */
  zone: string;
  nowMs: number;
  /** Check-ins by their date key (checkin:<date>). */
  checkIns: Record<string, DayStatus | undefined>;
  sent: SentDates;
}

export type Due = Record<ReminderKind, Channel[]>;

/** The channel's previous reminder day before `today`, within the week before; null if none. */
function previousReminderDay(days: number[], today: string): string | null {
  for (let k = 1; k <= 7; k++) {
    const d = addDays(today, -k);
    if (days.includes(weekdayOf(d))) return d;
  }
  return null;
}

const checkedIn = (d: DayStatus | undefined) => !!(d?.set || d?.closed);

/**
 * Whether a change at `at` (ISO) came after today's reminder time, so today's is skipped and the
 * first is the next scheduled one.
 */
export function changedAfterTime(at: string | undefined, zone: string, today: string, timeMinutes: number): boolean {
  const ms = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(ms)) return false;
  const w = wallIn(ms, zone);
  return dayIn(ms, zone) === today && minutesIntoDay(w.hour, w.minute) >= timeMinutes;
}

export const latest = (...isos: (string | undefined)[]) =>
  isos.filter((x): x is string => !!x).sort((a, b) => Date.parse(b) - Date.parse(a))[0];

/**
 * Which channels are due right now, per kind.
 * - morning: today is one of the channel's days, it's at or past the time, and nobody checked in
 *   (either part) from the day after the channel's previous reminder day through today. Persistent:
 *   just today; Wednesday + Saturday, on Saturday: Thursday to Saturday.
 * - evening (if on): same days, at or past its time, and today isn't closed out.
 * Never twice for one date: skipped when the date it was last sent for is today or later (a flight
 * west can make "today" earlier than the last one sent). Not while paused. A channel changed after
 * today's time waits for its next day.
 */
export function dueReminders({ settings, zone, nowMs, checkIns, sent }: DueInput): Due {
  const due: Due = { morning: [], evening: [] };
  const w = wallIn(nowMs, zone);
  const today = dayIn(nowMs, zone);
  if (isPaused(settings, today)) return due;
  const nowMin = minutesIntoDay(w.hour, w.minute);
  const weekday = weekdayOf(today);

  const kinds: { kind: ReminderKind; time: string; at?: string }[] = [{ kind: "morning", time: settings.time, at: settings.timeAt }];
  if (settings.evening.on) kinds.push({ kind: "evening", time: settings.evening.time, at: settings.evening.at });

  for (const { kind, time, at } of kinds) {
    const [h, m] = parseTime(time) ?? [8, 0];
    const timeMin = minutesIntoDay(h, m);
    if (nowMin < timeMin) continue;
    for (const c of CHANNELS) {
      const ch = settings.channels[c];
      if (ch.level === "off" || !ch.days.includes(weekday)) continue;
      const last = sent[kind]?.[c];
      if (last && today <= last) continue;
      if (changedAfterTime(latest(ch.at, at), zone, today, timeMin)) continue;
      if (kind === "evening") {
        if (checkIns[today]?.closed) continue;
      } else {
        const prev = previousReminderDay(ch.days, today) ?? addDays(today, -7);
        let any = false;
        for (let d = addDays(prev, 1); d <= today; d = addDays(d, 1)) any ||= checkedIn(checkIns[d]);
        if (any) continue;
      }
      due[kind].push(c);
    }
  }
  return due;
}

// ---------- the plain summary ----------

const DAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** "every day", "on weekdays", "on Wednesdays and Saturdays". */
export function describeDays(days: number[]): string {
  const d = [...days].sort();
  if (d.length === 7) return "every day";
  if (sameDays(d, [1, 2, 3, 4, 5])) return "on weekdays";
  if (sameDays(d, [0, 6])) return "on weekends";
  // The week reads Monday first, so Sunday goes last ("Wednesdays and Sundays").
  const ordered = [...d.filter((x) => x !== 0), ...d.filter((x) => x === 0)];
  return `on ${list(ordered.map((x) => DAY_NAMES[x]))}`;
}

/** "Fri, Dec 18" for a YYYY-MM-DD date. */
export function shortDate(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * A plain sentence of what's chosen, e.g. "Push every day and email on Wednesdays and Saturdays at
 * 8:00 a.m., only if you haven't checked in."
 */
export function describeReminders(
  s: CheckinReminders,
  today?: string,
  words: { none: string; only: string } = { none: "No check-in reminders.", only: "only if you haven't checked in" },
): string {
  const on = CHANNELS.filter((c) => s.channels[c].level !== "off" && s.channels[c].days.length);
  if (!on.length) return words.none;
  // Channels with the same days share a phrase: "Push and email every day".
  const groups: { channels: Channel[]; days: number[] }[] = [];
  for (const c of on) {
    const g = groups.find((x) => sameDays(x.days, s.channels[c].days));
    if (g) g.channels.push(c);
    else groups.push({ channels: [c], days: s.channels[c].days });
  }
  const phrases = groups.map((g) => `${list(g.channels.map((c) => CHANNEL_LABELS[c].toLowerCase()))} ${describeDays(g.days)}`);
  const head = list(phrases);
  let out = `${head[0].toUpperCase()}${head.slice(1)} at ${formatTime(s.time)}, ${words.only}.`;
  if (s.evening.on) out += ` Then a nudge at ${formatTime(s.evening.time)} if you haven't closed out the day.`;
  if (s.pauseUntil && (!today || today < s.pauseUntil)) out = `Paused until ${shortDate(s.pauseUntil)}. After that: ${out[0].toLowerCase()}${out.slice(1)}`;
  return out;
}
