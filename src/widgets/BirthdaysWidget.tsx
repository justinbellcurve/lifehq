"use client";

import { useRef, useState } from "react";
import { useTileSummary, WidgetSettingsButton } from "@/components/dashboard/WidgetSettingsButton";
import { MessageIcon, PlusIcon, StarIcon, UploadIcon } from "@/components/icons";
import { CARD_FILL_MAX, CARD_MAX, cardPicks, cardSections, cardTotal, ageOn, relDays, shortDate, todayLine, type Dated } from "@/lib/birthdayModel";
import { useFillCount } from "@/lib/useFillCount";
import { useBirthdayToday, usePeople } from "@/lib/birthdays";
import { BirthdayScene } from "./birthdays/BirthdayScene";
import { BirthdaysPanel, type Level } from "./birthdays/BirthdaysPanel";

/** The 128px band of the scene with the title and the pencil on it (a bleed widget). */
function Header() {
  return (
    <div className="relative flex h-32 shrink-0 flex-wrap content-start items-start justify-between gap-x-2 px-5 pt-[18px]">
      <h2 className="min-w-0 font-display text-lg font-bold">Birthdays</h2>
      <WidgetSettingsButton />
    </div>
  );
}

const Star = () => <StarIcon width={14} height={14} fill="currentColor" className="shrink-0 text-sun" role="img" aria-label="Favourite" />;

/**
 * Birthdays: today's ("Today is Alex's 30th birthday!" with Send them a message), the last 7 days and
 * the next few, from people imported from a .vcf or added by hand. Dates are calendar dates in the
 * profile time zone. "View birthdays" opens everyone (BirthdaysPanel).
 */
export function BirthdaysWidget() {
  const { today } = useBirthdayToday();
  const people = usePeople();
  const [open, setOpen] = useState(false);
  const [stack, setStack] = useState<Level[]>([]);
  const opener = useRef<HTMLElement | null>(null);
  const all = today ? cardSections(people.list, today, CARD_FILL_MAX) : null;
  // CARD_MAX people: today's, one recent, then coming up; a taller row adds more of Coming up (up to
  // CARD_FILL_MAX, never growing the row). "View birthdays" has everyone.
  const { attach: fillRef, style: fillStyle, count: fillCount } = useFillCount({ min: CARD_MAX, max: CARD_FILL_MAX, total: all ? cardTotal(all) : 0, dataKey: `${today}|${people.list.length}` });
  const s = all && cardPicks(all, fillCount);

  const first = all?.today[0] ?? all?.upcoming[0];
  useTileSummary(
    !today ? null : !s?.today.length ? (first ? `${first.person.name} · ${shortDate(first.date)}, ${relDays(first.days)}` : "No birthdays yet") : todayLine(s.today[0].person, today),
  );

  const go = (el: HTMLElement, levels: Level[] = []) => {
    opener.current = el;
    setStack(() => levels);
    setOpen(true);
  };
  const panel = today && (
    <BirthdaysPanel
      open={open}
      stack={stack}
      setStack={setStack}
      onClose={() => {
        setOpen(false);
        setStack(() => []);
      }}
      returnFocusRef={opener}
      today={today}
    />
  );

  if (!people.list.length) {
    return (
      <div className="relative flex min-h-[320px] flex-1 flex-col" data-birthdays="empty">
        <BirthdayScene />
        <Header />
        <div className="relative flex flex-col items-start gap-2 px-5 pt-3 pb-[108px]">
          <p className="font-display text-[28px] leading-[34px] font-bold tracking-[-0.01em]">No birthdays yet</p>
          <p className="max-w-[36ch] text-[15px] text-muted">Import them from your contacts, or add anyone by hand.</p>
          <div className="mt-1 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary inline-flex min-h-11 items-center gap-1.5" aria-haspopup="dialog" onClick={(e) => go(e.currentTarget, [{ kind: "import" }])}>
              <UploadIcon width={18} height={18} /> Import contacts
            </button>
            <button type="button" className="btn inline-flex min-h-11 items-center gap-1.5" aria-haspopup="dialog" onClick={(e) => go(e.currentTarget, [{ kind: "add" }])}>
              <PlusIcon width={18} height={18} /> Add a birthday
            </button>
          </div>
        </div>
        {panel}
      </div>
    );
  }

  const row = (d: Dated) => {
    const age = d.days > 0 ? ageOn(d.person.birthday, d.date) : null;
    return (
      <li key={`${d.person.id}:${d.date}`} data-fill-item>
        <button
          type="button"
          className="-mx-2 grid min-h-11 w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 py-1.5 text-left hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent"
          aria-haspopup="dialog"
          onClick={(e) => go(e.currentTarget, [{ kind: "person", id: d.person.id }])}
          data-birthday-row={d.person.id}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium">{d.person.name}</span>
            {d.person.fav && <Star />}
          </span>
          <span className="text-sm text-muted">
            {shortDate(d.date)} · {relDays(d.days)}
            {age ? ` · turns ${age}` : ""}
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="relative flex min-w-0 flex-1 flex-col" data-birthdays="card">
      <BirthdayScene className="absolute inset-x-0 top-0 h-32" />
      <Header />
      <div className="relative flex min-w-0 flex-1 flex-col gap-4 p-5">
        <div ref={fillRef} style={fillStyle} className="flex min-h-0 flex-col gap-4" data-fill-list>
        {s?.today.map((d) => (
          <div key={d.person.id} className="grid gap-2 rounded-xl bg-sunk p-3" data-birthday-today={d.person.id} data-fill-item>
            <p className="flex items-start gap-1.5 font-display text-lg leading-snug font-bold">
              <span>{todayLine(d.person, d.date)}</span>
              {d.person.fav && (
                <span className="mt-1.5">
                  <Star />
                </span>
              )}
            </p>
            {d.person.phones.length > 0 && (
              <div>
                <button
                  type="button"
                  className="btn btn-primary inline-flex min-h-11 items-center gap-1.5"
                  aria-haspopup="dialog"
                  onClick={(e) => go(e.currentTarget, [{ kind: "person", id: d.person.id }, { kind: "message", id: d.person.id }])}
                  data-send-message
                >
                  <MessageIcon width={18} height={18} aria-hidden="true" /> Send them a message
                </button>
              </div>
            )}
          </div>
        ))}
        {s && s.moreToday > 0 && (
          <button
            type="button"
            className="-mt-2 -mb-1 min-h-11 w-fit cursor-pointer rounded-lg text-left text-sm font-medium text-accent underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent"
            aria-haspopup="dialog"
            onClick={(e) => go(e.currentTarget)}
            data-more-today
          >
            +{s.moreToday} more today
          </button>
        )}
        {s && s.recent.length > 0 && (
          <section aria-labelledby="bday-recent" className="grid gap-1">
            <h3 id="bday-recent" className="label">
              Recently
            </h3>
            <ul className="grid">{s.recent.map(row)}</ul>
          </section>
        )}
        {s && s.upcoming.length > 0 && (
          <section aria-labelledby="bday-next" className="grid gap-1">
            <h3 id="bday-next" className="label">
              Coming up
            </h3>
            <ul className="grid">{s.upcoming.map(row)}</ul>
          </section>
        )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn inline-flex min-h-11 items-center gap-1.5 font-medium" aria-haspopup="dialog" onClick={(e) => go(e.currentTarget)} data-view-all>
            View birthdays
          </button>
          <button type="button" className="btn inline-flex min-h-11 items-center gap-1.5" aria-haspopup="dialog" aria-label="Add a birthday" onClick={(e) => go(e.currentTarget, [{ kind: "add" }])}>
            <PlusIcon width={18} height={18} /> Add
          </button>
        </div>
      </div>
      {panel}
    </div>
  );
}
