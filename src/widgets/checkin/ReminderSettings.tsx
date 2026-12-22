"use client";

import { useId, type ReactNode } from "react";
import { BellIcon } from "@/components/icons";
import { useMenuNav } from "@/components/menu/menuNav";
import { ProfilePanel } from "@/components/profile/ProfilePanel";
import { useProfile, useTimeZone } from "@/lib/profile";
import {
  CHANNEL_LABELS,
  CHANNELS,
  DAY_SHORT,
  DEFAULT_REMINDERS,
  describeReminders,
  LEVEL_LABELS,
  LEVELS,
  overallLevel,
  readReminders,
  REMINDERS_KEY,
  setAllLevels,
  setChannelLevel,
  setPause,
  toggleDay,
  type Channel,
  type CheckinReminders,
  type Level,
} from "@/lib/remindersModel";
import { updateStored, useStored } from "@/lib/store";
import { dayKey, useNow } from "@/lib/useNow";
import { addDays, dayIn, zoneCity } from "@/lib/zoneTime";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Monday first. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

function useReminders(key: string, defaults: CheckinReminders) {
  const [raw] = useStored<CheckinReminders>(key);
  const change = (fn: (s: CheckinReminders, at: string) => CheckinReminders) =>
    updateStored<CheckinReminders>(key, (cur) => fn(readReminders(cur, defaults), new Date().toISOString()));
  return [readReminders(raw, defaults), change] as const;
}

/** A reminder topic: where it's stored, its defaults, its summary's words and whether it has the evening nudge. */
export interface ReminderTopic {
  key: string;
  defaults: CheckinReminders;
  words?: { none: string; only: string };
  evening?: boolean;
}
const CHECKIN_TOPIC: ReminderTopic = { key: REMINDERS_KEY, defaults: DEFAULT_REMINDERS, evening: true };

/** Off / Light / Average / Persistent as one row of radio buttons. */
function LevelPicker({ name, label, value, onChange, disabled }: { name: string; label: string; value: Level | "custom"; onChange: (l: Level) => void; disabled?: (l: Level) => boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-4 gap-1 rounded-xl bg-sunk p-1">
      {LEVELS.map((l) => (
        <label
          key={l}
          className="relative grid min-h-11 cursor-pointer place-items-center rounded-lg px-1 text-center text-sm font-medium text-muted has-checked:bg-accent has-checked:text-accent-ink has-disabled:cursor-not-allowed has-disabled:opacity-50 has-focus-visible:outline-2 has-focus-visible:outline-accent"
        >
          <input
            type="radio"
            name={name}
            value={l}
            className="sr-only"
            checked={value === l}
            disabled={disabled?.(l)}
            onChange={() => onChange(l)}
          />
          {LEVEL_LABELS[l]}
        </label>
      ))}
    </div>
  );
}

function DayPicker({ channel, days, onToggle }: { channel: string; days: number[]; onToggle: (d: number) => void }) {
  return (
    <div role="group" aria-label={`${channel} days`} className="grid grid-cols-7 gap-1">
      {WEEK.map((d) => (
        <button
          key={d}
          type="button"
          aria-pressed={days.includes(d)}
          aria-label={DAY_NAMES[d]}
          title={DAY_NAMES[d]}
          className="grid min-h-11 cursor-pointer place-items-center rounded-lg border border-line text-sm font-medium text-muted aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-ink focus-visible:outline-2 focus-visible:outline-accent"
          onClick={() => onToggle(d)}
        >
          {DAY_SHORT[d].slice(0, 2)}
        </button>
      ))}
    </div>
  );
}

function Section({ title, children, id }: { title: ReactNode; children: ReactNode; id: string }) {
  return (
    <section className="grid gap-3" aria-labelledby={id}>
      <h4 id={id} className="font-display text-lg font-bold">
        {title}
      </h4>
      {children}
    </section>
  );
}

/**
 * Reminder settings: how often reminders would come, by channel, at what time, the evening nudge (the
 * check-in's) and a pause. Saved as they're chosen (synced `notifications.checkin` by default; Fitness's
 * gym reminder passes its own topic); nothing is sent yet, which the panel says up front.
 */
export function ReminderSettings({ topic = CHECKIN_TOPIC }: { topic?: ReminderTopic }) {
  const id = useId();
  const [s, change] = useReminders(topic.key, topic.defaults);
  const { profile } = useProfile();
  const tz = useTimeZone();
  const nav = useMenuNav();
  const now = useNow();
  const zone = tz.settings?.zone ?? tz.device;
  const today = now && zone ? dayIn(now.getTime(), zone) : null;
  const hasPhone = !!profile?.phone;
  // Without a mobile number, text can't be used: the top choice covers push and email.
  const usable = hasPhone ? CHANNELS : CHANNELS.filter((c) => c !== "text");
  const overall = overallLevel(s, usable);
  const openProfile = () => nav.push({ key: "profile", title: "Profile", content: <ProfilePanel /> });

  return (
    <div className="grid gap-6">
      <div className="flex gap-3 rounded-xl border border-line bg-sunk p-3 text-sm">
        <BellIcon width={20} height={20} className="mt-0.5 shrink-0 text-muted" />
        <p>
          <strong className="font-semibold">Reminders aren’t being sent yet.</strong> Your choices are saved, ready for when they are.
        </p>
      </div>

      <section className="grid gap-3" aria-labelledby={`${id}-all`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 id={`${id}-all`} className="font-display text-lg font-bold">
            How much should LifeHQ push you?
          </h4>
          {overall === "custom" && <span className="rounded-full bg-sunk px-2.5 py-0.5 text-sm font-medium">Custom</span>}
        </div>
        <LevelPicker
          name={`${id}-all-level`}
          label={overall === "custom" ? "All channels (now custom)" : "All channels"}
          value={overall}
          onChange={(l) => change((cur, at) => setAllLevels(cur, l, at, usable))}
        />
        <p className="text-sm text-muted">Off: never. Light: Sundays. Average: Wednesdays and Saturdays. Persistent: every day.</p>
      </section>

      <Section id={`${id}-channels`} title="By channel">
        <div className="grid gap-5">
          {CHANNELS.map((c: Channel) => {
            const ch = s.channels[c];
            const needsPhone = c === "text" && !hasPhone;
            return (
              <fieldset key={c} className="grid gap-2">
                <legend className="mb-2 font-medium">{CHANNEL_LABELS[c]}</legend>
                <LevelPicker
                  name={`${id}-${c}`}
                  label={`${CHANNEL_LABELS[c]} reminders`}
                  value={ch.level}
                  disabled={needsPhone ? (l) => l !== "off" : undefined}
                  onChange={(l) => change((cur, at) => setChannelLevel(cur, c, l, at))}
                />
                {needsPhone && (
                  <p className="text-sm text-muted">
                    Texts need a mobile number.{" "}
                    <button type="button" className="cursor-pointer font-medium text-accent underline underline-offset-2" onClick={openProfile}>
                      Add one in Profile
                    </button>
                  </p>
                )}
                {ch.level !== "off" && <DayPicker channel={CHANNEL_LABELS[c]} days={ch.days} onToggle={(d) => change((cur, at) => toggleDay(cur, c, d, at))} />}
              </fieldset>
            );
          })}
        </div>
      </Section>

      <Section id={`${id}-when`} title="When">
        <div className="grid gap-1">
          <label htmlFor={`${id}-time`} className="label">
            Reminder time
          </label>
          <input
            id={`${id}-time`}
            type="time"
            className="field field-date max-w-40"
            value={s.time}
            onChange={(e) => e.target.value && change((cur, at) => ({ ...cur, time: e.target.value, timeAt: at }))}
          />
          <p className="text-sm text-muted">
            In {zone ? zoneCity(zone) : "your"} time.{" "}
            <button type="button" className="cursor-pointer font-medium text-accent underline underline-offset-2" onClick={openProfile}>
              Change time zone
            </button>
          </p>
        </div>

        {topic.evening && (
        <div className="grid gap-2">
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              className="size-5 accent-accent"
              checked={s.evening.on}
              onChange={(e) => {
                const on = e.target.checked;
                change((cur, at) => ({ ...cur, evening: { ...cur.evening, on, at } }));
              }}
            />
            <span className="grid">
              <span className="font-medium">Evening nudge</span>
              <span className="text-sm text-muted">Same days and channels, only if you haven’t closed out the day.</span>
            </span>
          </label>
          {s.evening.on && (
            <div className="grid gap-1 pl-8">
              <label htmlFor={`${id}-evening`} className="label">
                Nudge time
              </label>
              <input
                id={`${id}-evening`}
                type="time"
                className="field field-date max-w-40"
                value={s.evening.time}
                onChange={(e) => e.target.value && change((cur, at) => ({ ...cur, evening: { ...cur.evening, time: e.target.value, at } }))}
              />
            </div>
          )}
        </div>
        )}

        <div className="grid gap-1">
          <label htmlFor={`${id}-pause`} className="label">
            Pause until
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id={`${id}-pause`}
              type="date"
              className="field field-date max-w-48"
              min={today ? addDays(today, 1) : now ? dayKey(now) : undefined}
              value={s.pauseUntil ?? ""}
              aria-describedby={`${id}-pause-hint`}
              onChange={(e) => {
                const v = e.target.value;
                change((cur) => setPause(cur, v || null));
              }}
            />
            {s.pauseUntil && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => change((cur) => setPause(cur, null))}
              >
                Resume now
              </button>
            )}
          </div>
          <p id={`${id}-pause-hint`} className="text-sm text-muted">
            Reminders start again by themselves on that day.
          </p>
        </div>
      </Section>

      <section className="grid gap-1 rounded-xl border border-line p-3" aria-labelledby={`${id}-sum`}>
        <h4 id={`${id}-sum`} className="label">
          In short
        </h4>
        <p aria-live="polite">{describeReminders(s, today ?? undefined, topic.words)}</p>
      </section>
    </div>
  );
}
