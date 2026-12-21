"use client";

import { useId, useRef, useState, type FocusEvent } from "react";
import { useTileAutoCollapse, useTileSummary, WidgetSettingsButton } from "@/components/dashboard/WidgetSettingsButton";
import { useStored } from "@/lib/store";
import { SlidePanel, type SubView } from "@/components/SlidePanel";
import {
  cardPhase,
  carryOver,
  CHECKIN_SETTINGS_KEY,
  checkinAutoCollapse,
  doneCount,
  MAX_PRIORITIES,
  needsFinish,
  progressLine,
  readCheckinSettings,
  recap,
  streak,
  weekNumbers,
  type CheckinSettings,
  type Day,
  type Phase,
} from "@/lib/checkinModel";
import { useNow } from "@/lib/useNow";
import { addDays } from "@/lib/zoneTime";
import { CloseOut } from "./checkin/CloseOut";
import { DayDetail, HistoryList } from "./checkin/History";
import { CheckInScene, dateLabel, PriorityToggle, Suns } from "./checkin/parts";
import { deviceDay, useCheckins, useDraft } from "./checkin/useCheckins";

type Panel = { kind: "close"; date: string } | { kind: "history"; open?: string } | null;

const pad3 = (xs: string[]) => [...xs, "", "", ""].slice(0, MAX_PRIORITIES);
const savedTexts = (d: Day | undefined) => (d?.legacy ? [] : (d?.morning?.priorities.map((p) => p.text) ?? []));

function Header() {
  return (
    <div className="relative flex h-32 items-start justify-between px-5 pt-[18px]">
      <h2 className="font-display text-lg font-bold">Check-in</h2>
      <WidgetSettingsButton />
    </div>
  );
}

/**
 * The daily check-in card: in the morning "What matters today?" (up to three priorities), then those
 * to tick off, "How did it go?" from 5 p.m. and "Close out the day" (a panel), then the day closed with
 * a recap and this week's numbers. The day is this device's (a day ends at 3 a.m.); the card doesn't
 * move on at 5 p.m. or 3 a.m. while someone is typing or has unsaved text.
 */
export function CheckInWidget() {
  const now = useNow();
  const ci = useCheckins();
  const formId = useId();
  const openerRef = useRef<HTMLElement | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [editing, setEditing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [rise, setRise] = useState(false);

  // The clock's day and whether it's evening, held while someone is busy in the card.
  const natural = now ? { date: deviceDay(now), evening: cardPhase(null, now.getHours(), now.getMinutes()) === "evening" } : null;
  const [shown, setShown] = useState(natural);
  const date = shown?.date ?? natural?.date ?? "";
  const [morningDraft, setMorningDraft] = useDraft(date, "morning");
  const today = ci.days[date];
  const unsaved = !!morningDraft && morningDraft.join("\u0000") !== pad3(savedTexts(today)).join("\u0000") && morningDraft.some((t) => t.trim());
  const busy = focused || unsaved;
  if (natural && (!shown || (!busy && (shown.date !== natural.date || shown.evening !== natural.evening)))) {
    setShown(natural);
    if (shown && shown.date !== natural.date) setEditing(false);
  }

  // Phones: the collapsed header's line, and "Collapse after I close out the day" from the data.
  const [settingsRaw] = useStored<CheckinSettings>(CHECKIN_SETTINGS_KEY);
  const clockDay = natural ? ci.days[natural.date] : undefined;
  useTileAutoCollapse(natural ? checkinAutoCollapse(readCheckinSettings(settingsRaw), clockDay) : null);
  const total = clockDay?.morning?.priorities.length ?? 0;
  useTileSummary(
    !natural
      ? null
      : clockDay?.evening
        ? "Day closed"
        : total
          ? `${doneCount(clockDay)} of ${total} done`
          : natural.evening
            ? "Close out the day"
            : "Set today’s priorities",
  );

  if (!now || !shown) {
    return (
      <div className="relative flex min-h-64 flex-1 flex-col">
        <Header />
      </div>
    );
  }

  const yesterday = addDays(date, -1);
  const phase: Phase = today?.evening ? "closed" : shown.evening ? "evening" : today?.morning ? "day" : "morning";
  const texts = morningDraft ?? pad3(savedTexts(today));
  const offers = carryOver(ci.days[yesterday] ?? null, texts);
  const showForm = phase === "morning" || editing;
  const { suns, inARow } = streak(ci.statuses, date);
  const week = weekNumbers(ci.days, date);
  const finishYesterday = phase !== "closed" && needsFinish(ci.days[yesterday] ?? null);
  const n = today?.morning?.priorities.length ?? 0;
  /** The priorities to tick off (day and evening), with "Change priorities" on the progress line. */
  const showToggles = !showForm && phase !== "closed" && n > 0;

  const open = (p: Panel, el: HTMLElement) => {
    openerRef.current = el;
    setPanel(p);
  };
  const onBlur = (e: FocusEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
  };

  const heading = showForm
    ? editing
      ? ["Change today’s priorities", "Up to three. Ticks stay with the ones you keep."]
      : ["What matters today?", "Pick up to three. You’ll come back to them tonight."]
    : phase === "closed"
      ? ["That’s a full day.", recap(today!)]
      : phase === "evening"
        ? ["How did it go?", progressLine(today ?? null)]
        : ["Today’s priorities", `${doneCount(today)} of ${n} done so far.`];

  let sub: SubView | null = null;
  let panelTitle = "Close out the day";
  let panelBody = null;
  if (panel?.kind === "close") {
    panelTitle = panel.date === date ? "Close out the day" : `Close out ${dateLabel(panel.date)}`;
    panelBody = (
      <CloseOut
        date={panel.date}
        day={ci.days[panel.date] ?? null}
        onTick={(id, done) => ci.tick(panel.date, id, done)}
        onSave={(input) => {
          ci.closeOut(panel.date, input);
          if (panel.date === date) setRise(true);
          setPanel(null);
        }}
      />
    );
  } else if (panel?.kind === "history") {
    panelTitle = "History";
    panelBody = <HistoryList days={Object.values(ci.days)} today={date} onOpen={(d) => setPanel({ kind: "history", open: d })} />;
    const d = panel.open;
    if (d) {
      sub =
        d === yesterday
          ? {
              key: `close:${d}`,
              title: `Close out ${dateLabel(d)}`,
              content: (
                <CloseOut
                  date={d}
                  day={ci.days[d] ?? null}
                  onTick={(id, done) => ci.tick(d, id, done)}
                  onSave={(input) => {
                    ci.closeOut(d, input);
                    setPanel({ kind: "history" });
                  }}
                />
              ),
            }
          : { key: `day:${d}`, title: dateLabel(d), content: ci.days[d] ? <DayDetail day={ci.days[d]} /> : null };
    }
  }

  return (
    <div
      // As tall as its content in each state; when a taller neighbour stretches the card, the extra
      // space goes below the footer, never between the sections.
      className="relative flex flex-1 flex-col"
      data-phase={phase}
      // Typing (a text field has focus) holds the card where it is.
      onFocus={(e) => setFocused(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)}
      onBlur={onBlur}
    >
      <CheckInScene phase={phase} rise={rise} />
      <Header />
      <div className="relative grid gap-1 px-5 pt-5">
        <p className="font-display text-[28px] leading-[34px] font-bold tracking-[-0.01em] @sm:text-[32px] @sm:leading-[38px]">{heading[0]}</p>
        {showToggles ? (
          // "Change priorities" shares the progress line instead of a row of its own.
          <div className="flex items-center justify-between gap-3">
            <p className="text-[15px] text-muted">{heading[1]}</p>
            <button type="button" className="btn btn-ghost -my-2 min-h-11 shrink-0 px-2 text-sm" onClick={() => setEditing(true)}>
              Change priorities
            </button>
          </div>
        ) : (
          <p className="text-[15px] text-muted">{heading[1]}</p>
        )}
      </div>

      <div className="relative flex flex-1 flex-col gap-5 p-5">
        {showForm && (
          <form
            id={formId}
            className="grid gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!texts.some((t) => t.trim())) return;
              ci.setPriorities(date, texts);
              setMorningDraft(undefined);
              setEditing(false);
            }}
          >
            <div className="grid gap-2">
              {texts.map((t, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span aria-hidden="true" className="w-6 shrink-0 text-center font-display text-[22px] font-bold text-muted">
                    {i + 1}
                  </span>
                  <input
                    aria-label={`Priority ${i + 1}`}
                    className="field min-h-[46px] min-w-0 flex-1"
                    maxLength={120}
                    placeholder={i === 2 ? "One more thing" : ""}
                    value={t}
                    onChange={(e) => setMorningDraft(texts.map((x, j) => (j === i ? e.target.value : x)))}
                  />
                </div>
              ))}
            </div>
            {offers.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-dashed border-muted/70 py-2 pr-2 pl-3.5">
                <span className="min-w-0 text-[15px]">
                  Left from yesterday: <strong className="font-semibold">{p.text}</strong>
                </span>
                <button
                  type="button"
                  className="btn min-h-11 px-3.5 py-2"
                  disabled={!texts.some((x) => !x.trim())}
                  aria-label={`Add “${p.text}” to today`}
                  onClick={() => {
                    const i = texts.findIndex((x) => !x.trim());
                    if (i >= 0) setMorningDraft(texts.map((x, j) => (j === i ? p.text : x)));
                  }}
                >
                  Add to today
                </button>
              </div>
            ))}
          </form>
        )}

        {showToggles && (
          <div role="group" aria-label="Today’s priorities" className="grid gap-2">
            {today!.morning!.priorities.map((p) => (
              <PriorityToggle key={p.id} text={p.text} done={!!p.done?.done} onToggle={() => ci.tick(date, p.id, !p.done?.done)} />
            ))}
          </div>
        )}

        {phase === "closed" && (
          <section className="grid gap-3" aria-label="This week so far">
            <span className="label">This week so far</span>
            <div className="flex flex-wrap gap-x-3 gap-y-4">
              {[
                [week.set ? `${week.finished} of ${week.set}` : "0", "priorities finished"],
                [String(week.gym), week.gym === 1 ? "gym visit" : "gym visits"],
                [week.mood === null ? "–" : week.mood.toFixed(1), "average mood"],
              ].map(([v, l]) => (
                <div key={l} className="flex flex-[1_1_88px] flex-col gap-1">
                  <span className="font-display text-[28px] leading-8 font-bold">{v}</span>
                  <span className="text-[15px] text-muted">{l}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {finishYesterday && (
          <button
            type="button"
            className="-my-3 inline-flex min-h-11 cursor-pointer items-center self-start text-sm font-medium text-accent underline underline-offset-2"
            onClick={(e) => open({ kind: "close", date: yesterday }, e.currentTarget)}
          >
            Finish yesterday
          </button>
        )}

        <div className="flex flex-col items-stretch gap-x-8 gap-y-5 border-t border-line pt-[18px] @xl:flex-row @xl:items-end @xl:justify-between">
          <div className="@xl:max-w-[440px] @xl:flex-[0_1_440px]">
            <Suns suns={suns} inARow={inARow} />
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {showForm ? (
              <>
                {editing && (
                  <button
                    type="button"
                    className="btn min-h-11"
                    onClick={() => {
                      setEditing(false);
                      setMorningDraft(undefined);
                    }}
                  >
                    Cancel
                  </button>
                )}
                <button type="submit" form={formId} className="btn btn-primary min-h-11" disabled={!texts.some((t) => t.trim())}>
                  {editing ? "Save" : "Set my day"}
                </button>
              </>
            ) : phase === "closed" ? (
              <>
                <button type="button" className="btn min-h-11" onClick={(e) => open({ kind: "close", date }, e.currentTarget)}>
                  Edit
                </button>
                <button type="button" className="btn min-h-11" onClick={(e) => open({ kind: "history" }, e.currentTarget)}>
                  See history
                </button>
              </>
            ) : (
              <button
                type="button"
                className={phase === "evening" ? "btn btn-primary min-h-11" : "btn min-h-11"}
                onClick={(e) => open({ kind: "close", date }, e.currentTarget)}
              >
                Close out the day
              </button>
            )}
          </div>
        </div>
      </div>

      <SlidePanel
        open={!!panel}
        onClose={() => setPanel(null)}
        title={panelTitle}
        closeLabel={`Close ${panelTitle.toLowerCase()}`}
        returnFocusRef={openerRef}
        sub={sub}
        onBack={() => setPanel({ kind: "history" })}
        mainKey={panel?.kind === "close" ? `close:${panel.date}` : "history"}
      >
        {panelBody}
      </SlidePanel>
    </div>
  );
}
