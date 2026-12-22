"use client";

import { useEffect } from "react";
import { CloseIcon, DumbbellIcon } from "@/components/icons";
import { useGym, useGymMigration, useLogMigration } from "@/lib/fitness";
import {
  answerOn,
  DEFAULT_GYM_REMINDERS,
  dismissGym,
  dueGymReminders,
  GYM_DISMISS_KEY,
  GYM_REMINDERS_KEY,
  gymQuestion,
  gymReminderId,
  readDismissedGym,
} from "@/lib/gymModel";
import { notify } from "@/lib/notify";
import { useTimeZone } from "@/lib/profile";
import { readReminders } from "@/lib/remindersModel";
import { updateStored, useStored } from "@/lib/store";
import { useNow } from "@/lib/useNow";
import { dayIn, instantAt, parseTime } from "@/lib/zoneTime";
import { GymAnswer } from "./GymAnswer";

/**
 * The gym reminder until push exists: when a channel's reminder is due (gymModel.dueGymReminders: a
 * reminder day, past the time in the profile zone, today unanswered or still Going), a banner at the top
 * of the dashboard asks "Gym today?" (or "Did you make it?") with the answers, and it's added to the
 * notification centre once per day (the same id on every device). X closes it on every device (synced
 * `alerts:fitness`). Also runs the one-time moves (old check-in gym answers, hand-entered PRs into logs),
 * so they happen with the Fitness widget hidden too.
 */
export function GymAlert() {
  useGymMigration();
  useLogMigration();
  const now = useNow();
  const tz = useTimeZone();
  const zone = tz.settings?.zone ?? tz.device ?? null;
  const gym = useGym();
  const [rawSettings] = useStored<unknown>(GYM_REMINDERS_KEY);
  const [rawDismissed] = useStored<unknown>(GYM_DISMISS_KEY);
  const settings = readReminders(rawSettings, DEFAULT_GYM_REMINDERS);
  const today = now && zone ? dayIn(now.getTime(), zone) : null;
  const due = now && zone ? dueGymReminders({ settings, zone, nowMs: now.getTime(), gym: gym.raw, sent: {} }) : [];
  const answer = today ? answerOn(gym.raw, today) : undefined;
  // Answered (Went or Rest) or closed: gone. Answering Going keeps it until the evening asks again.
  const show = !!today && due.length > 0 && !readDismissedGym(rawDismissed).dismissed[today];
  const hour = now?.getHours() ?? 12;
  const question = gymQuestion(answer, hour) === "made-it" ? "Did you make it to the gym?" : "Gym today?";

  useEffect(() => {
    if (!show || !today || !zone) return;
    const [h, m] = parseTime(settings.time) ?? [18, 0];
    notify({ id: gymReminderId(today), widget: "fitness", title: "Gym today?", text: "Answer Went, Going or Rest on the Fitness card.", time: instantAt(today, h, zone, m) });
    // Once per day: the id dedupes everywhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, today]);

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {show ? question : ""}
      </p>
      {show && today && (
        <section aria-label="Gym reminder" className="game-alert card flex items-start gap-3 py-2.5 pr-2 pl-4 lg:col-span-12" data-gym-alert>
          <DumbbellIcon className="mt-3 shrink-0 text-accent" aria-hidden="true" />
          <div className="min-w-0 flex-1 py-1">
            <GymAnswer compact answer={answer} hour={hour} onAnswer={(a) => gym.set(today, a)} />
          </div>
          <button type="button" className="icon-btn shrink-0" aria-label="Close gym reminder" onClick={() => updateStored(GYM_DISMISS_KEY, (d) => dismissGym(d, today, Date.now()))}>
            <CloseIcon width={18} height={18} />
          </button>
        </section>
      )}
    </>
  );
}
