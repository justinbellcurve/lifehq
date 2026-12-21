"use client";

import { useId } from "react";
import { CHECKIN_SETTINGS_KEY, readCheckinSettings, type CheckinSettings } from "@/lib/checkinModel";
import { updateStored, useStored } from "@/lib/store";
import { ReminderSettings } from "./ReminderSettings";

/** Check-in's settings (the pencil): collapse after closing out (phones), then reminders. */
export function CheckInSettings() {
  return (
    <div className="grid gap-6">
      <CollapseSetting />
      <ReminderSettings />
    </div>
  );
}

/** "Collapse after I close out the day": synced, on by default; worked out from the data (`checkinAutoCollapse`). */
function CollapseSetting() {
  const id = useId();
  const [raw] = useStored<CheckinSettings>(CHECKIN_SETTINGS_KEY);
  const s = readCheckinSettings(raw);
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3" data-collapse-setting>
      <input
        type="checkbox"
        className="mt-1 size-4 shrink-0 accent-accent"
        checked={s.collapseAfterClose}
        aria-describedby={`${id}-help`}
        onChange={(e) => {
          const on = e.target.checked;
          updateStored<CheckinSettings>(CHECKIN_SETTINGS_KEY, (cur) => ({ ...readCheckinSettings(cur), collapseAfterClose: on }));
        }}
      />
      <span className="grid gap-0.5">
        <span className="font-medium">Collapse after I close out the day</span>
        <span id={`${id}-help`} className="text-sm text-muted">
          On your phone, the card folds down to one line once the day is closed, on any device, and opens again at 3 a.m.
          for the morning.
        </span>
      </span>
    </label>
  );
}
