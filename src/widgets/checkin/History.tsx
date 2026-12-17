"use client";

import { CheckIcon, ChevronRightIcon } from "@/components/icons";
import { doneCount, GYM_LABELS, type Day } from "@/lib/checkinModel";
import { dateLabel } from "./parts";

/** "2 of 3 done · Mood 4 · Energy 3 · Gym: went" */
function summary(d: Day): string {
  const parts: string[] = [];
  const n = d.morning?.priorities.length ?? 0;
  if (n) parts.push(d.legacy ? `${n} priorit${n === 1 ? "y" : "ies"}` : `${doneCount(d)} of ${n} done`);
  if (d.evening?.mood) parts.push(`Mood ${d.evening.mood}`);
  if (d.evening?.energy) parts.push(`Energy ${d.evening.energy}`);
  if (d.evening?.gym) parts.push(`Gym: ${GYM_LABELS[d.evening.gym].toLowerCase()}`);
  if (!d.evening) parts.push("Not closed out");
  return parts.join(" · ");
}

/** Past days, newest first. Each opens; only yesterday can still be changed (see the card). */
export function HistoryList({ days, today, onOpen }: { days: Day[]; today: string; onOpen: (date: string) => void }) {
  const past = days.filter((d) => d.date < today).sort((a, b) => (a.date < b.date ? 1 : -1));
  if (!past.length) return <p className="px-2 text-muted">No past days yet. They show here once a day is over.</p>;
  return (
    <ul className="grid gap-1" aria-label="Past days">
      {past.map((d) => (
        <li key={d.date}>
          <button type="button" className="menu-row" onClick={() => onOpen(d.date)}>
            <span className="grid min-w-0 flex-1">
              <span className="font-medium">{dateLabel(d.date)}</span>
              <span className="truncate text-sm text-muted">{summary(d)}</span>
            </span>
            <ChevronRightIcon className="text-muted" width={18} height={18} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** One past day, read only. */
export function DayDetail({ day }: { day: Day }) {
  const e = day.evening;
  const rows: [string, string][] = [];
  if (e?.mood) rows.push(["Mood", `${e.mood} of 5`]);
  if (e?.energy) rows.push(["Energy", `${e.energy} of 5`]);
  if (e?.gym) rows.push(["Gym", GYM_LABELS[e.gym]]);
  return (
    <div className="grid gap-6 px-2 pt-1">
      <section className="grid gap-2" aria-label="Priorities">
        <h4 className="label">Priorities</h4>
        {day.morning?.priorities.length ? (
          <ul className="grid gap-1.5">
            {day.morning.priorities.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-xl bg-sunk px-3.5 py-2.5">
                <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full border-[1.5px] ${p.done?.done ? "border-accent bg-accent text-accent-ink" : "border-muted"}`}>
                  {p.done?.done && <CheckIcon width={16} height={16} strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1">{p.text}</span>
                <span className="text-[13px] text-muted">{day.legacy ? "" : p.done?.done ? "Done" : "Not done"}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">None set.</p>
        )}
        {day.legacy && <p className="text-sm text-muted">Saved before priorities could be ticked off.</p>}
        {e?.gotDone && <p>Got done: {e.gotDone}</p>}
      </section>
      <section className="grid gap-2" aria-label="Evening">
        <h4 className="label">Evening</h4>
        {e ? (
          <>
            {rows.length > 0 && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
                {rows.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            )}
            {e.line && <p className="rounded-xl bg-sunk px-3.5 py-2.5">{e.line}</p>}
            {!rows.length && !e.line && <p className="text-muted">Closed out, nothing else noted.</p>}
          </>
        ) : (
          <p className="text-muted">Not closed out.</p>
        )}
      </section>
    </div>
  );
}
