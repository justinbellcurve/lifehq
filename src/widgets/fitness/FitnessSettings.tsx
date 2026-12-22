"use client";

import { useId } from "react";
import { useFitnessSettings } from "@/lib/fitness";
import type { Unit } from "@/lib/fitnessModel";

const UNITS: [Unit, string][] = [
  ["lb", "Pounds (lb)"],
  ["kg", "Kilograms (kg)"],
];

/**
 * Fitness settings (the pencil): gym days per week (Off or 1–7, default 3) and units (lb by default).
 * Records are stored in kg, so switching units only changes how they're shown. Synced (`fitness`).
 */
export function FitnessSettings() {
  const id = useId();
  const { settings, change } = useFitnessSettings();
  return (
    <div className="grid gap-5">
      <div className="grid gap-1">
        <label htmlFor={`${id}-goal`} className="label">
          Gym days per week
        </label>
        <select id={`${id}-goal`} className="field" value={settings.goal} onChange={(e) => change({ goal: Number(e.target.value) })} data-goal>
          <option value={0}>Off</option>
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <option key={n} value={n}>
              {n} day{n === 1 ? "" : "s"}
            </option>
          ))}
        </select>
        <p className="text-sm text-muted">The card shows how many you&apos;ve been to this week. Rest days never count against you.</p>
      </div>
      <fieldset className="grid gap-2">
        <legend className="label mb-2">Units</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {UNITS.map(([u, label]) => (
            <label
              key={u}
              className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-line bg-sunk px-2 text-sm has-checked:border-accent has-checked:bg-accent has-checked:font-semibold has-checked:text-accent-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
            >
              <input type="radio" name={`${id}-unit`} value={u} checked={settings.unit === u} onChange={() => change({ unit: u })} className="sr-only" data-unit={u} />
              {label}
            </label>
          ))}
        </div>
        <p className="text-sm text-muted">Records are kept exactly, so switching never changes them.</p>
      </fieldset>
    </div>
  );
}
