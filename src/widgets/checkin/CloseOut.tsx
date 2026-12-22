"use client";

import { useId } from "react";
import { recap, type Day, type EveningInput } from "@/lib/checkinModel";
import { PriorityToggle, Scale } from "./parts";
import { useDraft } from "./useCheckins";

const fromEvening = (d: Day | null): EveningInput => {
  const e = d?.evening;
  return e ? { mood: e.mood, energy: e.energy, line: e.line, gotDone: e.gotDone } : {};
};

/**
 * Close out a day: its priorities (ticks save right away), mood, energy, one line, all optional
 * (gym days are answered on the Fitness card).
 * Unsaved answers stay on this device (if the page is closed) until "Save and finish".
 */
export function CloseOut({
  date,
  day,
  onTick,
  onSave,
}: {
  date: string;
  day: Day | null;
  onTick: (id: string, done: boolean) => void;
  onSave: (input: EveningInput) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useDraft(date, "evening");
  const v = draft ?? fromEvening(day);
  const edit = (patch: Partial<EveningInput>) => setDraft({ ...v, ...patch });
  const priorities = day?.legacy ? [] : (day?.morning?.priorities ?? []);
  const summary = priorities.length ? recap({ date, morning: day?.morning }) : null;

  return (
    <form
      className="grid gap-6 px-2 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(v);
        setDraft(undefined);
      }}
    >
      {summary && <p className="text-[15px] text-muted">{summary}</p>}
      {priorities.length > 0 ? (
        <div role="group" aria-label="Priorities" className="grid gap-2">
          {priorities.map((p) => (
            <PriorityToggle key={p.id} text={p.text} done={!!p.done?.done} onToggle={() => onTick(p.id, !p.done?.done)} />
          ))}
        </div>
      ) : (
        <div className="grid gap-2">
          <label htmlFor={`${id}-got`} className="label">
            What did you get done? (optional)
          </label>
          <textarea id={`${id}-got`} rows={2} className="field resize-none" value={v.gotDone ?? ""} onChange={(e) => edit({ gotDone: e.target.value })} />
        </div>
      )}
      <Scale label="Mood" low="Rough" high="Great" value={v.mood} onChange={(mood) => edit({ mood })} />
      <Scale label="Energy" low="Drained" high="Full" value={v.energy} onChange={(energy) => edit({ energy })} />
      <div className="grid gap-2">
        <label htmlFor={`${id}-line`} className="label">
          One line about today
        </label>
        <textarea
          id={`${id}-line`}
          rows={3}
          className="field resize-none"
          placeholder="A win, a worry, anything"
          value={v.line ?? ""}
          onChange={(e) => edit({ line: e.target.value })}
        />
      </div>
      <button type="submit" className="btn btn-primary min-h-11">
        Save and finish
      </button>
    </form>
  );
}
