"use client";

import { FlexIcon, PencilIcon, PlusIcon, StarIcon, TrashIcon } from "@/components/icons";
import { equipmentLabel, LEVEL_LABELS, RECORD_KIND_LABELS, type Exercise, type RecordKind } from "@/lib/exerciseMap";
import { best, formatValues, fromKg, newestFirst, prIds, shortDay, spokenValues, trend, type PrEntry, type Unit } from "@/lib/fitnessModel";
import { BodyMap } from "./BodyMap";

type Entry = PrEntry & { id: string };

/** A small trend line of a record's values, oldest to newest (decorative; the history is the data). */
function Sparkline({ values }: { values: number[] }) {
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

const trendWords = (kind: RecordKind, values: number[], unit: Unit) => {
  const fmt = (v: number) => (kind === "weight" ? `${Math.round(fromKg(v, unit) * 10) / 10} ${unit}` : kind === "reps" ? `${v} reps` : formatValues({ kind: "time", sec: v }, unit));
  return `Trend over ${values.length} entries, from ${fmt(values[0])} to ${fmt(values.at(-1)!)}.`;
};

/**
 * One exercise: save star, what it works (body map), equipment and level, its personal records (the
 * best, a trend from 3 entries, the history newest first with New PR marks; edit, delete) and the
 * numbered steps.
 */
export function ExerciseDetail({
  exercise: e,
  kind,
  unit,
  today,
  saved,
  records,
  onToggleSaved,
  onLog,
  onEdit,
  onDelete,
}: {
  exercise: Exercise;
  kind: RecordKind;
  unit: Unit;
  today: string;
  saved: boolean;
  records: Entry[];
  onToggleSaved: () => void;
  onLog: (opener: HTMLElement) => void;
  onEdit: (entry: Entry, opener: HTMLElement) => void;
  onDelete: (entry: Entry) => void;
}) {
  const top = best(records, kind);
  const values = trend(records, kind);
  const marks = prIds(records);
  const history = newestFirst(records);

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
            Personal records
          </h3>
          <button type="button" className="btn btn-primary inline-flex min-h-11 items-center gap-1.5" aria-haspopup="dialog" data-log-pr onClick={(ev) => onLog(ev.currentTarget)}>
            <PlusIcon width={18} height={18} /> Log a PR
          </button>
        </div>
        {top ? (
          <div className="grid gap-2 rounded-xl bg-sunk p-3" data-best>
            <p className="flex items-center gap-2 text-sm text-muted">
              <FlexIcon width={18} height={18} className="text-sun" /> Best
            </p>
            <p className="font-display text-2xl font-bold">
              <span aria-hidden="true">{formatValues(top, unit)}</span>
              <span className="sr-only">{spokenValues(top, unit)}</span>
            </p>
            <p className="text-sm text-muted">{shortDay(top.date, today)}</p>
            {values && (
              <>
                <Sparkline values={values} />
                <p className="sr-only">{trendWords(kind, values, unit)}</p>
              </>
            )}
          </div>
        ) : (
          <p className="text-muted">{records.length ? `No ${RECORD_KIND_LABELS[kind].toLowerCase()} records yet.` : "No records yet. Log one after your next set."}</p>
        )}
        {history.length > 0 && (
          <ul className="grid divide-y divide-line" aria-label="History, newest first" data-history>
            {history.map((r) => (
              <li key={r.id} className="flex items-center gap-2 py-2" data-entry={r.id}>
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                    <span aria-hidden="true">{formatValues(r, unit)}</span>
                    <span className="sr-only">{spokenValues(r, unit)}</span>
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
                <button type="button" className="icon-btn" aria-label={`Edit ${formatValues(r, unit)}, ${shortDay(r.date, today)}`} aria-haspopup="dialog" onClick={(ev) => onEdit(r, ev.currentTarget)}>
                  <PencilIcon width={18} height={18} />
                </button>
                <button type="button" className="icon-btn" aria-label={`Delete ${formatValues(r, unit)}, ${shortDay(r.date, today)}`} onClick={() => onDelete(r)}>
                  <TrashIcon width={18} height={18} />
                </button>
              </li>
            ))}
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
