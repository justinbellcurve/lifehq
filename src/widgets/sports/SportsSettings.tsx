"use client";

import { useId } from "react";
import { readSportsNotify, SPORTS_NOTIFY_KEY, type SportsNotify } from "@/lib/sportsAlerts";
import { updateStored, useStored } from "@/lib/store";

/**
 * My teams' settings (the pencil): game start alerts, on by default. Synced in
 * `notifications.sports`, which the future push job will read too; for now it's the dashboard banner.
 */
export function SportsSettings() {
  const id = useId();
  const [raw] = useStored<SportsNotify>(SPORTS_NOTIFY_KEY);
  const s = readSportsNotify(raw);
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        className="mt-1 size-4 shrink-0 accent-accent"
        checked={s.gameStart.on}
        aria-describedby={`${id}-help`}
        onChange={(e) => {
          const on = e.target.checked;
          updateStored<SportsNotify>(SPORTS_NOTIFY_KEY, (cur) => {
            const c = readSportsNotify(cur);
            return { ...c, gameStart: { ...c.gameStart, on } };
          });
        }}
      />
      <span className="grid gap-0.5">
        <span className="font-medium">Alert me 10 minutes before my favourite teams&apos; games</span>
        <span id={`${id}-help`} className="text-sm text-muted">
          A banner at the top of your dashboard, until 5 minutes after the start. Closing it hides it on every device.
        </span>
      </span>
    </label>
  );
}
