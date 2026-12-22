"use client";

import { FlexIcon } from "@/components/icons";
import type { Exercise } from "@/lib/exerciseMap";
import type { DistanceUnit, Unit } from "@/lib/fitnessModel";
import { formatLog, PR_LABELS, recordValue, type PrKind, type Workout } from "@/lib/logModel";

/** "Finish workout": exercises, sets, total time, and the new PRs. */
export function WorkoutSummary({
  workout: w,
  prs,
  byId,
  unit,
  distanceUnit: du,
  onDone,
}: {
  workout: Workout;
  prs: Map<string, PrKind[]>;
  byId: Map<string, Exercise>;
  unit: Unit;
  distanceUnit: DistanceUnit;
  onDone: () => void;
}) {
  const newPrs = w.logs.flatMap((l) => (prs.get(l.id) ?? []).map((k) => ({ l, k })));
  const stats: [string, string][] = [
    [String(w.exercises), w.exercises === 1 ? "exercise" : "exercises"],
    [String(w.sets), w.sets === 1 ? "set" : "sets"],
    [w.minutes >= 1 ? `${w.minutes}` : "<1", w.minutes === 1 ? "minute" : "minutes"],
  ];
  return (
    <div className="grid gap-5 px-2 pb-6" data-summary>
      <p className="font-display text-2xl font-bold">Nice work.</p>
      <div className="grid grid-cols-3 gap-2">
        {stats.map(([v, l]) => (
          <div key={l} className="grid gap-0.5 rounded-xl bg-sunk p-3">
            <span className="font-display text-[28px] leading-8 font-bold">{v}</span>
            <span className="text-sm text-muted">{l}</span>
          </div>
        ))}
      </div>
      {newPrs.length > 0 && (
        <section className="grid gap-2" aria-label="New PRs" data-summary-prs>
          <h3 className="flex items-center gap-2 font-display text-base font-bold">
            <FlexIcon width={20} height={20} className="text-sun" aria-hidden="true" /> New PR{newPrs.length === 1 ? "" : "s"}
          </h3>
          <ul className="grid gap-1">
            {newPrs.map(({ l, k }) => (
              <li key={`${l.id}:${k}`} className="text-[15px]">
                <span className="font-medium">{byId.get(l.ex)?.name ?? "Exercise"}</span>: {PR_LABELS[k].toLowerCase()}, {recordValue(k, l, unit, du)}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="grid gap-1" aria-label="Exercises">
        <h3 className="label">Exercises</h3>
        <ul className="grid gap-1 text-[15px]">
          {w.logs.map((l) => (
            <li key={l.id}>
              <span className="font-medium">{byId.get(l.ex)?.name ?? "Exercise"}</span> <span className="text-muted">· {formatLog(l.kind, l.sets, unit, du)}</span>
            </li>
          ))}
        </ul>
      </section>
      <button type="button" className="btn btn-primary min-h-12" onClick={onDone} data-summary-done>
        Done
      </button>
    </div>
  );
}
