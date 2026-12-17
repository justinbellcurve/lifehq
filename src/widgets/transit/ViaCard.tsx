"use client";

import { useState, type ReactNode } from "react";
import { SwapIcon } from "@/components/icons";
import { ScrollRow } from "@/components/ScrollRow";
import { favId, nearestStation, useNextTrains, useTransitSettings, type ShownTab } from "@/lib/transit";
import type { TransitNetwork } from "@/lib/transitTypes";
import { useCurrentLocation } from "@/lib/weather";
import { ScheduledLabel } from "./parts";
import { StationSearch } from "./StationSearch";
import type { PanelStart } from "./TransitPanel";
import { DepartureRow, RideRow } from "./viaParts";

/** How many trains the card shows. */
const SHOWN = 3;

/**
 * The VIA Rail tab's card: favourite trips first, each with its next trains (number, departure,
 * arrival in local time with "+N days", duration, and the date when it isn't today), found up to 14
 * days out. With no favourites it asks for From and To first (the pair becomes a favourite). Home and
 * Nearest show a station's next trains. Tapping a train opens its stops.
 */
export function ViaCard({
  tab,
  net,
  now,
  onOpen,
  nearest: Nearest,
}: {
  tab: ShownTab;
  net: TransitNetwork | null;
  now: Date;
  onOpen: (opener: HTMLElement, start: PanelStart) => void;
  nearest: (p: { status: string; onEnable: () => void }) => ReactNode;
}) {
  const settings = useTransitSettings(tab.id);
  const location = useCurrentLocation();
  const [chosen, setChosen] = useState<string | null>(null);
  const [swapped, setSwapped] = useState<Record<string, boolean>>({});
  const favs = settings.favorites;
  const name = (id: string) => net?.stations.find((s) => s.id === id)?.name ?? "…";
  const views = [
    ...favs.map((f) => ({ id: favId(f), label: `${name(f.from)} → ${name(f.to)}` })),
    ...(favs.length ? [] : [{ id: "new", label: "Trip" }]),
    { id: "home", label: "Home" },
    { id: "nearest", label: "Nearest" },
  ];
  // Favourites lead unless the user chose what the card shows first.
  const wanted = chosen ?? (settings.viewSet ? settings.view : (views[0]?.id ?? "home"));
  const view = views.some((v) => v.id === wanted) ? wanted : views[0].id;
  const fav = favs.find((f) => favId(f) === view);
  const trip = fav && (swapped[favId(fav)] ? { from: fav.to, to: fav.from } : fav);
  const near = net && location.coords ? nearestStation(net.stations, location.coords.latitude, location.coords.longitude) : null;
  const station = view === "home" ? settings.home : view === "nearest" ? (near?.station.id ?? null) : null;
  const nowMs = now.getTime();

  return (
    <div className="flex flex-1 flex-col gap-4">
      <ScrollRow className="-mx-1 -my-1 gap-1.5 px-1 py-1" role="group" aria-label="Show" current={view}>
        {views.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={view === v.id}
            className="min-h-8 shrink-0 cursor-pointer rounded-full border border-line bg-sunk px-3 py-1 text-xs font-medium whitespace-nowrap hover:border-ink/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg"
            onClick={() => setChosen(v.id)}
          >
            {v.label}
          </button>
        ))}
      </ScrollRow>

      <div className="min-h-48 flex-1">
        {!net ? (
          <p className="text-sm text-muted">The schedule isn&apos;t available right now. It tries again in a minute.</p>
        ) : view === "new" ? (
          <NewTrip net={net} onSave={(f) => settings.addFavorite(f)} />
        ) : trip ? (
          <TripNext
            net={net}
            from={trip.from}
            to={trip.to}
            now={nowMs}
            onSwap={() => setSwapped((s) => ({ ...s, [favId(fav!)]: !s[favId(fav!)] }))}
            onRide={(r, el) => onOpen(el, { mode: "planner", from: trip.from, to: trip.to, trip: { ref: { agency: r.agency, trip: r.trip, service: r.service }, highlight: [trip.from, trip.to] } })}
          />
        ) : view === "nearest" && !near ? (
          <Nearest status={location.status} onEnable={location.enable} />
        ) : station ? (
          <StationNext
            net={net}
            station={station}
            now={nowMs}
            subtitle={view === "nearest" && near ? `Nearest station · ${near.km < 10 ? near.km.toFixed(1) : Math.round(near.km)} km` : undefined}
            onTrip={(d, el) => onOpen(el, { mode: "timetable", station, trip: { ref: { agency: d.agency, trip: d.trip, service: d.service }, highlight: [station] } })}
          />
        ) : (
          <div className="grid justify-items-start gap-3">
            <p className="font-display text-xl font-bold">Choose your home station</p>
            <p className="text-sm text-muted">See its next trains here, over the next two weeks.</p>
            <button type="button" className="btn btn-primary font-medium" aria-haspopup="dialog" onClick={(e) => onOpen(e.currentTarget, { mode: "timetable", settings: true })}>
              Choose a station
            </button>
          </div>
        )}
      </div>

      {/* Room for the train in the mountains; the footer's buttons are solid over the ground. */}
      <div aria-hidden="true" className="h-24 shrink-0" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="btn font-medium" aria-haspopup="dialog" disabled={!net} onClick={(e) => onOpen(e.currentTarget, { mode: "timetable", station: station ?? trip?.from })}>
          Timetable
        </button>
        <button type="button" className="btn font-medium" aria-haspopup="dialog" disabled={!net} onClick={(e) => onOpen(e.currentTarget, { mode: "planner", from: trip?.from ?? station, to: trip?.to })}>
          Plan a trip
        </button>
      </div>
    </div>
  );
}

/** No favourites yet: From and To first; choosing both saves the trip and shows its trains. */
function NewTrip({ net, onSave }: { net: TransitNetwork; onSave: (f: { from: string; to: string }) => void }) {
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <p className="font-display text-xl font-bold">Where are you going?</p>
      <div className="grid gap-2 @sm:grid-cols-2">
        <StationSearch label="From" stations={net.stations} value={from} onChange={setFrom} />
        <StationSearch label="To" stations={net.stations} value={to} onChange={setTo} />
      </div>
      <button type="button" className="btn btn-primary justify-self-start font-medium" disabled={!from || !to || from === to} onClick={() => from && to && onSave({ from, to })}>
        Show trains
      </button>
      {from && to && from === to && <p className="text-sm text-muted">Choose two different stations.</p>}
      <p className="text-sm text-muted">It&apos;s saved as a favourite trip. Change or add more in settings.</p>
    </div>
  );
}

function TripNext({ net, from, to, now, onSwap, onRide }: { net: TransitNetwork; from: string; to: string; now: number; onSwap: () => void; onRide: (r: import("@/lib/transitModel").Ride, el: HTMLElement) => void }) {
  const next = useNextTrains({ from, to }, now, SHOWN);
  const name = (id: string) => net.stations.find((s) => s.id === id)?.name ?? "…";
  const rides = next.data?.rides ?? [];
  return (
    <div className="grid gap-2">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 font-display text-xl leading-tight font-bold">
          {name(from)} <span className="font-normal text-muted">→</span> {name(to)}
        </h3>
        <button type="button" className="icon-btn shrink-0" aria-label={`Swap: ${name(to)} to ${name(from)}`} onClick={onSwap}>
          <SwapIcon className="rotate-90" />
        </button>
      </div>
      {next.loading && !next.data ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : next.error ? (
        <p className="text-sm text-muted">Couldn&apos;t load the schedule.</p>
      ) : next.data && next.data.direct === false ? (
        <p className="text-sm text-muted">No direct train between {name(from)} and {name(to)}.</p>
      ) : !rides.length ? (
        <p className="text-sm text-muted">No trains in the next {next.data?.days ?? 14} days.</p>
      ) : (
        <>
          <ScheduledLabel />
          <ul className="-mx-2 grid">
            {rides.map((r) => (
              <li key={r.id}>
                <RideRow ride={r} net={net} from={from} to={to} now={now} onOpen={(el) => onRide(r, el)} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function StationNext({ net, station, now, subtitle, onTrip }: { net: TransitNetwork; station: string; now: number; subtitle?: string; onTrip: (d: import("@/lib/transitModel").Departure, el: HTMLElement) => void }) {
  const next = useNextTrains({ station }, now, SHOWN);
  const name = net.stations.find((s) => s.id === station)?.name ?? "…";
  const deps = next.data?.departures ?? [];
  return (
    <div className="grid gap-2">
      <div>
        <h3 className="font-display text-xl leading-tight font-bold">{name}</h3>
        {subtitle && <p className="text-sm text-ink/80">{subtitle}</p>}
      </div>
      {next.loading && !next.data ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : next.error ? (
        <p className="text-sm text-muted">Couldn&apos;t load the schedule.</p>
      ) : !deps.length ? (
        <p className="text-sm text-muted">No trains in the next {next.data?.days ?? 14} days.</p>
      ) : (
        <>
          <ScheduledLabel />
          <ul className="-mx-2 grid">
            {deps.map((d) => (
              <li key={d.id}>
                <DepartureRow dep={d} net={net} station={station} now={now} onOpen={(el) => onTrip(d, el)} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
