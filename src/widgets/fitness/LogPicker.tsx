"use client";

import { useId, useState } from "react";
import { ChevronRightIcon, StarIcon } from "@/components/icons";
import { filterExercises, mainMuscle, equipmentLabel, type Exercise } from "@/lib/exerciseMap";
import { shortDay, type DistanceUnit, type Unit } from "@/lib/fitnessModel";
import { formatLog, lastLogOf, recentExercises, workoutLine, type Log, type Workout } from "@/lib/logModel";

/**
 * "Log workout": today's workout so far (with Finish workout), then Saved exercises, Recent ones, and a
 * search of the whole library. Tapping one opens its log, prefilled from last time.
 */
export function LogPicker({
  list,
  byId,
  saved,
  logs,
  workout,
  unit,
  distanceUnit: du,
  today,
  onPick,
  onFinish,
}: {
  list: Exercise[] | null;
  byId: Map<string, Exercise>;
  saved: ReadonlySet<string>;
  logs: Log[];
  workout: Workout | null;
  unit: Unit;
  distanceUnit: DistanceUnit;
  today: string;
  onPick: (e: Exercise) => void;
  onFinish: () => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const savedList = [...saved].map((x) => byId.get(x)).filter((e): e is Exercise => !!e).sort((a, b) => a.name.localeCompare(b.name));
  const recent = recentExercises(logs)
    .map((x) => byId.get(x))
    .filter((e): e is Exercise => !!e);
  const found = query.trim() && list ? filterExercises(list, { query, group: null, equipment: null, saved: null, mine: null }).slice(0, 30) : [];

  const row = (e: Exercise, where: string) => {
    const last = lastLogOf(logs, e.id);
    return (
      <li key={`${where}:${e.id}`}>
        <button type="button" className="menu-row min-h-14" onClick={() => onPick(e)} data-pick={e.id}>
          <span className="grid min-w-0 flex-1">
            <span className="font-medium break-words">{e.name}</span>
            <span className="text-sm text-muted">{last ? `Last: ${formatLog(last.kind, last.sets, unit, du)} · ${shortDay(last.date, today)}` : `${mainMuscle(e)} · ${equipmentLabel(e)}`}</span>
          </span>
          <ChevronRightIcon width={18} height={18} className="shrink-0 text-muted" />
        </button>
      </li>
    );
  };

  return (
    <div className="grid gap-5 px-2 pb-6" data-log-picker>
      {workout && (
        <section className="grid gap-2 rounded-xl bg-sunk p-3" aria-labelledby={`${id}-today`} data-today-workout>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id={`${id}-today`} className="font-display text-base font-bold">
              Today: {workoutLine(workout)}
            </h3>
            <button type="button" className="btn btn-primary min-h-12" onClick={onFinish} data-finish>
              Finish workout
            </button>
          </div>
          <ul className="grid gap-1 text-sm">
            {workout.logs.map((l) => (
              <li key={l.id}>
                <span className="font-medium">{byId.get(l.ex)?.name ?? "Exercise"}</span> <span className="text-muted">· {formatLog(l.kind, l.sets, unit, du)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="grid gap-1">
        <label htmlFor={`${id}-q`} className="sr-only">
          Search exercises
        </label>
        <input id={`${id}-q`} type="search" className="field min-h-12" placeholder="Search all exercises" value={query} onChange={(e) => setQuery(e.target.value)} data-pick-search />
      </div>
      {query.trim() ? (
        <section aria-label="Search results">
          {found.length ? <ul className="grid gap-1">{found.map((e) => row(e, "q"))}</ul> : <p className="px-2 text-muted">{list ? "No exercises match." : "Loading exercises…"}</p>}
        </section>
      ) : (
        <>
          <section className="grid gap-1" aria-labelledby={`${id}-saved`}>
            <h3 id={`${id}-saved`} className="label flex items-center gap-1.5">
              <StarIcon width={14} height={14} fill="currentColor" aria-hidden="true" /> Saved
            </h3>
            {savedList.length ? <ul className="grid gap-1">{savedList.map((e) => row(e, "s"))}</ul> : <p className="px-2 text-sm text-muted">Save exercises from the library to find them here first.</p>}
          </section>
          {recent.length > 0 && (
            <section className="grid gap-1" aria-labelledby={`${id}-recent`}>
              <h3 id={`${id}-recent`} className="label">
                Recent
              </h3>
              <ul className="grid gap-1">{recent.map((e) => row(e, "r"))}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
