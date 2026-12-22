"use client";

import { DEFAULT_GYM_REMINDERS, GYM_REMINDER_WORDS, GYM_REMINDERS_KEY } from "@/lib/gymModel";
import { ReminderSettings, type ReminderTopic } from "../checkin/ReminderSettings";

const TOPIC: ReminderTopic = { key: GYM_REMINDERS_KEY, defaults: DEFAULT_GYM_REMINDERS, words: GYM_REMINDER_WORDS };

/**
 * Fitness's Notifications section: the gym reminder, with the check-in's levels and channels (synced
 * `notifications.fitness`, all Off by default, 6 p.m. in the profile zone). It fires only when today has
 * no answer by then, or is still Going; until push exists it's a dashboard banner and a notification.
 */
export function GymReminderSettings() {
  return <ReminderSettings topic={TOPIC} />;
}
