"use client";

import { NotifyOption } from "@/components/notifications/NotifyOption";
import { BIRTHDAY_NOTIFY_KEY, readBirthdayNotify, type BirthdayNotify } from "@/lib/birthdayModel";
import { updateStored, useStored } from "@/lib/store";

const set = (patch: Partial<BirthdayNotify["favourites"]>) =>
  updateStored<BirthdayNotify>(BIRTHDAY_NOTIFY_KEY, (cur) => {
    const c = readBirthdayNotify(cur);
    return { ...c, favourites: { ...c.favourites, ...patch } };
  });

/** Birthdays' Notifications section: favourites only, off by default (synced `notifications.birthdays`). */
export function BirthdayNotifications() {
  const [raw] = useStored<BirthdayNotify>(BIRTHDAY_NOTIFY_KEY);
  const s = readBirthdayNotify(raw);
  return (
    <NotifyOption
      testId="birthdays-favourites"
      label="Notify me on favourites' birthdays"
      help="From 8 a.m. in your time zone on the day (or when you first open LifeHQ that day), a banner at the top of your dashboard and a note in Notifications. Only people you've starred. Closing the banner hides it on every device."
      on={s.favourites.on}
      push={s.favourites.push}
      onChange={(on) => set({ on })}
      onPush={(push) => set({ push })}
    />
  );
}
