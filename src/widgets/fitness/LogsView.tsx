"use client";

import { useId, useState } from "react";
import { ChevronRightIcon, PencilIcon, TrashIcon } from "@/components/icons";
import { ScrollRow } from "@/components/ScrollRow";
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from "@/lib/exerciseMap";
import { foldName } from "@/lib/birthdayModel";
import { shortDay, type DistanceUnit, type Unit } from "@/lib/fitnessModel";
import { ANSWER_LABELS, type Answer } from "@/lib/gymModel";
import { formatLog, loggedDays, PR_LABELS, prsOf, recordsOf, recordValue, workoutLine, workoutOf, type Log } from "@/lib/logModel";

const CHIP =
  "min-h-11 shrink-0 cursor-pointer rounded-full border border-line px-3.5 text-sm font-medium whitespace-nowrap text-muted aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const longDay = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

/**
 * Logs: "By exercise" (each exercise I've logged with its top record; opens its records, trend and
 * history) or "By day" (each workout with its Went / Rest answer, exercises and sets; edit and delete).
 * Search by name and filter by muscle group apply to both.
 */
export function LogsView({
  logs,
  byId,
  answers,
  unit,
  distanceUnit: du,
  today,
  onOpen,
  onEdit,
  onDelete,
}: {
  logs: Log[];
  byId: Map<string, Exercise>;
  answers: (date: string) => Answer | undefined;
  unit: Unit;
  distanceUnit: DistanceUnit;
  today: string;
  onOpen: (e: Exercise) => void;
  onEdit: (log: Log) => void;
  onDelete: (log: Log) => void;
}) {
  const id = useId();
  const [view, setView] = useState<"exercise" | "day">("exercise");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const words = foldName(query).split(" ").filter(Boolean);
  const matches = (ex: string) => {
    const e = byId.get(ex);
    if (!e) return !words.length && !group;
    return words.every((w) => foldName(e.name).includes(w)) && (!group || e.groups.includes(group));
  };
  const shown = logs.filter((l) => matches(l.ex));
  const prs = prsOf(logs);
  const exercises = [...new Set(shown.map((l) => l.ex))]
    .map((x) => byId.get(x))
    .filter((e): e is Exercise => !!e)
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="grid gap-4 px-2 pb-6" data-logs>
      <div role="radiogroup" aria-label="Show logs" className="grid grid-cols-2 gap-1 rounded-xl bg-sunk p-1">
        {(
          [
            ["exercise", "By exercise"],
            ["day", "By day"],
          ] as const
        ).map(([v, label]) => (
          <label key={v} className="grid min-h-11 cursor-pointer place-items-center rounded-lg text-sm font-semibold text-muted has-checked:bg-accent has-checked:text-accent-ink has-focus-visible:outline-2 has-focus-visible:outline-accent">
            <input type="radio" name={`${id}-view`} className="sr-only" checked={view === v} onChange={() => setView(v)} data-logs-view={v} />
            {label}
          </label>
        ))}
      </div>
      <label htmlFor={`${id}-q`} className="sr-only">
        Search logs
      </label>
      <input id={`${id}-q`} type="search" className="field" placeholder="Search by exercise" value={query} onChange={(e) => setQuery(e.target.value)} data-logs-search />
      <ScrollRow current={group} className="-mx-2 flex gap-1.5 px-2" role="group" aria-label="Muscle group">
        {[null, ...MUSCLE_GROUPS].map((g) => (
          <button key={g ?? "all"} type="button" className={CHIP} aria-pressed={group === g} onClick={() => setGroup(g)} data-logs-group={g ?? "all"}>
            {g ?? "All"}
          </button>
        ))}
      </ScrollRow>

      {!shown.length ? (
        <p className="px-2 text-muted">{logs.length ? "No logs match." : "No logs yet. Log a workout and it shows here."}</p>
      ) : view === "exercise" ? (
        <ul className="grid gap-1" aria-label="Exercises logged">
          {exercises.map((e) => {
            const mine = logs.filter((l) => l.ex === e.id);
            const top = recordsOf(mine, e.id).find((r) => r.kind === r.log.kind) ?? recordsOf(mine, e.id)[0];
            return (
              <li key={e.id}>
                <button type="button" className="menu-row" onClick={() => onOpen(e)} data-logs-ex={e.id}>
                  <span className="grid min-w-0 flex-1">
                    <span className="font-medium break-words">{e.name}</span>
                    <span className="text-sm text-muted">
                      {mine.length} log{mine.length === 1 ? "" : "s"}
                      {top ? ` · ${PR_LABELS[top.kind]}: ${recordValue(top.kind, top.log, unit, du)}` : ""}
                    </span>
                  </span>
                  <ChevronRightIcon width={18} height={18} className="shrink-0 text-muted" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="grid gap-5">
          {loggedDays(shown).map((date) => {
            const w = workoutOf(shown, date)!;
            const a = answers(date);
            return (
              <section key={date} className="grid gap-1.5" aria-labelledby={`${id}-${date}`} data-logs-day={date}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id={`${id}-${date}`} className="font-semibold">
                    {date === today ? "Today" : longDay(date)}
                  </h3>
                  {a && a !== "going" && <span className="rounded-full bg-sunk px-2.5 py-0.5 text-xs font-medium">{ANSWER_LABELS[a]}</span>}
                  <span className="text-sm text-muted">{workoutLine(w)}</span>
                </div>
                <ul className="grid divide-y divide-line">
                  {w.logs.map((l) => {
                    const name = byId.get(l.ex)?.name ?? "Exercise";
                    const line = formatLog(l.kind, l.sets, unit, du);
                    return (
                      <li key={l.id} className="flex items-center gap-2 py-1.5" data-log={l.id}>
                        <div className="grid min-w-0 flex-1">
                          <span className="font-medium break-words">
                            {name}
                            {prs.has(l.id) && <span className="ml-2 rounded-full bg-sun-fill/25 px-2 py-0.5 text-xs font-semibold text-ink">New PR</span>}
                          </span>
                          <span className="text-sm text-muted">
                            {line}
                            {l.note ? ` · ${l.note}` : ""}
                          </span>
                        </div>
                        <button type="button" className="icon-btn" aria-label={`Edit ${name}, ${shortDay(l.date, today)}`} aria-haspopup="dialog" onClick={() => onEdit(l)}>
                          <PencilIcon width={18} height={18} />
                        </button>
                        <button type="button" className="icon-btn" aria-label={`Delete ${name}, ${shortDay(l.date, today)}`} onClick={() => onDelete(l)} data-log-delete={l.id}>
                          <TrashIcon width={18} height={18} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
