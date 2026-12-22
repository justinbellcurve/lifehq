"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CloseIcon, PlusIcon, TimerIcon } from "@/components/icons";
import { RECORD_KIND_LABELS, RECORD_KINDS, type Exercise, type RecordKind } from "@/lib/exerciseMap";
import { formatTime, parseTime, shortDay, toKg, weightNumber, type Detail, type DistanceUnit, type Unit } from "@/lib/fitnessModel";
import { cleanSets, formatLog, formatPace, fromKm, fromSimple, nextSet, paceOf, prefill, snapWeight, toKm, toSimple, weightStep, type Log, type LogSet } from "@/lib/logModel";
import { NumField, Stepper } from "./Stepper";

export interface LogInput {
  kind: RecordKind;
  sets: LogSet[];
  date: string;
  note?: string;
}

const clockText = (sec: number) => formatTime(sec).replace(/ s$/, "");
const parseNum = (s: string) => {
  const n = Number(s.replace(",", "."));
  return s.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
};
const parseInt0 = (s: string) => {
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

/** A gentle two-note chime and a short buzz where the device has one: the rest is over. */
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      const ctx = new Ctx();
      [660, 880].forEach((f, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = f;
        const t = ctx.currentTime + i * 0.18;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.15, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        o.connect(g).connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.4);
      });
      setTimeout(() => void ctx.close(), 1000);
    }
  } catch {
    // No sound: the countdown still shows it's over.
  }
  navigator.vibrate?.(200);
}

/** The rest timer after a set (detailed mode, when the setting is on): a countdown, Skip, then a chime. */
function RestTimer({ seconds, startedAt, onDone }: { seconds: number; startedAt: number; onDone: () => void }) {
  const [now, setNow] = useState(startedAt);
  const left = Math.max(0, Math.ceil((startedAt + seconds * 1000 - now) / 1000));
  useEffect(() => {
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= startedAt + seconds * 1000) {
        clearInterval(t);
        chime();
        onDone();
      }
    }, 250);
    return () => clearInterval(t);
  }, [startedAt, seconds, onDone]);
  return (
    <div className="sticky top-0 z-10 flex items-center gap-3 rounded-xl border border-accent bg-surface p-3" role="timer" aria-label="Rest" data-rest-timer>
      <TimerIcon className="shrink-0 text-accent" aria-hidden="true" />
      <div className="grid min-w-0 flex-1 gap-1.5">
        <span className="font-display text-2xl font-bold tabular-nums" aria-hidden="true">
          Rest {clockText(left || 0) || "0"}
        </span>
        <span className="h-1.5 overflow-hidden rounded-full bg-sunk" aria-hidden="true">
          <span className="block h-full bg-accent transition-[width] duration-200 ease-linear motion-reduce:transition-none" style={{ width: `${(left / seconds) * 100}%` }} />
        </span>
      </div>
      <button type="button" className="btn min-h-12" onClick={onDone}>
        Skip
      </button>
    </div>
  );
}

/**
 * Log an exercise (or edit a log). Simple: one line, sets × reps at weight, sets × reps, or a time, with
 * 48px steppers; detailed: set by set, each new row copied from the one before, warm-up flags, distance
 * and pace for cardio, a note, and the optional rest timer. Everything starts from my last log of the
 * exercise, so most logs are one tap on Save. Switching modes never loses data: simple is identical sets.
 */
export function LogForm({
  exercise,
  kind: startKind,
  detail: startDetail,
  unit,
  distanceUnit: du,
  rest,
  today,
  last,
  entry,
  onDetail,
  onSave,
}: {
  exercise: Exercise;
  kind: RecordKind;
  detail: Detail;
  unit: Unit;
  distanceUnit: DistanceUnit;
  /** Rest timer after each set (seconds; 0 = off). */
  rest: number;
  today: string;
  last: Log | null;
  entry?: Log;
  onDetail: (d: Detail) => void;
  onSave: (v: LogInput) => void;
}) {
  const id = useId();
  const [kind, setKind] = useState<RecordKind>(entry?.kind ?? startKind);
  const [sets, setSets] = useState<LogSet[]>(() => (entry ? entry.sets.map((s) => ({ ...s })) : prefill(last, startKind)));
  const uniform = toSimple(sets) !== null;
  const [mode, setMode] = useState<Detail>(uniform ? startDetail : "detailed");
  const [note, setNote] = useState(entry?.note ?? "");
  const [date, setDate] = useState(entry?.date ?? today);
  const [error, setError] = useState<string | null>(null);
  const [restAt, setRestAt] = useState<number | null>(null);
  const endRest = useCallback(() => setRestAt(null), []);
  const saveRef = useRef<HTMLButtonElement>(null);
  const cardio = exercise.category === "cardio" && kind === "time";
  const simple = mode === "simple" && uniform;

  const wFmt = (kg: number) => weightNumber(kg, unit);
  const wParse = (s: string) => {
    const n = parseNum(s);
    return n === undefined ? undefined : toKg(n, unit);
  };
  const wStep = (kg: number | undefined, dir: 1 | -1) => (kg === undefined ? (dir > 0 ? weightStep(unit) * 4 : 0) : Math.max(0, snapWeight(kg + dir * weightStep(unit), unit)));
  const nStep = (n: number | undefined, dir: 1 | -1) => Math.max(0, (n ?? 0) + dir);
  const tStep = (sec: number | undefined, dir: 1 | -1) => Math.max(0, (sec ?? 0) + dir * (cardio ? 60 : 15));
  const dFmt = (km: number) => String(Math.round(fromKm(km, du) * 100) / 100);
  const dParse = (s: string) => {
    const n = parseNum(s);
    return n === undefined ? undefined : toKm(n, du);
  };

  /** Simple mode edits every set at once (they're identical). */
  const setAll = (patch: LogSet) => setSets((ss) => ss.map((s) => ({ ...s, ...patch })));
  const setCount = (n: number | undefined) => setSets((ss) => fromSimple(Math.max(1, n ?? 1), ss[0] ?? {}));
  const setRow = (i: number, patch: LogSet) => setSets((ss) => ss.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const addRow = () => {
    setSets((ss) => [...ss, nextSet(ss)]);
    if (rest > 0) setRestAt(Date.now());
  };

  function save() {
    const clean = cleanSets(kind, sets);
    if (!clean) {
      setError(kind === "weight" ? "Fill in the weight and reps for every set." : kind === "reps" ? "Fill in the reps for every set." : "Fill in a time for every set, like 1:30.");
      return;
    }
    if (date > today) {
      setError("Pick today or an earlier day.");
      return;
    }
    setError(null);
    onSave({ kind, sets: clean, date, ...(note.trim() ? { note: note.trim() } : {}) });
  }

  const s0 = sets[0] ?? {};
  const pace = cardio && simple ? paceOf(s0, du) : null;

  return (
    <div className="grid gap-5 px-2 pb-24" data-log-form={exercise.id}>
      {restAt !== null && <RestTimer seconds={rest} startedAt={restAt} onDone={endRest} />}
      {!entry && (
        <p className="text-sm text-muted" data-last>
          {last ? `Last time (${shortDay(last.date, today)}): ${formatLog(last.kind, last.sets, unit, du)}` : "First time logging this one. Start light."}
        </p>
      )}

      <div role="radiogroup" aria-label="Logging detail" className="grid grid-cols-2 gap-1 rounded-xl bg-sunk p-1">
        {(["simple", "detailed"] as Detail[]).map((d) => (
          <label
            key={d}
            className="relative grid min-h-12 cursor-pointer place-items-center rounded-lg text-[15px] font-semibold text-muted has-checked:bg-accent has-checked:text-accent-ink has-disabled:cursor-not-allowed has-disabled:opacity-50 has-focus-visible:outline-2 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              name={`${id}-mode`}
              className="sr-only"
              checked={(simple ? "simple" : "detailed") === d}
              disabled={d === "simple" && !uniform}
              onChange={() => {
                setMode(d);
                onDetail(d);
              }}
              data-mode={d}
            />
            {d === "simple" ? "Simple" : "Detailed"}
          </label>
        ))}
      </div>
      {!uniform && <p className="-mt-3 text-sm text-muted">These sets differ, so they show set by set.</p>}

      {simple ? (
        <div className="grid gap-4" data-simple>
          <div className={`grid gap-4 ${kind === "time" ? "" : "grid-cols-2"}`}>
            <Stepper id={`${id}-sets`} label="Sets" value={sets.length} onValue={setCount} step={nStep} min={1} format={String} parse={parseInt0} />
            {kind !== "time" && <Stepper id={`${id}-reps`} label="Reps" value={s0.reps} onValue={(reps) => setAll({ reps })} step={nStep} min={1} format={String} parse={parseInt0} />}
          </div>
          {kind === "weight" && <Stepper id={`${id}-kg`} label="Weight" unit={unit} value={s0.kg} onValue={(kg) => setAll({ kg })} step={wStep} format={wFmt} parse={wParse} inputMode="decimal" />}
          {kind === "time" && <Stepper id={`${id}-sec`} label="Time (min:sec)" value={s0.sec} onValue={(sec) => setAll({ sec })} step={tStep} min={1} format={clockText} parse={(t) => parseTime(t) ?? undefined} />}
          {s0.km !== undefined && cardio && (
            <p className="text-sm text-muted">
              Also {dFmt(s0.km)} {du}
              {pace ? ` · ${formatPace(pace, du)}` : ""} (change it in Detailed)
            </p>
          )}
        </div>
      ) : (
        <div className="grid gap-3" data-detailed>
          <ol className="grid gap-2">
            {sets.map((s, i) => (
              <li key={i} className="grid gap-2 rounded-xl bg-sunk p-2.5" data-set={i}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">
                    Set {i + 1}
                    {s.warmup ? <span className="ml-2 rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-muted">Warm-up</span> : null}
                  </span>
                  <span className="flex items-center gap-1">
                    <label className="flex min-h-12 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm">
                      <input type="checkbox" className="size-5 accent-accent" checked={!!s.warmup} onChange={(e) => setRow(i, { warmup: e.target.checked })} data-warmup={i} />
                      Warm-up
                    </label>
                    {sets.length > 1 && (
                      <button type="button" className="icon-btn size-12" aria-label={`Remove set ${i + 1}`} onClick={() => setSets((ss) => ss.filter((_, j) => j !== i))}>
                        <CloseIcon width={18} height={18} />
                      </button>
                    )}
                  </span>
                </div>
                {kind === "time" ? (
                  <div className={`grid gap-2 ${cardio ? "grid-cols-2" : ""}`}>
                    <label className="grid min-w-0 gap-1">
                      <span className="label">Time</span>
                      <NumField value={s.sec} format={clockText} parse={(t) => parseTime(t) ?? undefined} onValue={(sec) => setRow(i, { sec })} inputMode="numeric" placeholder="1:30" data-field="sec" />
                    </label>
                    {cardio && (
                      <label className="grid min-w-0 gap-1">
                        <span className="label">Distance ({du}, optional)</span>
                        <NumField value={s.km} format={dFmt} parse={dParse} onValue={(km) => setRow(i, { km })} inputMode="decimal" data-field="km" />
                      </label>
                    )}
                    {cardio && paceOf(s, du) !== null && (
                      <p className="col-span-2 text-sm text-muted" data-pace>
                        Pace {formatPace(paceOf(s, du)!, du)}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className={`grid gap-2 ${kind === "weight" ? "grid-cols-2" : ""}`}>
                    {kind === "weight" && (
                      <label className="grid min-w-0 gap-1">
                        <span className="label">Weight ({unit})</span>
                        <NumField value={s.kg} format={wFmt} parse={wParse} onValue={(kg) => setRow(i, { kg })} inputMode="decimal" data-field="kg" />
                      </label>
                    )}
                    <label className="grid min-w-0 gap-1">
                      <span className="label">Reps</span>
                      <NumField value={s.reps} format={String} parse={parseInt0} onValue={(reps) => setRow(i, { reps })} inputMode="numeric" data-field="reps" />
                    </label>
                  </div>
                )}
              </li>
            ))}
          </ol>
          <button type="button" className="btn inline-flex min-h-12 items-center justify-center gap-1.5 font-semibold" onClick={addRow} data-add-set>
            <PlusIcon width={18} height={18} /> Set
          </button>
          <label className="grid gap-1">
            <span className="label">Note (optional)</span>
            <textarea className="field resize-none" rows={2} maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} data-note />
          </label>
        </div>
      )}

      <details className="group rounded-xl border border-line px-3">
        <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium">More: record type and date</summary>
        <div className="grid gap-3 pb-3">
          <label className="grid gap-1">
            <span className="label">Record type</span>
            <select
              className="field min-h-12"
              value={kind}
              onChange={(e) => {
                const k = e.target.value as RecordKind;
                setKind(k);
                setSets(prefill(last, k));
              }}
            >
              {RECORD_KINDS.map((k) => (
                <option key={k} value={k}>
                  {RECORD_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="label">Date</span>
            <input type="date" className="field field-date min-h-12" max={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} data-date />
          </label>
          {simple && (
            <label className="grid gap-1">
              <span className="label">Note (optional)</span>
              <textarea className="field resize-none" rows={2} maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          )}
        </div>
      </details>

      <div className="sticky bottom-0 -mx-2 grid gap-2 border-t border-line bg-bg px-2 pt-3 pb-3">
        {error && (
          <p role="alert" className="text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <button ref={saveRef} type="button" className="btn btn-primary min-h-12 text-[17px] font-semibold" onClick={save} data-log-save>
          {entry ? "Save changes" : "Save"}
        </button>
      </div>
    </div>
  );
}
