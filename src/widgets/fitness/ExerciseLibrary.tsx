"use client";

import { useId, useState } from "react";
import { ScrollRow } from "@/components/ScrollRow";
import { EQUIPMENT, equipmentLabel, filterExercises, LEVEL_LABELS, mainMuscle, MUSCLE_GROUPS, type Equipment, type Exercise, type MuscleGroup } from "@/lib/exerciseMap";

const PAGE = 50;
const CHIP =
  "min-h-11 shrink-0 cursor-pointer rounded-full border border-line px-3.5 text-sm font-medium whitespace-nowrap text-muted aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export interface LibraryFilters {
  query: string;
  group: MuscleGroup | null;
  equipment: Equipment | null;
  saved: boolean;
  mine: boolean;
}
export const NO_FILTERS: LibraryFilters = { query: "", group: null, equipment: null, saved: false, mine: false };

/**
 * The exercise library: search by name, muscle and equipment chips (combined), Saved and Logged, how
 * many match, then the list (name; main muscle, equipment, level), 50 at a time. The filters live in
 * the widget, so they're kept while an exercise is open.
 */
export function ExerciseLibrary({
  list,
  failed,
  saved,
  logged,
  filters: f,
  onFilters,
  onOpen,
}: {
  list: Exercise[] | null;
  failed: boolean;
  saved: ReadonlySet<string>;
  logged: ReadonlySet<string>;
  filters: LibraryFilters;
  onFilters: (f: LibraryFilters) => void;
  onOpen: (e: Exercise, opener: HTMLElement) => void;
}) {
  const id = useId();
  const [shownCount, setShownCount] = useState(PAGE);
  const set = (patch: Partial<LibraryFilters>) => {
    setShownCount(PAGE);
    onFilters({ ...f, ...patch });
  };
  const shown = list ? filterExercises(list, { query: f.query, group: f.group, equipment: f.equipment, saved: f.saved ? saved : null, mine: f.mine ? logged : null }) : [];

  return (
    <div className="grid gap-4 px-2 pt-1" data-library>
      <p className="rounded-xl bg-sunk px-3 py-2 text-sm">Check your form, and start light.</p>
      <div className="grid gap-1">
        <label htmlFor={`${id}-q`} className="sr-only">
          Search exercises
        </label>
        <input id={`${id}-q`} type="search" className="field" placeholder="Search exercises" value={f.query} onChange={(e) => set({ query: e.target.value })} />
      </div>
      <ScrollRow current={f.group} className="-mx-2 flex gap-1.5 px-2" role="group" aria-label="Muscle group">
        {[null, ...MUSCLE_GROUPS].map((g) => (
          <button key={g ?? "all"} type="button" aria-pressed={f.group === g} className={CHIP} onClick={() => set({ group: g })}>
            {g ?? "All muscles"}
          </button>
        ))}
      </ScrollRow>
      <ScrollRow current={f.equipment} className="-mx-2 flex gap-1.5 px-2" role="group" aria-label="Equipment">
        {[null, ...EQUIPMENT].map((q) => (
          <button key={q ?? "any"} type="button" aria-pressed={f.equipment === q} className={CHIP} onClick={() => set({ equipment: q })}>
            {q ?? "Any equipment"}
          </button>
        ))}
      </ScrollRow>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" aria-pressed={f.saved} className={CHIP} onClick={() => set({ saved: !f.saved })}>
          Saved
        </button>
        <button type="button" aria-pressed={f.mine} className={CHIP} onClick={() => set({ mine: !f.mine })}>
          Logged
        </button>
        <p className="ml-auto text-sm text-muted" aria-live="polite" data-match-count>
          {list ? `${shown.length} exercise${shown.length === 1 ? "" : "s"}` : ""}
        </p>
      </div>

      {failed ? (
        <p className="text-muted">Couldn&apos;t load the exercises. Check your connection and open this again.</p>
      ) : !list ? (
        <p className="text-muted" aria-busy="true">
          Loading exercises…
        </p>
      ) : shown.length ? (
        <>
          <ul className="grid divide-y divide-line" aria-label="Exercises">
            {shown.slice(0, shownCount).map((e) => (
              <li key={e.id}>
                <button type="button" className="menu-row -mx-1 w-[calc(100%+0.5rem)]" aria-haspopup="dialog" data-exercise-row={e.id} onClick={(ev) => onOpen(e, ev.currentTarget)}>
                  <span className="grid min-w-0 gap-0.5">
                    <span className="font-medium break-words">{e.name}</span>
                    <span className="text-sm text-muted">
                      {mainMuscle(e)} · {equipmentLabel(e)} · {LEVEL_LABELS[e.level]}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {shown.length > shownCount && (
            <button type="button" className="btn min-h-11" onClick={() => setShownCount((n) => n + PAGE)}>
              Show more ({shown.length - shownCount} left)
            </button>
          )}
        </>
      ) : (
        <p className="py-6 text-center text-muted">
          {f.saved && !saved.size ? "No saved exercises yet. Tap the star on one to save it." : f.mine && !logged.size ? "Nothing logged yet." : "No exercises match."}
        </p>
      )}
      <p className="text-xs text-muted">
        Exercises from{" "}
        <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
          Free Exercise DB
          <span className="sr-only"> (opens in a new tab)</span>
        </a>{" "}
        (public domain).
      </p>
    </div>
  );
}
