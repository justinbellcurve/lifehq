"use client";

import { FlexIcon, PencilIcon, PlusIcon, StarIcon, TrashIcon } from "@/components/icons";
import { equipmentLabel, LEVEL_LABELS, RECORD_KIND_LABELS, type Exercise, type RecordKind } from "@/lib/exerciseMap";
import { formatValues, fromKg, shortDay, type DistanceUnit, type Unit } from "@/lib/fitnessModel";
import { formatLog, newestFirst, PR_LABELS, prsOf, recordsOf, recordValue, trendOf, type Log } from "@/lib/logModel";
import { BodyMap } from "./BodyMap";

/** A small trend line of each log's best set, oldest to newest (decorative; the history is the data). */
export function Sparkline({ values }: { values: number[] }) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${(28 - ((v - min) / span) * 24).toFixed(2)}`);
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="h-10 w-full" aria-hidden="true" data-trend>
      <polyline points={pts.join(" ")} fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" className="stroke-accent" />
      <circle cx={pts.at(-1)!.split(",")[0]} cy={pts.at(-1)!.split(",")[1]} r="2.5" className="fill-accent" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export const trendWords = (kind: RecordKind, values: number[], unit: Unit) => {
  const fmt = (v: number) => (kind === "weight" ? `${Math.round(fromKg(v, unit) * 10) / 10} ${unit}` : kind === "reps" ? `${v} reps` : formatValues({ kind: "time", sec: v }, unit));
  return `Best set over ${values.length} logs, from ${fmt(values[0])} to ${fmt(values.at(-1)!)}.`;
};

/**
 * One exercise: save star, what it works (body map), equipment and level, its records from my logs (each
 * PR kind with its value and day, a trend of the best set from 3 logs), the history newest first with
 * New PR marks (edit, delete with Undo), Log, and the numbered steps.
 */
export function ExerciseDetail({
  exercise: e,
  kind,
  unit,
  distanceUnit: du,
  today,
  saved,
  logs,
  onToggleSaved,
  onLog,
  onEdit,
  onDelete,
}: {
  exercise: Exercise;
  kind: RecordKind;
  unit: Unit;
  distanceUnit: DistanceUnit;
  today: string;
  saved: boolean;
  /** This exercise's logs. */
  logs: Log[];
  onToggleSaved: () => void;
  onLog: (opener: HTMLElement) => void;
  onEdit: (log: Log, opener: HTMLElement) => void;
  onDelete: (log: Log) => void;
}) {
  const records = recordsOf(logs, e.id);
  const values = trendOf(logs, e.id, kind);
  const marks = prsOf(logs);
  const history = newestFirst(logs);

  return (
    <div className="grid gap-5 px-2 pt-1" data-exercise={e.id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <dl className="grid min-w-0 flex-1 grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted">Equipment</dt>
          <dd>{equipmentLabel(e)}</dd>
          <dt className="text-muted">Level</dt>
          <dd>{LEVEL_LABELS[e.level]}</dd>
          <dt className="text-muted">Records</dt>
          <dd>{RECORD_KIND_LABELS[kind]}</dd>
        </dl>
        <button
          type="button"
          className="btn inline-flex min-h-11 items-center gap-1.5"
          aria-pressed={saved}
          data-save-exercise
          onClick={onToggleSaved}
        >
          <StarIcon width={18} height={18} fill={saved ? "currentColor" : "none"} /> {saved ? "Saved" : "Save"}
        </button>
      </div>

      <BodyMap primary={e.primary} secondary={e.secondary} />

      <section className="grid gap-3" aria-labelledby={`${e.id}-prs`} data-records>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={`${e.id}-prs`} className="font-display text-base font-bold">
            Records
          </h3>
          <button type="button" className="btn btn-primary inline-flex min-h-12 items-center gap-1.5" aria-haspopup="dialog" data-log-pr onClick={(ev) => onLog(ev.currentTarget)}>
            <PlusIcon width={18} height={18} /> Log
          </button>
        </div>
        {records.length ? (
          <div className="grid gap-2 rounded-xl bg-sunk p-3" data-best>
            <ul className="grid gap-2">
              {records.map((r) => (
                <li key={r.kind} className="flex flex-wrap items-baseline justify-between gap-x-3" data-record={r.kind}>
                  <span className="flex items-center gap-2 text-sm text-muted">
                    <FlexIcon width={18} height={18} className="text-sun" aria-hidden="true" /> {PR_LABELS[r.kind]}
                  </span>
                  <span className="font-display text-xl font-bold">
                    {recordValue(r.kind, r.log, unit, du)} <span className="text-sm font-normal text-muted">· {shortDay(r.log.date, today)}</span>
                  </span>
                </li>
              ))}
            </ul>
            {values && (
              <>
                <Sparkline values={values} />
                <p className="sr-only">{trendWords(kind, values, unit)}</p>
              </>
            )}
          </div>
        ) : (
          <p className="text-muted">No logs yet. Log it after your next set.</p>
        )}
        {history.length > 0 && (
          <ul className="grid divide-y divide-line" aria-label="History, newest first" data-history>
            {history.map((r) => {
              const line = formatLog(r.kind, r.sets, unit, du);
              return (
                <li key={r.id} className="flex items-center gap-2 py-2" data-entry={r.id}>
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                      <span>{line}</span>
                      {marks.has(r.id) && (
                        <span className="rounded-full bg-sun-fill/25 px-2 py-0.5 text-xs font-semibold text-ink" data-new-pr>
                          New PR
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-muted">
                      {shortDay(r.date, today)}
                      {r.note ? ` · ${r.note}` : ""}
                    </p>
                  </div>
                  <button type="button" className="icon-btn" aria-label={`Edit ${line}, ${shortDay(r.date, today)}`} aria-haspopup="dialog" onClick={(ev) => onEdit(r, ev.currentTarget)}>
                    <PencilIcon width={18} height={18} />
                  </button>
                  <button type="button" className="icon-btn" aria-label={`Delete ${line}, ${shortDay(r.date, today)}`} onClick={() => onDelete(r)}>
                    <TrashIcon width={18} height={18} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {e.steps.length > 0 && (
        <section className="grid gap-2" aria-labelledby={`${e.id}-steps`}>
          <h3 id={`${e.id}-steps`} className="font-display text-base font-bold">
            How to do it
          </h3>
          <ol className="grid list-decimal gap-2 pl-6 marker:font-semibold marker:text-muted">
            {e.steps.map((s, i) => (
              <li key={i} className="pl-1">
                {s}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
