"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { RECORD_KIND_LABELS, RECORD_KINDS, type RecordKind } from "@/lib/exerciseMap";
import { cleanValues, formatTime, parseTime, toKg, weightNumber, type PrEntry, type PrValues, type Unit } from "@/lib/fitnessModel";

export interface PrInput extends PrValues {
  date: string;
  note?: string;
}

/**
 * Log or edit a personal record: the type (from the exercise's data, changeable), then weight and
 * reps, reps, or a time; the date (today by default, never ahead) and an optional note. Errors show
 * inline and focus moves to the first. Editing a weight you didn't touch keeps the exact stored kg.
 */
export function PrForm({
  kind: initialKind,
  unit,
  today,
  entry,
  onSave,
}: {
  kind: RecordKind;
  unit: Unit;
  today: string;
  entry?: PrEntry;
  onSave: (v: PrInput) => void;
}) {
  const id = useId();
  const startWeight = entry?.kg !== undefined ? weightNumber(entry.kg, unit) : "";
  const [kind, setKind] = useState<RecordKind>(entry?.kind ?? initialKind);
  const [weight, setWeight] = useState(startWeight);
  const [reps, setReps] = useState(entry?.reps !== undefined ? String(entry.reps) : "");
  const [time, setTime] = useState(entry?.sec !== undefined ? formatTime(entry.sec).replace(/ s$/, "") : "");
  const [date, setDate] = useState(entry?.date ?? today);
  const [note, setNote] = useState(entry?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLFormElement>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const w = Number(weight.replace(",", "."));
    const r = Number(reps);
    const sec = parseTime(time);
    if (kind === "weight" && !(w > 0 && w < 2000)) errs.weight = `Enter the weight in ${unit}.`;
    if (kind !== "time" && !(Number.isInteger(r) && r > 0 && r < 10000)) errs.reps = "Enter the number of reps.";
    if (kind === "time" && !sec) errs.time = "Enter a time like 1:30 or 90 (seconds).";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errs.date = "Pick a date.";
    else if (date > today) errs.date = "Pick today or an earlier day.";
    setErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus();
      return;
    }
    // An untouched weight keeps its exact kg (the display is rounded).
    const kg = entry?.kg !== undefined && weight === startWeight ? entry.kg : toKg(w, unit);
    const values = cleanValues({ kind, kg, reps: r, sec: sec ?? undefined });
    if (!values) return;
    onSave({ ...values, date, ...(note.trim() ? { note: note.trim() } : {}) });
  }

  const err = (k: string) =>
    errors[k] ? (
      <p id={`${id}-${k}-err`} className="text-sm text-danger">
        {errors[k]}
      </p>
    ) : null;
  const described = (k: string) => (errors[k] ? { "aria-invalid": true, "aria-describedby": `${id}-${k}-err` } : {});

  return (
    <form ref={formRef} className="grid gap-4 px-2 pt-1" onSubmit={submit} noValidate data-pr-form>
      <fieldset className="grid gap-2">
        <legend className="label mb-2">Record type</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {RECORD_KINDS.map((k) => (
            <label
              key={k}
              className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-line bg-sunk px-2 text-center text-sm has-checked:border-accent has-checked:bg-accent has-checked:font-semibold has-checked:text-accent-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
            >
              <input type="radio" name={`${id}-kind`} value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              {RECORD_KIND_LABELS[k]}
            </label>
          ))}
        </div>
      </fieldset>

      {kind === "time" ? (
        <div className="grid gap-1">
          <label htmlFor={`${id}-time`} className="label">
            Time (min:sec)
          </label>
          <input id={`${id}-time`} data-field="time" className="field min-h-11" inputMode="numeric" placeholder="1:30" value={time} onChange={(e) => setTime(e.target.value)} {...described("time")} />
          {err("time")}
        </div>
      ) : (
        <div className={`grid gap-3 ${kind === "weight" ? "grid-cols-2" : ""}`}>
          {kind === "weight" && (
            <div className="grid min-w-0 content-start gap-1">
              <label htmlFor={`${id}-w`} className="label">
                Weight ({unit})
              </label>
              <input id={`${id}-w`} data-field="weight" className="field min-h-11" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} {...described("weight")} />
              {err("weight")}
            </div>
          )}
          <div className="grid min-w-0 content-start gap-1">
            <label htmlFor={`${id}-r`} className="label">
              Reps
            </label>
            <input id={`${id}-r`} data-field="reps" className="field min-h-11" inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} {...described("reps")} />
            {err("reps")}
          </div>
        </div>
      )}

      <div className="grid gap-1">
        <label htmlFor={`${id}-d`} className="label">
          Date
        </label>
        <input id={`${id}-d`} data-field="date" type="date" className="field field-date min-h-11" max={today} value={date} onChange={(e) => setDate(e.target.value)} {...described("date")} />
        {err("date")}
      </div>

      <div className="grid gap-1">
        <label htmlFor={`${id}-n`} className="label">
          Note (optional)
        </label>
        <input id={`${id}-n`} className="field min-h-11" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      <button type="submit" className="btn btn-primary min-h-11">
        {entry ? "Save changes" : "Save PR"}
      </button>
    </form>
  );
}
