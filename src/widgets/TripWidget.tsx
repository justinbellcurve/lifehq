"use client";

import { useTileCollapsed, useTileSummary, WidgetSettingsButton } from "@/components/dashboard/WidgetSettingsButton";
import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { PlusIcon } from "@/components/icons";
import { CityPhotoImage } from "@/components/CityPhotoImage";
import { PhotoCredit } from "@/components/PhotoCredit";
import { SlideDots } from "@/components/SlideDots";
import { Toast } from "@/components/Toast";
import { useAirportMatching } from "@/lib/airports";
import { cityKey, useCityPhotos, type CityPhoto } from "@/lib/cityPhoto";
import { dayKey, useNow } from "@/lib/useNow";
import { wrapIndex } from "@/lib/swipe";
import { CARD_SLIDE_MS, useSlideshow, useSlideshowPause } from "@/lib/useSlideshow";
import { useSwipe } from "@/lib/useSwipe";
import {
  HOME,
  activeTrips,
  citySegments,
  countdown,
  currentSegment,
  datePart,
  formatDay,
  formatRange,
  formatTime,
  mainPlace,
  nextFlight,
  pickTrip,
  shortRange,
  timePart,
  tripDates,
  useTrips,
  type CitySegment,
  type Place,
  type Stop,
  type Trip,
} from "@/lib/trips";
import { FlightArc } from "./trip/FlightArc";
import { TripPanel, type TripSub } from "./trip/TripPanel";

/** One thing the card can show: a trip (several trips cycle), one of its cities (one trip cycles), or a trip as is. */
type Slide = { trip: Trip; kind: "trip" | "city" | "static"; place: Place | null; segment?: CitySegment };

/** What the card shows, and what cycles: only one level ever does. */
function slidesFor(trips: Trip[], today: string): { slides: Slide[]; initial: number; label: string } {
  const live = activeTrips(trips, today);
  if (live.length > 1) {
    return { slides: live.map((trip) => ({ trip, kind: "trip", place: mainPlace(trip, today) })), initial: 0, label: "Upcoming trips" };
  }
  const trip = live[0] ?? pickTrip(trips, today);
  if (!trip) return { slides: [], initial: 0, label: "" };
  const segments = citySegments(trip, HOME);
  if (segments.length > 1) {
    return {
      slides: segments.map((segment) => ({ trip, kind: "city", place: segment.place, segment })),
      initial: currentSegment(segments, today),
      label: "Cities on this trip",
    };
  }
  // One city (or none): show it. mainPlace skips connections, so YYZ → YUL → MAD shows Madrid, not Montréal.
  return { slides: [{ trip, kind: "static", place: mainPlace(trip, today) }], initial: 0, label: "" };
}

/**
 * The glance: a fixed-size boarding pass over a photo of where it's going (Unsplash, once loaded; the
 * flight-arc art otherwise). It paints the whole card (`bleed`). Several current/upcoming trips cycle
 * every 6 s; a single trip cycles through its cities. Tapping the card opens the trip it shows.
 * Footer: "View trips" (the list) and "Add trip".
 */
export function TripWidget() {
  const now = useNow();
  const { trips, restoreTrip } = useTrips();
  useAirportMatching(); // saved flight codes → the airport's city and coordinates
  const [deleted, setDeleted] = useState<{ trip: Trip; index: number } | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [tripId, setTripId] = useState<string | null>(null);
  const [sub, setSub] = useState<TripSub>(null);

  const today = now ? dayKey(now) : null;
  const panelTripId = tripId && trips.some((t) => t.id === tripId) ? tripId : null;
  const { slides, initial, label } = today ? slidesFor(trips, today) : { slides: [], initial: 0, label: "" };
  const setKey = slides.map((s) => `${s.kind}:${s.trip.id}:${s.place ? cityKey(s.place) : ""}`).join("|");
  const photos = useCityPhotos(slides.length ? slides.map((s) => s.place) : [null]);

  // Cycling pauses while the panel is open, a mouse is moving over the card, or keyboard focus is in it.
  const pause = useSlideshowPause();
  // Collapsed on a phone: holds still, so the one-line summary does too.
  const collapsed = useTileCollapsed();
  const [index, go] = useSlideshow(setKey, slides.length, initial, open || pause.paused || collapsed, CARD_SLIDE_MS);
  const slide = slides[index] ?? null;
  const photo = photos[index] ?? null;
  const swipe = useSwipe(slides.length, (d) => go(wrapIndex(index, d, slides.length)));
  const countdownNow = slide && today ? countdown(slide.trip, today) : null;
  useTileSummary(!today ? null : slide ? [slide.trip.title, countdownNow].filter(Boolean).join(" · ") : "No trips planned");

  // Per photo: loaded (true) or failed (false). Text goes light only over a loaded photo.
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const showPhoto = !!photo && loaded[photo.id] === true;

  /** Open the panel on a trip (id), the list (null), or the new-trip form (create). */
  function openPanel(opener: HTMLElement, view: { tripId: string | null; create?: boolean }) {
    openerRef.current = opener;
    setTripId(view.tripId);
    setSub(view.create ? { kind: "trip", isNew: true } : null);
    setOpen(true);
  }

  /** A tap anywhere on the card (not on its buttons or links) opens the trip it's showing. */
  function onCardClick(e: MouseEvent) {
    if (!slide || (e.target as Element).closest("a, button")) return;
    openPanel(titleRef.current ?? (e.currentTarget as HTMLElement), { tripId: slide.trip.id });
  }

  if (!now || !today) {
    return (
      <div className="flex-1 p-5">
        <div className="flex items-center justify-between gap-2">
          <Title />
          <WidgetSettingsButton />
        </div>
        <div className="h-60" />
      </div>
    );
  }

  const status = slide && countdown(slide.trip, today);
  // Each distinct photo is one layer: all load up front (so the next fade is smooth), only the shown one is opaque.
  const layers = [...new Map(photos.filter((p): p is CityPhoto => !!p).map((p) => [p.id, p])).values()];
  const dots =
    slides.length > 1 ? (
      <SlideDots label={label} items={slides.map((s) => (s.kind === "trip" ? s.trip.title : (s.place?.name ?? "")))} index={index} onPick={go} />
    ) : null;

  return (
    <>
      <div
        className={`relative flex flex-1 flex-col ${slide ? "cursor-pointer" : ""} ${showPhoto ? "theme-dark on-photo text-ink" : ""}`}
        data-theme={showPhoto ? "dark" : undefined}
        onClick={onCardClick}
        {...pause.handlers}
      >
        {layers.length > 0 && (
          <div className="absolute inset-0" aria-hidden="true">
            {layers.map((p) => (
              <CityPhotoImage
                key={p.id}
                photo={p}
                widths={[480, 800]}
                sizes="(min-width: 1024px) 40vw, 100vw"
                visible={p.id === photo?.id}
                onReady={(ok) => setLoaded((m) => ({ ...m, [p.id]: ok }))}
                className="absolute inset-0 size-full"
              />
            ))}
            {showPhoto && <div className={`absolute inset-0 ${OVERLAY}`} />}
          </div>
        )}
        <div className="relative flex flex-1 flex-col p-5" {...swipe}>
          {/* Title left; the photo credit and the settings pencil right, side by side (the credit wraps
              before it would run under the pencil). */}
          <div className="mb-4 flex items-start justify-between gap-3">
            <Title />
            <div className="flex min-w-0 items-center gap-3">
              {showPhoto && <PhotoCredit photo={photo} className="min-w-0 text-right" />}
              <WidgetSettingsButton />
            </div>
          </div>
          {/* At least 15rem; taller when a neighbour in the row is, with the footer at the bottom. */}
          <div className="flex min-h-60 flex-1 flex-col gap-3">
            <div className="flex min-h-7 items-center justify-between gap-3">
              {slide ? (
                <button
                  ref={titleRef}
                  type="button"
                  className="label min-w-0 cursor-pointer truncate text-left hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                  aria-haspopup="dialog"
                  onClick={(e) => {
                    e.stopPropagation();
                    openPanel(e.currentTarget, { tripId: slide.trip.id });
                  }}
                >
                  <span key={index} className="motion-safe:animate-[slide-in_400ms_ease-out]">
                    {slide.trip.title}
                  </span>
                </button>
              ) : (
                <p className="label">No trips planned</p>
              )}
              {status && (
                <span className="shrink-0 rounded-full bg-accent/12 px-2.5 py-0.5 text-sm font-semibold text-accent">{status}</span>
              )}
            </div>

            {slide?.kind === "city" && slide.segment ? (
              <CitySlide key={index} segment={slide.segment} dots={dots} />
            ) : slide?.kind === "trip" ? (
              <TripSlide key={index} trip={slide.trip} place={slide.place} dots={dots} />
            ) : (
              <StaticCard trip={slide?.trip ?? null} now={now} />
            )}

            <div className="-mx-2 flex items-center justify-between gap-2 border-t border-dashed border-line pt-2">
              <button
                type="button"
                className="btn-ghost inline-flex min-h-11 items-center px-2 font-medium"
                aria-haspopup="dialog"
                onClick={(e) => {
                  e.stopPropagation();
                  openPanel(e.currentTarget, { tripId: null });
                }}
              >
                View trips
              </button>
              <button
                type="button"
                className={`btn mr-2 inline-flex items-center gap-1.5 py-1.5 font-medium ${slide ? "" : "btn-primary"}`}
                aria-haspopup="dialog"
                onClick={(e) => {
                  e.stopPropagation();
                  openPanel(e.currentTarget, { tripId: null, create: true });
                }}
              >
                <PlusIcon width={18} height={18} /> Add trip
              </button>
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
        onDeleted={(t, i) => setDeleted({ trip: t, index: i })}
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

/** Dark gradient over the photo: every line of the card's text stays readable on any image. */
const OVERLAY =
  "bg-[linear-gradient(to_bottom,rgb(6_17_16/0.86),rgb(6_17_16/0.74)_30%,rgb(6_17_16/0.72)_60%,rgb(6_17_16/0.9))]";

const FADE = "motion-safe:animate-[slide-in_400ms_ease-out]";

/** The bottom line of a slide: its dates (and times) on the left, the dots on the right. */
function InfoRow({ children, dots }: { children: ReactNode; dots: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      {/* Phone: lines stack so neither is cut off. */}
      <p className={`grid min-w-0 text-sm text-muted tabular-nums @sm:flex @sm:gap-1 ${FADE}`}>{children}</p>
      {dots}
    </div>
  );
}

/** Big city name beside the muted arc art. */
function CityName({ name }: { name: string }) {
  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(5rem,40%)] items-center gap-4">
      <p className="line-clamp-2 font-display text-3xl leading-tight font-bold @sm:text-4xl">{name}</p>
      <div className="h-16">
        <FlightArc muted />
      </div>
    </div>
  );
}

/** One trip among several: where it's headed and its dates. */
function TripSlide({ trip, place, dots }: { trip: Trip; place: Place | null; dots: ReactNode }) {
  const dates = tripDates(trip);
  return (
    <>
      <div className={`min-h-0 flex-1 ${FADE}`} data-swipe-follow>
        <CityName name={place?.name ?? trip.title} />
      </div>
      <InfoRow dots={dots}>
        <span className="truncate">{dates ? formatRange(dates.start, dates.end) : "No dates yet"}</span>
      </InfoRow>
    </>
  );
}

/** One city of a trip: the leg into it (or its name), its dates. */
function CitySlide({ segment, dots }: { segment: CitySegment; dots: ReactNode }) {
  const { place, flight } = segment;
  return (
    <>
      <div className={`min-h-0 flex-1 ${FADE}`} data-swipe-follow>{flight ? <Route flight={flight} /> : <CityName name={place.name} />}</div>
      <InfoRow dots={dots}>
        <span className="truncate">{shortRange(segment.start, segment.end)}</span>
        {flight && (
          <span className="truncate">
            <span className="hidden @sm:inline">· </span>
            {flightTimes(flight)}
          </span>
        )}
      </InfoRow>
    </>
  );
}

/** Single-city (or city-less) trips and the empty state: the next flight, or the dates. */
function StaticCard({ trip, now }: { trip: Trip | null; now: Date }) {
  const flight = trip && nextFlight(trip, now);
  const dates = trip && tripDates(trip);
  return (
    <>
      <div className="min-h-0 flex-1">
        {flight ? (
          <Route flight={flight} />
        ) : (
          <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(5rem,40%)] items-center gap-4">
            <div className="grid gap-1">
              <p className="line-clamp-2 font-display text-2xl leading-tight font-bold @sm:text-3xl">
                {trip ? (dates ? formatRange(dates.start, dates.end) : trip.title) : "Where to next?"}
              </p>
              <p className="text-sm text-muted">{trip ? "Add a flight to see your route." : "Add a trip to start the countdown."}</p>
            </div>
            <div className="h-16">
              <FlightArc muted />
            </div>
          </div>
        )}
      </div>
      {flight && <p className="truncate text-sm text-muted tabular-nums">{flightWhen(flight).join(" · ")}</p>}
    </>
  );
}

/** "10:00 a.m. → 12:00 p.m." */
function flightTimes(f: Stop) {
  const dep = timePart(f.start);
  const arr = f.end && timePart(f.end);
  const nextDay = f.end && datePart(f.end) !== datePart(f.start) ? " (+1)" : "";
  return [dep && formatTime(dep), arr && formatTime(arr) + nextDay].filter(Boolean).join(" → ");
}

/** [date, "dep → arr"] for the card's footer. */
function flightWhen(f: Stop): string[] {
  return [formatDay(datePart(f.start)), flightTimes(f)].filter(Boolean);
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
      <span className="font-display text-4xl leading-none font-bold tracking-tight @sm:text-5xl">{code || "···"}</span>
      <span className="max-w-[9rem] truncate text-sm text-muted">{city ?? " "}</span>
    </div>
  );
}
