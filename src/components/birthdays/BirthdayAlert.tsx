"use client";

import { useEffect, useRef, useState } from "react";
import { CakeIcon, CloseIcon, MessageIcon } from "@/components/icons";
import {
  BIRTHDAY_DISMISS_KEY,
  BIRTHDAY_NOTIFY_KEY,
  dismissBirthdays,
  dueBirthdayAlerts,
  readBirthdayNotify,
  readDismissedBirthdays,
  todayLine,
  type BirthdayNotify,
} from "@/lib/birthdayModel";
import { useBirthdayToday, usePeople } from "@/lib/birthdays";
import { notify, registerNoticeOpener } from "@/lib/notify";
import { updateStored, useStored } from "@/lib/store";
import { BirthdaysPanel, type Level } from "@/widgets/birthdays/BirthdaysPanel";

/**
 * Favourites' birthdays at the top of the dashboard (when "Notify me on favourites' birthdays" is on):
 * from 8 a.m. in the profile time zone (or the first open that day) until midnight there, "Today is
 * Alex's 30th birthday!" with Send them a message. Each is also a notification (once per person per year).
 * X closes them on every device (synced `alerts:birthdays`). It also opens birthday notifications'
 * people, so that works with the widget hidden.
 */
export function BirthdayAlert() {
  const { now, zone, today } = useBirthdayToday();
  const people = usePeople();
  const [rawSetting] = useStored<BirthdayNotify>(BIRTHDAY_NOTIFY_KEY);
  const [rawDismissed] = useStored<unknown>(BIRTHDAY_DISMISS_KEY);
  const alerts = now && zone ? dueBirthdayAlerts(people.list, now.getTime(), zone, readDismissedBirthdays(rawDismissed), readBirthdayNotify(rawSetting)) : [];
  const [open, setOpen] = useState(false);
  const [stack, setStack] = useState<Level[]>([]);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(
    () =>
      registerNoticeOpener("birthdays", (target, from) => {
        opener.current = from;
        setStack(() => (target ? [{ kind: "person", id: target }] : []));
        setOpen(true);
      }),
    [],
  );

  const ids = alerts.map((a) => a.id).join();
  useEffect(() => {
    for (const a of alerts)
      notify({
        id: a.id,
        widget: "birthdays",
        title: todayLine(a.person, a.date),
        text: a.person.phones.length || a.person.email ? "Send them a message" : "Say happy birthday",
        time: a.time,
        link: { widget: "birthdays", target: a.person.id },
      });
    // Only when the set of due birthdays changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const go = (el: HTMLElement, levels: Level[]) => {
    opener.current = el;
    setStack(() => levels);
    setOpen(true);
  };

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {alerts.map((a) => todayLine(a.person, a.date)).join(" ")}
      </p>
      {alerts.length > 0 && (
        <section aria-label={alerts.length === 1 ? "Birthday today" : "Birthdays today"} className="game-alert card flex items-start gap-3 py-2.5 pr-2 pl-4 lg:col-span-12" data-birthday-alert>
          <CakeIcon className="mt-2.5 shrink-0 text-accent" aria-hidden="true" />
          <ul className="grid min-w-0 flex-1 gap-1">
            {alerts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className="-mx-2 min-h-11 cursor-pointer rounded-lg px-2 py-1.5 text-left font-semibold hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent"
                  onClick={(e) => go(e.currentTarget, [{ kind: "person", id: a.person.id }])}
                >
                  {todayLine(a.person, a.date)}
                </button>
                {a.person.phones.length > 0 && (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    className="btn inline-flex min-h-11 items-center gap-1.5"
                    onClick={(e) => go(e.currentTarget, [{ kind: "person", id: a.person.id }, { kind: "message", id: a.person.id }])}
                    data-send-message
                  >
                    <MessageIcon width={18} height={18} aria-hidden="true" /> Send them a message
                  </button>
                )}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="icon-btn shrink-0"
            aria-label={alerts.length === 1 ? "Close birthday alert" : "Close birthday alerts"}
            onClick={() =>
              updateStored(BIRTHDAY_DISMISS_KEY, (d) =>
                dismissBirthdays(
                  d,
                  alerts.map((a) => a.id),
                  Date.now(),
                ),
              )
            }
          >
            <CloseIcon width={18} height={18} />
          </button>
        </section>
      )}
      {today && (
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
      )}
    </>
  );
}
