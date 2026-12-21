"use client";

import { NotifyOption } from "@/components/notifications/NotifyOption";
import { readSportsNotify, SPORTS_NOTIFY_KEY, type SportsNotify } from "@/lib/sportsAlerts";
import { updateStored, useStored } from "@/lib/store";

const set = (patch: Partial<SportsNotify["gameStart"]>) =>
  updateStored<SportsNotify>(SPORTS_NOTIFY_KEY, (cur) => {
    const c = readSportsNotify(cur);
    return { ...c, gameStart: { ...c.gameStart, ...patch } };
  });

/**
 * My teams' notifications (its settings' Notifications section): game start alerts, on by default.
 * Synced in `notifications.sports`, which the future push job will read too; for now it's the
 * dashboard banner and the notification centre.
 */
export function SportsNotifications() {
  const [raw] = useStored<SportsNotify>(SPORTS_NOTIFY_KEY);
  const s = readSportsNotify(raw);
  return (
    <NotifyOption
      testId="sports-game-start"
      label="Alert me 10 minutes before my favourite teams' games"
      help="A banner at the top of your dashboard until 5 minutes after the start, and a note in Notifications. Closing the banner hides it on every device."
      on={s.gameStart.on}
      push={s.gameStart.push}
      onChange={(on) => set({ on })}
      onPush={(push) => set({ push })}
    />
  );
}
