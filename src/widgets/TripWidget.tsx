"use client";

import { useRef, useState } from "react";
import { ArrowRightIcon } from "@/components/icons";
import { Toast } from "@/components/Toast";
import { dayKey, useNow } from "@/lib/useNow";
import {
  countdown,
  datePart,
  formatDay,
  formatRange,
  formatTime,
  nextFlight,
  pickTrip,
  timePart,
  tripDates,
  useTrips,
  type Stop,
  type Trip,
} from "@/lib/trips";
import { FlightArc } from "./trip/FlightArc";
import { TripPanel, type TripSub } from "./trip/TripPanel";

/** The glance: a fixed-size boarding pass for the next or current trip. "View trip" opens the focus view. */
export function TripWidget() {
  const now = useNow();
  const { trips, restoreTrip } = useTrips();
  const [deleted, setDeleted] = useState<{ trip: Trip; index: number } | null>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [tripId, setTripId] = useState<string | null>(null);
  const [sub, setSub] = useState<TripSub>(null);

  const today = now ? dayKey(now) : null;
  const trip = today ? pickTrip(trips, today) : null;
  const panelTripId = (tripId && trips.some((t) => t.id === tripId) ? tripId : null) ?? trip?.id ?? trips.at(-1)?.id ?? null;

  function openPanel() {
    setTripId(trip?.id ?? null);
    // No current or upcoming trip: start on the new-trip form (past trips are one Back away).
    setSub(trip ? null : { kind: "trip", isNew: true });
    setOpen(true);
  }

  if (!now || !today) return <div className="h-60" />;

  const flight = trip && nextFlight(trip, now);
  const dates = trip && tripDates(trip);
  const status = trip && countdown(trip, today);

  return (
    <div className="flex h-60 flex-col gap-3">
      <div className="flex min-h-7 items-center justify-between gap-3">
        <p className="label truncate">{trip ? trip.title : "No trips planned"}</p>
        {status && (
          <span className="shrink-0 rounded-full bg-accent/12 px-2.5 py-0.5 text-sm font-semibold text-accent">{status}</span>
        )}
      </div>

      <div className="min-h-0 flex-1">
        {flight ? (
          <Route flight={flight} />
        ) : (
          <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(5rem,40%)] items-center gap-4">
            <div className="grid gap-1">
              <p className="line-clamp-2 font-display text-2xl leading-tight font-bold sm:text-3xl">
                {trip ? (dates ? formatRange(dates.start, dates.end) : trip.title) : "Where to next?"}
              </p>
              <p className="text-sm text-muted">
                {trip ? "Add a flight to see your route." : "Plan a trip to start the countdown."}
              </p>
            </div>
            <div className="h-16">
              <FlightArc muted />
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-dashed border-line pt-3">
        {/* Phone: date and times on two lines so the times never truncate. */}
        <p className="grid min-w-0 font-mono text-sm sm:flex sm:gap-2">
          {flight ? (
            flightWhen(flight).map((part, i) => (
              <span key={i} className="truncate">
                {i > 0 && <span className="hidden sm:inline">· </span>}
                {part}
              </span>
            ))
          ) : (
            <span className="truncate">{dates ? formatRange(dates.start, dates.end) : ""}</span>
          )}
        </p>
        <button
          ref={openerRef}
          type="button"
          className="btn inline-flex shrink-0 items-center gap-1.5 py-1.5 font-medium"
          aria-label={trip ? "View trip" : undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={openPanel}
        >
          {trip ? (
            <>
              {/* Short label on phones leaves room for the flight times; aria-label keeps "View trip". */}
              View<span className="hidden sm:inline">trip</span>
            </>
          ) : (
            "Plan a trip"
          )}
          <ArrowRightIcon width={18} height={18} />
        </button>
      </div>

      <TripPanel
        open={open}
        onClose={() => setOpen(false)}
        returnFocusRef={openerRef}
        tripId={panelTripId}
        onTripId={setTripId}
        sub={sub}
        onSub={setSub}
        today={today}
        onDeleted={(t, index) => setDeleted({ trip: t, index })}
      />

      {deleted && (
        <Toast
          id={deleted.trip.id}
          message="Trip deleted"
          actionLabel="Undo"
          onAction={() => {
            restoreTrip(deleted.trip, deleted.index);
            setDeleted(null);
          }}
          onDismiss={() => setDeleted(null)}
        />
      )}
    </div>
  );
}

/** [date, "dep → arr"] for the card's footer. */
function flightWhen(f: Stop): string[] {
  const dep = timePart(f.start);
  const arr = f.end && timePart(f.end);
  const nextDay = f.end && datePart(f.end) !== datePart(f.start) ? " (+1)" : "";
  return [formatDay(datePart(f.start)), [dep && formatTime(dep), arr && formatTime(arr) + nextDay].filter(Boolean).join(" → ")].filter(
    Boolean,
  );
}

function Route({ flight }: { flight: Stop }) {
  return (
    <div className="grid h-full grid-cols-[auto_minmax(3rem,1fr)_auto] items-center gap-x-4">
      <Airport code={flight.from} city={flight.fromPlace?.name} />
      {/* Lift the arc so its ends sit level with the codes, not the city names. */}
      <div className="h-16 pb-5">
        <FlightArc />
      </div>
      <Airport code={flight.to} city={flight.place?.name} end />
    </div>
  );
}

function Airport({ code, city, end = false }: { code?: string; city?: string; end?: boolean }) {
  return (
    <div className={`grid min-w-0 gap-1 ${end ? "justify-items-end text-right" : ""}`}>
      <span className="font-display text-4xl leading-none font-bold tracking-tight sm:text-5xl">{code || "···"}</span>
      <span className="max-w-[9rem] truncate text-sm text-muted">{city ?? " "}</span>
    </div>
  );
}
