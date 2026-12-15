"use client";

import { useId, useState } from "react";
import { ChevronRightIcon, PlusIcon, UploadIcon } from "@/components/icons";
import { countdown, formatRange, routeSummary, tripDates, tripSections, type Trip, type TripSection } from "@/lib/trips";

interface Props {
  trips: Trip[];
  today: string;
  onOpen: (id: string) => void;
  onNew: () => void;
  onImport: () => void;
  onFlighty: () => void;
  /** A one-line status (e.g. after an import). */
  note?: string;
}

/** Past trips shown at first, and per "Show more". Keeps long histories quick to open. */
const PAST_PAGE = 10;

/** Every trip, by Now / Upcoming / Past. Tapping one opens its itinerary. */
export function TripList({ trips, today, onOpen, onNew, onImport, onFlighty, note }: Props) {
  const actions = (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn btn-primary inline-flex items-center gap-1.5" onClick={onNew}>
        <PlusIcon width={18} height={18} /> New trip
      </button>
      <button type="button" className="btn-ghost inline-flex min-h-11 items-center gap-1.5" onClick={onImport}>
        <UploadIcon width={18} height={18} /> Import trip
      </button>
      <button type="button" className="btn-ghost inline-flex min-h-11 items-center gap-1.5" onClick={onFlighty}>
        <UploadIcon width={18} height={18} /> Import from Flighty
      </button>
      <p role="status" className="w-full text-sm text-good empty:hidden">
        {note}
      </p>
    </div>
  );

  if (!trips.length) {
    return (
      <div className="grid justify-items-start gap-3 px-2 py-4">
        <p className="text-muted">No trips yet. Create one, then add flights, stays and activities.</p>
        {actions}
      </div>
    );
  }

  return (
    <div className="grid gap-5 px-2">
      {actions}
      {tripSections(trips, today).map((section) => (
        <Section key={section.id} section={section} today={today} onOpen={onOpen} />
      ))}
    </div>
  );
}

function Section({ section, today, onOpen }: { section: TripSection; today: string; onOpen: (id: string) => void }) {
  const headingId = useId();
  const past = section.id === "past";
  const [limit, setLimit] = useState(PAST_PAGE);
  const shown = past ? section.trips.slice(0, limit) : section.trips;
  const more = section.trips.length - shown.length;
  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className="label px-1">
        {section.title}
      </h3>
      <ul className="mt-1.5 grid gap-1">
        {shown.map((trip) => (
          <li key={trip.id}>
            <TripRow trip={trip} today={today} past={past} onOpen={() => onOpen(trip.id)} />
          </li>
        ))}
      </ul>
      {more > 0 && (
        <button type="button" className="btn-ghost mt-1 min-h-11 px-2 text-sm font-medium" onClick={() => setLimit((n) => n + 20)}>
          Show {Math.min(more, 20)} more ({more} left)
        </button>
      )}
    </section>
  );
}

function TripRow({ trip, today, past, onOpen }: { trip: Trip; today: string; past: boolean; onOpen: () => void }) {
  const dates = tripDates(trip);
  const route = routeSummary(trip);
  const n = trip.stops.length;
  const status = countdown(trip, today);
  return (
    <button type="button" className="menu-row items-start" data-trip-id={trip.id} onClick={onOpen}>
      <span className={`grid min-w-0 flex-1 gap-0.5 ${past ? "opacity-75" : ""}`}>
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium">{trip.title}</span>
          {status && <span className="shrink-0 text-sm font-medium text-accent">{status}</span>}
        </span>
        <span className="text-sm text-muted">
          {dates ? formatRange(dates.start, dates.end) : "No dates yet"}
          {dates && dates.end.slice(0, 4) !== today.slice(0, 4) && `, ${dates.end.slice(0, 4)}`} · {n} {n === 1 ? "stop" : "stops"}
        </span>
        {route && <span className="truncate font-mono text-sm">{route}</span>}
      </span>
      <ChevronRightIcon className="mt-0.5 shrink-0 self-center text-muted" width={18} height={18} />
    </button>
  );
}
