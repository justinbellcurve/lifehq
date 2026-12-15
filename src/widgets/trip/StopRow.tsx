"use client";

import { useId, useState } from "react";
import { ExternalIcon, MessageIcon, PencilIcon, PhoneIcon } from "@/components/icons";
import { unmatchedAirports } from "@/lib/airports";
import { datePart, formatDay, formatTime, localTime, timePart, stopTitle, telHref, whatsappHref, type Stop } from "@/lib/trips";
import { StopIcon } from "./StopIcon";

const ICON_TONE = {
  flight: "bg-accent/15 text-accent",
  stay: "bg-sun-fill/20 text-sun",
  activity: "bg-sunk text-muted",
} as const;

const linkBtn =
  "inline-flex min-h-11 w-fit items-center gap-1.5 rounded-lg border border-line bg-bg px-3 text-sm font-medium transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** One stop in the itinerary. Times are the place's local time, labelled with the city. */
export function StopRow({ stop, onEdit }: { stop: Stop; onEdit: () => void }) {
  const titleId = useId();
  const title = stopTitle(stop);
  return (
    <article aria-labelledby={titleId} className="flex items-start gap-3 rounded-xl py-2.5 pr-1 pl-3">
      <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-full ${ICON_TONE[stop.type]}`}>
        <StopIcon type={stop.type} width={18} height={18} />
      </span>
      <div className="grid min-w-0 flex-1 gap-1.5">
        <h5 id={titleId} className="font-medium">
          {title}
        </h5>
        {stop.type === "flight" ? <FlightDetails stop={stop} /> : <PlaceDetails stop={stop} />}
        {stop.notes && <p className="text-sm whitespace-pre-line text-muted">{stop.notes}</p>}
      </div>
      <button type="button" className="icon-btn -mt-1.5" aria-label={`Edit ${title}`} onClick={onEdit}>
        <PencilIcon width={18} height={18} />
      </button>
    </article>
  );
}

/** "1" → "Terminal 1"; "Terminal 3" stays. */
const terminal = (t?: string) => t && (/^term/i.test(t) ? t : `Terminal ${t}`);

function FlightDetails({ stop: s }: { stop: Stop }) {
  const meta = [s.flightNumber, s.airline].filter(Boolean).join(" · ");
  const craft = [s.aircraft, s.tail, s.seat && `Seat ${s.seat}`, s.cabin].filter(Boolean).join(" · ");
  const nextDay = s.end && datePart(s.end) !== datePart(s.start) ? ` (${formatDay(datePart(s.end))})` : "";
  /** The actual time, when it differs from the scheduled one. */
  const actual = (scheduled: string | undefined, real: string | undefined, verb: string) =>
    real && scheduled && real !== scheduled && timePart(real) ? `${verb} ${formatTime(timePart(real))}` : "";
  const depart = [localTime(s.start, s.fromPlace, s.startOffset), s.from, terminal(s.fromTerminal), s.fromGate && `Gate ${s.fromGate}`, actual(s.start, s.actualStart, "left")]
    .filter(Boolean)
    .join(" · ");
  const arrive =
    s.end &&
    [localTime(s.end, s.place, s.endOffset) + nextDay, s.to, terminal(s.toTerminal), s.toGate && `Gate ${s.toGate}`, actual(s.end, s.actualEnd, "arrived")]
      .filter(Boolean)
      .join(" · ");
  const unmatched = unmatchedAirports(s);
  const fix = [unmatched.from && (s.from || "departure"), unmatched.to && (s.to || "arrival")].filter(Boolean);
  return (
    <>
      {fix.length > 0 && (
        <p className="text-sm font-medium text-warn">
          Unknown airport ({fix.join(", ")}). Edit to choose it.
        </p>
      )}
      {meta && <p className="text-sm text-muted">{meta}</p>}
      {(depart || arrive) && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
          {depart && (
            <>
              <dt className="text-muted">Departs</dt>
              <dd>{depart}</dd>
            </>
          )}
          {arrive && (
            <>
              <dt className="text-muted">Arrives</dt>
              <dd>{arrive}</dd>
            </>
          )}
        </dl>
      )}
      {craft && <p className="text-sm text-muted">{craft}</p>}
      {s.pnr && <BookingRef value={s.pnr} />}
      {s.trackerUrl && (
        <a className={linkBtn} href={s.trackerUrl} target="_blank" rel="noopener noreferrer">
          Track live <ExternalIcon width={16} height={16} />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
    </>
  );
}

/** Booking reference: hidden ("••••") until tapped, hidden again on a second tap. */
function BookingRef({ value }: { value: string }) {
  const [shown, setShown] = useState(false);
  return (
    <p className="flex items-center gap-2 text-sm">
      <span className="text-muted">Booking ref</span>
      <button
        type="button"
        className="-my-2 inline-flex min-h-11 items-center rounded-lg px-2 font-mono font-medium tracking-wider hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent"
        aria-label={shown ? `Booking reference ${value}. Hide it` : "Show booking reference"}
        onClick={() => setShown((v) => !v)}
      >
        {shown ? <span className="select-all">{value}</span> : "••••"}
      </button>
    </p>
  );
}

function PlaceDetails({ stop: s }: { stop: Stop }) {
  const endsLater = s.end && datePart(s.end) !== datePart(s.start);
  const until = endsLater ? `until ${formatDay(datePart(s.end!))}` : s.end ? `until ${localTime(s.end, null)}` : "";
  const line = [localTime(s.start, s.place, s.startOffset), s.place?.name, until].filter(Boolean).join(" · ");
  return (
    <>
      {line && <p className="text-sm text-muted">{line}</p>}
      {s.address && <p className="text-sm select-text">{s.address}</p>}
      {s.contacts?.length ? (
        <ul className="grid gap-2 pt-0.5" aria-label="Contacts">
          {s.contacts.map((c, i) => {
            const wa = whatsappHref(c);
            return (
              <li key={i} className="grid gap-1">
                <span className="text-sm">
                  {c.name}
                  {c.note && <span className="text-muted"> · {c.note}</span>}
                </span>
                <span className="flex flex-wrap gap-2">
                  <a className={linkBtn} href={telHref(c.phone)}>
                    <PhoneIcon width={16} height={16} />
                    <span className="sr-only">Call {c.name} at </span>
                    {c.phone}
                  </a>
                  {wa && (
                    <a className={linkBtn} href={wa} target="_blank" rel="noopener noreferrer">
                      <MessageIcon width={16} height={16} />
                      WhatsApp<span className="sr-only"> {c.name} (opens in a new tab)</span>
                    </a>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </>
  );
}
