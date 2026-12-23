"use client";

import { useRef, useState } from "react";
import { useTileSummary, WidgetSettingsButton } from "@/components/dashboard/WidgetSettingsButton";
import { CheckIcon, FlexIcon, ListIcon, MoonIcon, PlusIcon, SearchIcon, StarIcon } from "@/components/icons";
import { GymAnswer } from "@/components/fitness/GymAnswer";
import { SlidePanel, type SubView } from "@/components/SlidePanel";
import { Toast } from "@/components/Toast";
import { dailyPick, equipmentLabel, mainMuscle, type Exercise } from "@/lib/exerciseMap";
import { useExercises, useFitnessSettings, useGym, useLogs, useRecordKinds, useSaved } from "@/lib/fitness";
import { detailFor, kindFor, shortDay } from "@/lib/fitnessModel";
import { ANSWER_LABELS, answerOn, everAnswered, goalLine, gymWeek, inProgress, type Answer, type GymDay } from "@/lib/gymModel";
import { lastLogOf, latestPrLog, PR_LABELS, prsOf, recordValue, workoutLine, workoutOf, type Log } from "@/lib/logModel";
import { useNow } from "@/lib/useNow";
import { deviceDay } from "./checkin/useCheckins";
import { ExerciseDetail } from "./fitness/ExerciseDetail";
import { ExerciseLibrary, NO_FILTERS, type LibraryFilters } from "./fitness/ExerciseLibrary";
import { FitnessScene } from "./fitness/FitnessScene";
import { LogForm, type LogInput } from "./fitness/LogForm";
import { LogPicker } from "./fitness/LogPicker";
import { LogsView } from "./fitness/LogsView";
import { WorkoutSummary } from "./fitness/WorkoutSummary";

/** What the panel shows first: the library, Log workout, or Logs. */
type Root = "library" | "log" | "logs";
type Level = { kind: "exercise"; id: string } | { kind: "log"; id: string } | { kind: "edit"; log: string } | { kind: "summary"; date: string } | { kind: "week" };
const ROOT_TITLES: Record<Root, string> = { library: "Exercises", log: "Log workout", logs: "Logs" };
/** The time of a tap (only ever called from event handlers). */
const tapTime = () => Date.now();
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
 * Fitness: "Gym today?" (Went / Going / Rest), this week's gym days vs. a weekly goal, an exercise of the
 * day, the card's buttons (Log workout, Saved, Logs, Browse), then today's workout so far or the latest
 * PR. One SlidePanel holds the library, Log workout and Logs, with an exercise, its log form, a workout's
 * summary and "This week" as levels. Empty (the full scene) only until the first gym answer or log.
 */
export function FitnessWidget() {
  const now = useNow();
  const today = now ? deviceDay(now) : "";
  const gym = useGym();
  const { settings } = useFitnessSettings();
  const { list, byId, failed } = useExercises();
  const saved = useSaved();
  const kinds = useRecordKinds();
  const logs = useLogs();
  const [open, setOpen] = useState(false);
  const [root, setRoot] = useState<Root>("library");
  const [stack, setStack] = useState<Level[]>([]);
  const [filters, setFilters] = useState<LibraryFilters>(NO_FILTERS);
  const [toast, setToast] = useState<ToastState>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const week = today ? gymWeek(gym.raw, today) : null;
  const answer = today ? answerOn(gym.raw, today) : undefined;
  const hour = now?.getHours() ?? 12;
  const pick = list && today ? dailyPick(list, today) : null;
  const prs = prsOf(logs.list);
  const latest = latestPrLog(logs.list);
  const latestEx = latest ? byId.get(latest.ex) : undefined;
  const latestKind = latest ? prs.get(latest.id)?.[0] : undefined;
  const workout = today ? workoutOf(logs.list, today) : null;
  const going = workout ? inProgress(gym.raw, today, workout.end) : false;
  const empty = !everAnswered(gym.raw) && !logs.list.length;
  const { unit, distance: du } = settings;
  useTileSummary(week ? goalLine(week.count, settings.goal) : null);
  // Saved ids whose exercise is in the data (once it has loaded).
  const savedCount = list ? [...saved.ids].filter((id) => byId.has(id)).length : saved.ids.size;

  const kindOf = (e: Exercise) => kindFor(kinds.raw, e.id, e.kind);
  const logsOf = (id: string) => logs.list.filter((l) => l.ex === id);
  const nameOf = (id: string) => byId.get(id)?.name ?? "Exercise";

  function openPanel(opener: HTMLElement, r: Root, levels: Level[] = []) {
    openerRef.current = opener;
    setRoot(r);
    setStack(levels);
    setOpen(true);
  }
  const pop = () => setStack((s) => s.slice(0, -1));
  const say = (message: string, undo?: () => void) => setToast({ id: `${tapTime()}`, message, undo });
  /** After a day loses a log: if none are left, Went goes back to what it was (unless I tapped it). */
  const afterRemoval = (date: string, without: string) => {
    if (!logs.list.some((l) => l.date === date && l.id !== without)) gym.unlogged(date);
  };

  function saveNew(e: Exercise, v: LogInput) {
    const time = tapTime();
    if (v.kind !== kindOf(e)) kinds.set(e.id, v.kind);
    const id = logs.add({ ex: e.id, kind: v.kind, date: v.date, time, sets: v.sets, ...(v.note ? { note: v.note } : {}) });
    gym.logged(v.date);
    const mine = prsOf([...logs.list, { id, ex: e.id, kind: v.kind, date: v.date, time, sets: v.sets, at: time, created: time }]).get(id);
    pop();
    say(mine ? `Logged ${e.name} · New PR: ${PR_LABELS[mine[0]].toLowerCase()}` : `Logged ${e.name}`);
  }

  function saveEdit(l: Log, v: LogInput) {
    const { id, ...before } = l;
    logs.edit(id, { kind: v.kind, sets: v.sets, date: v.date, note: v.note ?? "" });
    if (v.date !== l.date) {
      gym.logged(v.date);
      afterRemoval(l.date, id);
    }
    pop();
    say("Log updated", () => logs.restore(id, before));
  }

  function remove(l: Log) {
    const { id, ...before } = l;
    logs.remove(id);
    afterRemoval(l.date, id);
    say(`Deleted ${nameOf(l.ex)}, ${shortDay(l.date, today)}`, () => {
      logs.restore(id, before);
      gym.logged(l.date);
    });
  }

  const sub: SubView[] = [];
  for (const l of stack) {
    if (l.kind === "week") {
      if (week) sub.push({ key: "week", title: "This week", content: <WeekView days={week.days} onSet={gym.set} /> });
      continue;
    }
    if (l.kind === "summary") {
      const w = workoutOf(logs.list, l.date);
      if (!w) break;
      sub.push({
        key: `summary:${l.date}`,
        title: "Workout done",
        content: <WorkoutSummary workout={w} prs={prs} byId={byId} unit={unit} distanceUnit={du} onDone={() => setOpen(false)} />,
      });
      continue;
    }
    if (l.kind === "edit") {
      const entry = logs.list.find((x) => x.id === l.log);
      const e = entry && byId.get(entry.ex);
      if (!entry || !e) break;
      sub.push({
        key: `edit:${entry.id}`,
        title: `Edit ${e.name}`,
        content: (
          <LogForm
            exercise={e}
            kind={entry.kind}
            detail={detailFor(kinds.raw, e.id, settings.detail)}
            unit={unit}
            distanceUnit={du}
            rest={settings.rest}
            today={today}
            last={null}
            entry={entry}
            onDetail={(d) => kinds.setDetail(e.id, d)}
            onSave={(v) => saveEdit(entry, v)}
          />
        ),
      });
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
            distanceUnit={du}
            today={today}
            saved={saved.ids.has(e.id)}
            logs={logsOf(e.id)}
            onToggleSaved={() => saved.set(e.id, !saved.ids.has(e.id))}
            onLog={() => setStack((s) => [...s, { kind: "log", id: e.id }])}
            onEdit={(entry) => setStack((s) => [...s, { kind: "edit", log: entry.id }])}
            onDelete={remove}
          />
        ),
      });
    } else {
      sub.push({
        key: `log:${e.id}`,
        title: e.name,
        content: (
          <LogForm
            exercise={e}
            kind={kindOf(e)}
            detail={detailFor(kinds.raw, e.id, settings.detail)}
            unit={unit}
            distanceUnit={du}
            rest={settings.rest}
            today={today}
            last={lastLogOf(logs.list, e.id)}
            onDetail={(d) => kinds.setDetail(e.id, d)}
            onSave={(v) => saveNew(e, v)}
          />
        ),
      });
    }
  }

  const rootView =
    root === "log" ? (
      <LogPicker
        list={list}
        byId={byId}
        saved={saved.ids}
        logs={logs.list}
        workout={workout}
        unit={unit}
        distanceUnit={du}
        today={today}
        onPick={(e) => setStack([{ kind: "log", id: e.id }])}
        onFinish={() => {
          gym.finish(today);
          setStack([{ kind: "summary", date: today }]);
        }}
      />
    ) : root === "logs" ? (
      <LogsView
        logs={logs.list}
        byId={byId}
        answers={(d) => answerOn(gym.raw, d)}
        unit={unit}
        distanceUnit={du}
        today={today}
        onOpen={(e) => setStack([{ kind: "exercise", id: e.id }])}
        onEdit={(l) => setStack([{ kind: "edit", log: l.id }])}
        onDelete={remove}
      />
    ) : (
      <ExerciseLibrary list={list} failed={failed} saved={saved.ids} logged={logs.logged} filters={filters} onFilters={setFilters} onOpen={(e) => setStack([{ kind: "exercise", id: e.id }])} />
    );

  const panel = now && (
    <SlidePanel
      open={open}
      onClose={() => {
        setOpen(false);
        setStack([]);
      }}
      title={ROOT_TITLES[root]}
      closeLabel={`Close ${ROOT_TITLES[root].toLowerCase()}`}
      returnFocusRef={openerRef}
      size="md"
      sub={sub.length ? sub : null}
      onBack={pop}
    >
      {rootView}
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

  // The card's buttons, in every state (empty included): Log workout, Saved · N (when anything is saved),
  // Logs (with any log) and Browse exercises. One row when they fit; a narrow card wraps them.
  const buttons = (
    <div className="flex flex-wrap items-center gap-2 @xl:gap-1.5" data-fitness-buttons>
      <button type="button" className="btn btn-primary inline-flex min-h-11 items-center gap-1.5 font-medium @xl:px-3" aria-haspopup="dialog" data-log-workout onClick={(e) => openPanel(e.currentTarget, "log")}>
        <PlusIcon width={18} height={18} /> Log workout
      </button>
      {savedCount > 0 && (
        <button
          type="button"
          className="btn inline-flex min-h-11 items-center gap-1.5 font-medium @xl:px-3"
          aria-haspopup="dialog"
          data-saved-count={savedCount}
          onClick={(e) => {
            setFilters({ ...NO_FILTERS, saved: true });
            openPanel(e.currentTarget, "library");
          }}
        >
          <StarIcon width={18} height={18} fill="currentColor" /> Saved<span className="sr-only"> exercises</span> · {savedCount}
        </button>
      )}
      {logs.list.length > 0 && (
        <button type="button" className="btn inline-flex min-h-11 items-center gap-1.5 font-medium @xl:px-3" aria-haspopup="dialog" data-logs-button onClick={(e) => openPanel(e.currentTarget, "logs")}>
          <ListIcon width={18} height={18} /> Logs
        </button>
      )}
      <button
        type="button"
        className="btn inline-flex min-h-11 items-center gap-1.5 font-medium @xl:px-3"
        aria-haspopup="dialog"
        data-browse
        onClick={(e) => {
          // Saved · N turns the Saved filter on; Browse is the whole library again.
          setFilters((f) => (f.saved ? { ...f, saved: false } : f));
          openPanel(e.currentTarget, "library");
        }}
      >
        <SearchIcon width={18} height={18} /> Browse exercises
      </button>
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
          <p className="max-w-[36ch] text-[15px] text-muted">Answer &ldquo;Gym today?&rdquo; to fill in the week, or log a workout.</p>
          {today && (
            <div className="w-full max-w-sm">
              <GymAnswer answer={answer} hour={hour} onAnswer={(a) => gym.set(today, a)} compact />
            </div>
          )}
          <div className="mt-1">{buttons}</div>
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
      {/* From a 36rem card (50% and up on a wide screen): tighter spacing, and the question and the week share a line. */}
      <div className="relative flex min-w-0 flex-1 flex-col gap-4 p-5 @xl:gap-3 @xl:px-4 @xl:pt-4 @xl:pb-4">
        <div className="grid gap-4 @xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] @xl:items-center @xl:gap-4" data-gym-row>
          {today && <GymAnswer answer={answer} hour={hour} onAnswer={(a) => gym.set(today, a)} />}
          {week && <GymWeek days={week.days} count={week.count} goal={settings.goal} onEdit={(el) => openPanel(el, "library", [{ kind: "week" }])} />}
        </div>

        {pick ? (
          <button
            type="button"
            className="grid min-h-11 w-full cursor-pointer gap-0.5 rounded-xl bg-sunk px-3 py-2.5 text-left @xl:py-2 transition-colors hover:bg-ink/[0.06] focus-visible:outline-2 focus-visible:outline-accent"
            aria-haspopup="dialog"
            data-daily={pick.id}
            onClick={(ev) => openPanel(ev.currentTarget, "library", [{ kind: "exercise", id: pick.id }])}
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

        {buttons}

        {workout && going ? (
          <button
            type="button"
            className="-mx-1 -mt-1 flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-1 text-left hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent"
            aria-haspopup="dialog"
            data-workout-line
            onClick={(ev) => openPanel(ev.currentTarget, "log")}
          >
            <span className="size-2.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
            <span className="min-w-0 text-sm">
              <span className="font-semibold">Today&apos;s workout:</span> {workoutLine(workout)}
            </span>
          </button>
        ) : latest && latestEx && latestKind ? (
          <button
            type="button"
            className="-mx-1 -mt-1 flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-1 text-left hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent"
            aria-haspopup="dialog"
            data-latest-pr={latest.id}
            onClick={(ev) => openPanel(ev.currentTarget, "library", [{ kind: "exercise", id: latestEx.id }])}
          >
            <FlexIcon width={20} height={20} className="shrink-0 text-sun" aria-hidden="true" />
            <span className="min-w-0 text-sm">
              <span className="font-semibold">New PR:</span> {latestEx.name}, {recordValue(latestKind, latest, unit, du)}, {shortDay(latest.date, today)}
            </span>
          </button>
        ) : (
          <p className="text-sm text-muted">No PRs yet. Log a workout and they show up here.</p>
        )}
      </div>
      {panel}
      {toastEl}
    </div>
  );
}
