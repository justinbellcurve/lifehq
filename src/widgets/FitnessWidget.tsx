"use client";

import { useRef, useState } from "react";
import { useTileSummary, WidgetSettingsButton } from "@/components/dashboard/WidgetSettingsButton";
import { CheckIcon, FlexIcon, MoonIcon, SearchIcon, StarIcon } from "@/components/icons";
import { GymAnswer } from "@/components/fitness/GymAnswer";
import { SlidePanel, type SubView } from "@/components/SlidePanel";
import { Toast } from "@/components/Toast";
import { dailyPick, equipmentLabel, mainMuscle, type Exercise } from "@/lib/exerciseMap";
import { useExercises, useFitnessSettings, useGym, usePrs, useRecordKinds, useSaved } from "@/lib/fitness";
import { formatValues, kindFor, latestPr, prIds, shortDay, spokenValues, type PrEntry } from "@/lib/fitnessModel";
import { ANSWER_LABELS, answerOn, everAnswered, goalLine, gymWeek, type Answer, type GymDay } from "@/lib/gymModel";
import { useNow } from "@/lib/useNow";
import { deviceDay } from "./checkin/useCheckins";
import { ExerciseDetail } from "./fitness/ExerciseDetail";
import { ExerciseLibrary, NO_FILTERS, type LibraryFilters } from "./fitness/ExerciseLibrary";
import { FitnessScene } from "./fitness/FitnessScene";
import { PrForm, type PrInput } from "./fitness/PrForm";

type Entry = PrEntry & { id: string };
type Level = { kind: "exercise"; id: string } | { kind: "log"; id: string } | { kind: "edit"; id: string; entry: string } | { kind: "week" };
type ToastState = { id: string; message: string; undo?: () => void } | null;

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const dayName = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** The 128px band of the scene with the title and the pencil on it (the card is a bleed widget). */
function Header() {
  return (
    <div className="relative flex h-32 shrink-0 items-start justify-between px-5 pt-[18px]">
      <h2 className="font-display text-lg font-bold">Fitness</h2>
      <WidgetSettingsButton />
    </div>
  );
}

const ANSWER_WORDS: Record<Answer, string> = { went: "went to the gym", going: "going later", rest: "rest day" };
function dayLabel(d: GymDay) {
  const what = d.answer ? ANSWER_WORDS[d.answer] : d.future ? "still to come" : "no answer";
  return `${d.today ? "Today" : dayName(d.date)}: ${what}`;
}

/** One day's mark: Went filled with a tick, Rest a moon, Going (today only) a dashed accent ring, no answer an empty ring. */
function DayMark({ d }: { d: GymDay }) {
  if (d.answer === "went")
    return (
      <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-accent text-accent-ink" data-mark="went">
        <CheckIcon width={14} height={14} strokeWidth={2.5} />
      </span>
    );
  if (d.answer === "rest")
    return (
      <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-sunk text-muted" data-mark="rest">
        <MoonIcon width={12} height={12} />
      </span>
    );
  if (d.answer === "going") return <span aria-hidden="true" className="size-6 rounded-full border-2 border-dashed border-accent" data-mark="going" />;
  return <span aria-hidden="true" className={`size-6 rounded-full border-2 ${d.future ? "border-dashed border-line" : "border-line"}`} data-mark="none" />;
}

/**
 * Monday to Sunday with each day's answer, today underlined, and the week against the goal. The whole
 * strip is one button (a big target at any width): it opens "This week", where past days can be changed.
 */
function GymWeek({ days, count, goal, onEdit }: { days: GymDay[]; count: number; goal: number; onEdit: (el: HTMLElement) => void }) {
  return (
    <div className="grid gap-2" data-gym-week>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="label">This week</span>
        <span className="text-[13px] font-semibold" data-visits>
          {goalLine(count, goal)}
        </span>
      </div>
      <button
        type="button"
        className="-mx-1 cursor-pointer rounded-xl px-1 py-1 hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent"
        aria-haspopup="dialog"
        aria-label={`This week: ${days.map(dayLabel).join(", ")}. Change days`}
        onClick={(e) => onEdit(e.currentTarget)}
        data-week-edit
      >
        <span className="flex justify-between gap-0.5" aria-hidden="true">
          {days.map((d, i) => (
            <span key={d.date} className="flex flex-col items-center gap-1" data-day={d.date} data-answer={d.answer ?? "none"} data-today={d.today || undefined}>
              <DayMark d={d} />
              <span className={`text-xs ${d.today ? "font-semibold text-ink" : "text-muted"}`}>{LETTERS[i]}</span>
              <span className={`h-[3px] w-4 rounded-sm ${d.today ? "bg-accent" : ""}`} />
            </span>
          ))}
        </span>
      </button>
    </div>
  );
}

/** "This week": each day so far with Went / Rest (and Going today); pressing the chosen one again clears it. */
function WeekView({ days, onSet }: { days: GymDay[]; onSet: (date: string, a: Answer | undefined) => void }) {
  return (
    <div className="grid gap-4 px-2 pb-6" data-week-view>
      <p className="text-sm text-muted">Change any day so far. Rest days are days off on purpose; they never count against you.</p>
      <ul className="grid gap-3">
        {days
          .filter((d) => !d.future)
          .map((d) => (
            <li key={d.date} className="grid gap-1.5" data-week-day={d.date}>
              <span className="font-medium">{d.today ? `Today, ${dayName(d.date)}` : dayName(d.date)}</span>
              <div role="group" aria-label={d.today ? "Today" : dayName(d.date)} className={`grid max-w-md gap-1.5 ${d.today ? "grid-cols-3" : "grid-cols-2"}`}>
                {(d.today ? (["went", "going", "rest"] as Answer[]) : (["went", "rest"] as Answer[])).map((a) => (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={d.answer === a}
                    className="min-h-12 cursor-pointer rounded-xl border border-line bg-sunk px-3 text-[16px] font-semibold aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    onClick={() => onSet(d.date, d.answer === a ? undefined : a)}
                    data-gym={a}
                  >
                    {ANSWER_LABELS[a]}
                  </button>
                ))}
              </div>
            </li>
          ))}
      </ul>
    </div>
  );
}

/**
 * Fitness: "Gym today?" (Went / Going / Rest), this week's gym days vs. a weekly goal, an exercise of
 * the day, the latest personal record, and the exercise library (SlidePanel) with each exercise's body
 * map, steps and PRs. Empty (the full scene) only until the first gym answer or PR.
 */
export function FitnessWidget() {
  const now = useNow();
  const today = now ? deviceDay(now) : "";
  const gym = useGym();
  const { settings } = useFitnessSettings();
  const { list, byId, failed } = useExercises();
  const saved = useSaved();
  const kinds = useRecordKinds();
  const prs = usePrs();
  const [open, setOpen] = useState(false);
  const [stack, setStack] = useState<Level[]>([]);
  const [filters, setFilters] = useState<LibraryFilters>(NO_FILTERS);
  const [toast, setToast] = useState<ToastState>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const week = today ? gymWeek(gym.raw, today) : null;
  const answer = today ? answerOn(gym.raw, today) : undefined;
  const hour = now?.getHours() ?? 12;
  const pick = list && today ? dailyPick(list, today) : null;
  const latest = latestPr(prs.list);
  const latestEx = latest ? byId.get(latest.ex) : undefined;
  const empty = !everAnswered(gym.raw) && !prs.list.length;
  const unit = settings.unit;
  useTileSummary(week ? goalLine(week.count, settings.goal) : null);
  // Saved ids whose exercise is in the data (once it has loaded).
  const savedCount = list ? [...saved.ids].filter((id) => byId.has(id)).length : saved.ids.size;

  const kindOf = (e: Exercise) => kindFor(kinds.raw, e.id, e.kind);
  const recordsOf = (id: string) => prs.list.filter((r) => r.ex === id);

  function openPanel(opener: HTMLElement, levels: Level[] = []) {
    openerRef.current = opener;
    setStack(levels);
    setOpen(true);
  }
  const pop = () => setStack((s) => s.slice(0, -1));
  const say = (message: string, undo?: () => void) => setToast({ id: `${Date.now()}`, message, undo });

  function saveLog(e: Exercise, v: PrInput) {
    const before = recordsOf(e.id);
    const at = Date.now();
    const isPr = prIds([...before, { ...v, ex: e.id, id: "new", at, created: at }]).has("new");
    if (v.kind !== kindOf(e)) kinds.set(e.id, v.kind);
    prs.add({ ...v, ex: e.id });
    pop();
    say(isPr ? `New PR: ${formatValues(v, unit)}` : `Logged ${formatValues(v, unit)}`);
  }

  function saveEdit(entry: Entry, v: PrInput) {
    const { id, ...before } = entry;
    prs.edit(id, { ...v, note: v.note ?? "" });
    pop();
    say("PR updated", () => prs.restore(id, before));
  }

  function remove(entry: Entry) {
    const { id, ...before } = entry;
    prs.remove(id);
    say(`Deleted ${formatValues(entry, unit)}`, () => prs.restore(id, before));
  }

  const sub: SubView[] = [];
  for (const l of stack) {
    if (l.kind === "week") {
      if (week) sub.push({ key: "week", title: "This week", content: <WeekView days={week.days} onSet={gym.set} /> });
      continue;
    }
    const e = byId.get(l.id);
    if (!e) break;
    if (l.kind === "exercise") {
      sub.push({
        key: `ex:${e.id}`,
        title: e.name,
        content: (
          <ExerciseDetail
            exercise={e}
            kind={kindOf(e)}
            unit={unit}
            today={today}
            saved={saved.ids.has(e.id)}
            records={recordsOf(e.id)}
            onToggleSaved={() => saved.set(e.id, !saved.ids.has(e.id))}
            onLog={() => setStack((s) => [...s, { kind: "log", id: e.id }])}
            onEdit={(entry) => setStack((s) => [...s, { kind: "edit", id: e.id, entry: entry.id }])}
            onDelete={remove}
          />
        ),
      });
    } else if (l.kind === "log") {
      sub.push({ key: `log:${e.id}`, title: "Log a PR", content: <PrForm kind={kindOf(e)} unit={unit} today={today} onSave={(v) => saveLog(e, v)} /> });
    } else {
      const entry = prs.list.find((r) => r.id === l.entry);
      if (!entry) break;
      sub.push({ key: `edit:${entry.id}`, title: "Edit PR", content: <PrForm kind={entry.kind} unit={unit} today={today} entry={entry} onSave={(v) => saveEdit(entry, v)} /> });
    }
  }

  const panel = now && (
    <SlidePanel
      open={open}
      onClose={() => {
        setOpen(false);
        setStack([]);
      }}
      title="Exercises"
      closeLabel="Close exercises"
      returnFocusRef={openerRef}
      size="md"
      sub={sub.length ? sub : null}
      onBack={pop}
    >
      <ExerciseLibrary
        list={list}
        failed={failed}
        saved={saved.ids}
        withPrs={prs.withPrs}
        filters={filters}
        onFilters={setFilters}
        onOpen={(e) => setStack([{ kind: "exercise", id: e.id }])}
      />
    </SlidePanel>
  );
  const toastEl = toast && (
    <Toast
      id={toast.id}
      message={toast.message}
      actionLabel={toast.undo ? "Undo" : undefined}
      onAction={toast.undo}
      onDismiss={() => setToast(null)}
    />
  );
  const browse = (primary: boolean) => (
    <button
      type="button"
      className={`btn ${primary ? "btn-primary" : ""} inline-flex min-h-11 items-center gap-1.5 font-medium`}
      aria-haspopup="dialog"
      data-browse
      onClick={(e) => {
        // Saved · N turns the Saved filter on; Browse is the whole library again.
        setFilters((f) => (f.saved ? { ...f, saved: false } : f));
        openPanel(e.currentTarget);
      }}
    >
      <SearchIcon width={18} height={18} /> Browse exercises
    </button>
  );

  // The card's buttons, in every state (empty included): Browse, and Saved · N when anything is saved.
  // One line when both fit; a narrow card wraps them, one under the other.
  const buttons = (primary: boolean) => (
    <div className="flex flex-wrap items-center gap-2">
      {browse(primary)}
      {savedCount > 0 && (
        <button
          type="button"
          className="btn inline-flex min-h-11 items-center gap-1.5 font-medium"
          aria-haspopup="dialog"
          data-saved-count={savedCount}
          onClick={(e) => {
            setFilters({ ...NO_FILTERS, saved: true });
            openPanel(e.currentTarget);
          }}
        >
          <StarIcon width={18} height={18} fill="currentColor" /> Saved<span className="sr-only"> exercises</span> · {savedCount}
        </button>
      )}
    </div>
  );

  if (empty) {
    // The scene fills the card; the text sits on the calm sky, clear of the kit at the bottom.
    return (
      <div className="relative flex min-h-[320px] flex-1 flex-col" data-fitness="empty">
        <FitnessScene />
        <Header />
        <div className="relative flex flex-col items-start gap-2 px-5 pt-3 pb-[124px]">
          <p className="font-display text-[28px] leading-[34px] font-bold tracking-[-0.01em]">Your gym week</p>
          <p className="max-w-[36ch] text-[15px] text-muted">Answer &ldquo;Gym today?&rdquo; to fill in the week, or find an exercise and log a PR.</p>
          {today && (
            <div className="w-full max-w-sm">
              <GymAnswer answer={answer} hour={hour} onAnswer={(a) => gym.set(today, a)} compact />
            </div>
          )}
          <div className="mt-1">{buttons(true)}</div>
        </div>
        {panel}
        {toastEl}
      </div>
    );
  }

  return (
    <div className="relative flex min-w-0 flex-1 flex-col" data-fitness="card">
      <FitnessScene className="absolute inset-x-0 top-0 h-32" />
      <Header />
      <div className="relative flex min-w-0 flex-1 flex-col gap-4 p-5">
        {today && <GymAnswer answer={answer} hour={hour} onAnswer={(a) => gym.set(today, a)} />}
        {week && <GymWeek days={week.days} count={week.count} goal={settings.goal} onEdit={(el) => openPanel(el, [{ kind: "week" }])} />}

        {pick ? (
          <button
            type="button"
            className="grid min-h-11 w-full cursor-pointer gap-0.5 rounded-xl bg-sunk px-3 py-2.5 text-left transition-colors hover:bg-ink/[0.06] focus-visible:outline-2 focus-visible:outline-accent"
            aria-haspopup="dialog"
            data-daily={pick.id}
            onClick={(ev) => openPanel(ev.currentTarget, [{ kind: "exercise", id: pick.id }])}
          >
            <span className="text-[13px] text-muted">Exercise of the day</span>
            <span className="font-medium break-words">{pick.name}</span>
            <span className="text-sm text-muted">
              {[mainMuscle(pick), ...pick.secondary].slice(0, 3).join(", ")} · {equipmentLabel(pick)}
            </span>
          </button>
        ) : failed ? null : (
          <div className="grid gap-2 rounded-xl bg-sunk px-3 py-2.5" aria-busy="true" aria-label="Loading the exercise of the day">
            <span className="h-3 w-28 animate-pulse rounded bg-ink/10" />
            <span className="h-4 w-40 animate-pulse rounded bg-ink/10" />
          </div>
        )}

        {latest && latestEx ? (
          <button
            type="button"
            className="-mx-1 flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-1 text-left hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent"
            aria-haspopup="dialog"
            data-latest-pr={latest.id}
            onClick={(ev) => openPanel(ev.currentTarget, [{ kind: "exercise", id: latestEx.id }])}
          >
            <FlexIcon width={20} height={20} className="shrink-0 text-sun" />
            <span className="min-w-0 text-sm" aria-hidden="true">
              <span className="font-semibold">New PR:</span> {latestEx.name}, {formatValues(latest, unit)}, {shortDay(latest.date, today)}
            </span>
            <span className="sr-only">
              New PR: {latestEx.name}, {spokenValues(latest, unit)}, {shortDay(latest.date, today)}
            </span>
          </button>
        ) : (
          <p className="text-sm text-muted">No PRs yet. Log one from any exercise.</p>
        )}

        {buttons(false)}
      </div>
      {panel}
      {toastEl}
    </div>
  );
}
