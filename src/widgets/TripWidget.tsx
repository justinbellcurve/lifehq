"use client";

import { useRef, useState } from "react";
import { ArrowRightIcon, PlusIcon } from "@/components/icons";
import { CityPhotoImage } from "@/components/CityPhotoImage";
import { PhotoCredit } from "@/components/PhotoCredit";
import { Toast } from "@/components/Toast";
import { useCityPhoto, type CityPhoto } from "@/lib/cityPhoto";
import { dayKey, useNow } from "@/lib/useNow";
import {
  countdown,
  datePart,
  destinationPlace,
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

/**
 * The glance: a fixed-size boarding pass for the current or next trip, over a photo of where it's
 * going (Unsplash, once loaded; the flight-arc art otherwise). It paints the whole card (`bleed`).
 * Footer: "View trips" (the list, always there) and "View trip" / "Create trip".
 */
export function TripWidget() {
  const now = useNow();
  const { trips, restoreTrip } = useTrips();
  const [deleted, setDeleted] = useState<{ trip: Trip; index: number } | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [tripId, setTripId] = useState<string | null>(null);
  const [sub, setSub] = useState<TripSub>(null);

  const today = now ? dayKey(now) : null;
  const trip = today ? pickTrip(trips, today) : null;
  const panelTripId = tripId && trips.some((t) => t.id === tripId) ? tripId : null;
  const { photo } = useCityPhoto(trip && today ? destinationPlace(trip, today) : null);
  // The photo (and the dark text over it) only takes over once the image has loaded.
  const [readySrc, setReadySrc] = useState<string | null>(null);
  const showPhoto = !!photo && readySrc === photo.id;

  /** Open the panel on a trip (id), the list (null), or the new-trip form (create). */
  function openPanel(opener: HTMLElement, view: { tripId: string | null; create?: boolean }) {
    openerRef.current = opener;
    setTripId(view.tripId);
    setSub(view.create ? { kind: "trip", isNew: true } : null);
    setOpen(true);
  }

  if (!now || !today) {
    return (
      <div className="p-5">
        <Title />
        <div className="h-60" />
      </div>
    );
  }

  const flight = trip && nextFlight(trip, now);
  const dates = trip && tripDates(trip);
  const status = trip && countdown(trip, today);

  return (
    <>
      <div className={`relative ${showPhoto ? "theme-dark on-photo text-ink" : ""}`} data-theme={showPhoto ? "dark" : undefined}>
        {photo && (
          <Backdrop photo={photo} visible={showPhoto} onReady={(ok) => setReadySrc(ok ? photo.id : null)} />
        )}
        <div className="relative p-5">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <Title />
            {showPhoto && <PhotoCredit photo={photo} />}
          </div>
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
                      {trip ? "Add a flight to see your route." : "Create a trip to start the countdown."}
                    </p>
                  </div>
                  <div className="h-16">
                    <FlightArc muted />
                  </div>
                </div>
              )}
            </div>

            {flight && (
              <p className="truncate text-sm text-muted tabular-nums">{flightWhen(flight).join(" · ")}</p>
            )}

            <div className="-mx-2 flex items-center justify-between gap-2 border-t border-dashed border-line pt-2">
              <button
                type="button"
                className="btn-ghost inline-flex min-h-11 items-center px-2 font-medium"
                aria-haspopup="dialog"
                onClick={(e) => openPanel(e.currentTarget, { tripId: null })}
              >
                View trips
              </button>
              {trip ? (
                <button
                  type="button"
                  className="btn mr-2 inline-flex items-center gap-1.5 py-1.5 font-medium"
                  aria-haspopup="dialog"
                  onClick={(e) => openPanel(e.currentTarget, { tripId: trip.id })}
                >
                  View trip <ArrowRightIcon width={18} height={18} />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary mr-2 inline-flex items-center gap-1.5 py-1.5"
                  aria-haspopup="dialog"
                  onClick={(e) => openPanel(e.currentTarget, { tripId: null, create: true })}
                >
                  <PlusIcon width={18} height={18} /> Create trip
                </button>
              )}
            </div>
          </div>
        </div>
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
    </>
  );
}

function Title() {
  return <h2 className="font-display text-lg font-bold">Trip</h2>;
}

/** The destination photo filling the card, under a dark gradient that keeps every line of text readable. */
function Backdrop({ photo, visible, onReady }: { photo: CityPhoto; visible: boolean; onReady: (ok: boolean) => void }) {
  return (
    <div className="absolute inset-0" aria-hidden="true">
      <CityPhotoImage
        key={photo.id}
        photo={photo}
        widths={[480, 800]}
        sizes="(min-width: 1024px) 40vw, 100vw"
        onReady={onReady}
        className="size-full"
      />
      {visible && (
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(6_17_16/0.86),rgb(6_17_16/0.74)_30%,rgb(6_17_16/0.72)_60%,rgb(6_17_16/0.9))]" />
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
