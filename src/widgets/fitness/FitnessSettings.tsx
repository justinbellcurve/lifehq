"use client";

import { useId } from "react";
import { useFitnessSettings } from "@/lib/fitness";
import { REST_TIMES, type Detail, type DistanceUnit, type Unit } from "@/lib/fitnessModel";

const UNITS: [Unit, string][] = [
  ["lb", "Pounds (lb)"],
  ["kg", "Kilograms (kg)"],
];
const DISTANCES: [DistanceUnit, string][] = [
  ["km", "Kilometres (km)"],
  ["mi", "Miles (mi)"],
];
const DETAILS: [Detail, string][] = [
  ["simple", "Simple"],
  ["detailed", "Detailed"],
];
const OPTION =
  "flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-line bg-sunk px-2 text-center text-sm has-checked:border-accent has-checked:bg-accent has-checked:font-semibold has-checked:text-accent-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent";

/** One row of radio options. */
function Choice<T extends string | number>({ name, legend, options, value, onChange, hint, data }: { name: string; legend: string; options: [T, string][]; value: T; onChange: (v: T) => void; hint?: string; data: string }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="label mb-2">{legend}</legend>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map(([v, label]) => (
          <label key={String(v)} className={OPTION}>
            <input type="radio" name={name} value={String(v)} checked={value === v} onChange={() => onChange(v)} className="sr-only" {...{ [`data-${data}`]: String(v) }} />
            {label}
          </label>
        ))}
      </div>
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </fieldset>
  );
}

/**
 * Fitness settings (the pencil): gym days per week (Off or 1–7, default 3), weight (lb) and distance (km)
 * units, logging detail (Simple) and the rest timer (Off). Weights are stored in kg and distances in km,
 * so switching units only changes how they're shown. Synced (`fitness`).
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
      <Choice name={`${id}-unit`} legend="Weight" options={UNITS} value={settings.unit} onChange={(unit) => change({ unit })} data="unit" hint="Weights are kept exactly, so switching never changes them." />
      <Choice name={`${id}-distance`} legend="Distance" options={DISTANCES} value={settings.distance} onChange={(distance) => change({ distance })} data="distance" hint="For cardio distance and pace (min/km or min/mi)." />
      <Choice name={`${id}-detail`} legend="Logging detail" options={DETAILS} value={settings.detail} onChange={(detail) => change({ detail })} data="detail" hint="Simple: one line per exercise. Detailed: set by set, with warm-ups and notes. Each exercise can switch on its own." />
      <Choice
        name={`${id}-rest`}
        legend="Rest timer"
        options={REST_TIMES.map((t) => [t, t ? `${t} s` : "Off"] as [number, string])}
        value={settings.rest}
        onChange={(rest) => change({ rest })}
        data="rest"
        hint="In detailed logging, a countdown after each new set, then a gentle chime (and a buzz where the phone can)."
      />
    </div>
  );
}
