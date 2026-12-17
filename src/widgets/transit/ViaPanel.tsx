"use client";

import { useState, type ReactNode, type RefObject } from "react";
import { CloseIcon, StarIcon, SwapIcon } from "@/components/icons";
import { SlidePanel, type SubView } from "@/components/SlidePanel";
import { dayIn, serviceById, stationZone, useDepartures, useNextTrains, useRides, useTransitSettings } from "@/lib/transit";
import { instantOf, type Departure, type Ride } from "@/lib/transitModel";
import type { TransitNetwork } from "@/lib/transitTypes";
import { DataNotice, ScheduledLabel } from "./parts";
import { StationSearch } from "./StationSearch";
import { TransitSettings } from "./TransitSettings";
import type { PanelStart } from "./TransitPanel";
import type { TripRef } from "./TripStops";
import { DepartureRow, RideRow, ViaTripStops } from "./viaParts";

type Mode = "planner" | "timetable";
/** In the panel's lists: up to this many of the next trains (14 days). */
const LISTED = 10;

/**
 * The VIA Rail focus view: the trip planner (direct trains only: it says when there's none) and a
 * station's timetable, each either the next trains (up to two weeks out) or one date's; a train opens
 * its full stop list in local times. Stations are found by typing a city (accents don't matter).
 */
export function ViaPanel({
  open,
  onClose,
  returnFocusRef,
  tab,
  net,
  now,
  start,
}: {
  open: boolean;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  tab: string;
  net: TransitNetwork;
  now: number;
  start: PanelStart;
}) {
  const settings = useTransitSettings(tab);
  const [mode, setMode] = useState<Mode>(start.mode === "planner" ? "planner" : "timetable");
  const [station, setStation] = useState<string | null>(start.station ?? settings.home);
  const [from, setFrom] = useState<string | null>(start.from ?? settings.home);
  const [to, setTo] = useState<string | null>(start.to ?? null);
  const [date, setDate] = useState<string | null>(null); // null: the next trains
  const [trip, setTrip] = useState<{ ref: TripRef; highlight: string[]; ride?: Ride } | null>(start.trip ?? null);
  const [showSettings, setShowSettings] = useState(!!start.settings);
  const agency = net.agencies[Object.keys(net.agencies)[0]];
  const firstDate = agency?.covers ? null : agency?.starts; // the schedule starts later
  const maxDate = agency?.last ?? undefined;

  const stack: SubView[] = [];
  if (showSettings) stack.push({ key: "settings", title: "Transit settings", content: <div className="px-2 pb-4"><TransitSettings section={tab} /></div> });
  if (trip)
    stack.push({
      key: `trip:${trip.ref.agency}:${trip.ref.trip}:${trip.ref.service}`,
      title: `Train ${trip.ref.trip}`,
      content: (
        <ViaTripStops
          trip={trip.ref}
          net={net}
          highlight={trip.highlight}
          ride={trip.ride}
          now={now}
          onStation={(id) => {
            setStation(id);
            setTrip(null);
            setMode("timetable");
          }}
        />
      ),
    });

  const dateField = (
    <div className="grid gap-1">
      <label htmlFor="via-date" className="label">
        Date
      </label>
      <div className="flex items-center gap-2">
        <input
          id="via-date"
          type="date"
          className="field field-date"
          min={firstDate ?? undefined}
          max={maxDate}
          value={date ?? ""}
          onChange={(e) => setDate(e.target.value || null)}
        />
        {date && (
          <button type="button" className="btn-ghost text-sm" onClick={() => setDate(null)}>
            Next trains
          </button>
        )}
      </div>
    </div>
  );

  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      title="VIA Rail"
      closeLabel="Close VIA Rail"
      returnFocusRef={returnFocusRef}
      size="md"
      sub={stack}
      onBack={() => (trip ? setTrip(null) : setShowSettings(false))}
    >
      <div className="grid gap-5 px-2 pb-4">
        <div role="tablist" aria-label="View" className="grid grid-cols-2 gap-1 rounded-xl bg-sunk p-1">
          {(
            [
              ["planner", "Trip planner"],
              ["timetable", "Station timetable"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              className="min-h-10 rounded-lg px-2 text-sm font-medium aria-selected:bg-surface aria-selected:shadow-sm focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => setMode(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === "planner" ? (
          <Planner
            tab={tab}
            net={net}
            now={now}
            from={from}
            to={to}
            onFrom={setFrom}
            onTo={setTo}
            date={date}
            dateField={dateField}
            onRide={(r) => setTrip({ ref: { agency: r.agency, trip: r.trip, service: r.service }, highlight: [from, to].filter((x): x is string => !!x), ride: r })}
          />
        ) : (
          <Timetable
            net={net}
            now={now}
            station={station}
            onStation={setStation}
            date={date}
            dateField={dateField}
            onTrip={(d) => setTrip({ ref: { agency: d.agency, trip: d.trip, service: d.service }, highlight: station ? [station] : [] })}
          />
        )}

        <div className="grid gap-4 border-t border-line pt-4">
          <button type="button" className="btn justify-self-start font-medium" onClick={() => setShowSettings(true)}>
            Transit settings
          </button>
          <DataNotice service={serviceById(tab)!} />
        </div>
      </div>
    </SlidePanel>
  );
}

function Planner({
  tab,
  net,
  now,
  from,
  to,
  onFrom,
  onTo,
  date,
  dateField,
  onRide,
}: {
  tab: string;
  net: TransitNetwork;
  now: number;
  from: string | null;
  to: string | null;
  onFrom: (id: string | null) => void;
  onTo: (id: string | null) => void;
  date: string | null;
  dateField: ReactNode;
  onRide: (r: Ride) => void;
}) {
  const settings = useTransitSettings(tab);
  const next = useNextTrains({ from, to }, date ? null : now, LISTED);
  const onDate = useRides(date ? from : null, to, date, Object.keys(net.agencies));
  const name = (id: string | null) => net.stations.find((s) => s.id === id)?.name ?? "…";
  const fav = from && to && from !== to ? { from, to } : null;
  const saved = fav ? settings.isFavorite(fav) : false;
  // Whether any train links them comes with the next trains; a chosen date asks for it too.
  const direct = useNextTrains({ from: date ? from : null, to: date ? to : null }, date ? now : null, 1).data?.direct ?? next.data?.direct;
  const r = date ? onDate : next;
  const rides = (date ? onDate.data?.rides : next.data?.rides) ?? [];
  const [focusFrom, setFocusFrom] = useState(0);

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-[1fr_auto] items-end gap-2 @container">
        <div className="grid gap-2">
          <StationSearch label="From" stations={net.stations} value={from} onChange={onFrom} focusKey={focusFrom} />
          <StationSearch label="To" stations={net.stations} value={to} onChange={onTo} />
        </div>
        <div className="mb-6 grid gap-1">
          <button
            type="button"
            className="icon-btn"
            aria-label="Swap From and To"
            onClick={() => {
              onFrom(to);
              onTo(from);
            }}
          >
            <SwapIcon />
          </button>
          {(from || to) && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Clear From and To"
              onClick={() => {
                onFrom(null);
                onTo(null);
                setFocusFrom((n) => n + 1);
              }}
            >
              <CloseIcon />
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        {dateField}
        {fav && (
          <button type="button" className="btn inline-flex items-center gap-1.5 font-medium" aria-pressed={saved} onClick={() => (saved ? settings.removeFavorite(fav) : settings.addFavorite(fav))}>
            <StarIcon width={18} height={18} className={saved ? "fill-sun text-sun" : ""} /> {saved ? "Saved" : "Save trip"}
          </button>
        )}
      </div>
      {!from || !to ? (
        <p className="text-sm text-muted">Choose where you&apos;re leaving from and going to.</p>
      ) : from === to ? (
        <p className="text-sm text-muted">Choose two different stations.</p>
      ) : r.loading && !rides.length ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : r.error ? (
        <p className="text-sm text-muted">Couldn&apos;t load the schedule.</p>
      ) : direct === false ? (
        <p className="rounded-xl bg-sunk px-4 py-3 text-sm">
          No direct train between {name(from)} and {name(to)}. Trips with a change of train aren&apos;t planned here yet.
        </p>
      ) : !rides.length ? (
        <p className="text-sm text-muted">{date ? `No train from ${name(from)} to ${name(to)} on ${dayIn(instantOf(date, 720, stationZone(net, from)), stationZone(net, from))}.` : `No trains in the next ${next.data?.days ?? 14} days.`}</p>
      ) : (
        <div className="grid gap-2">
          <ScheduledLabel />
          <ul className="-mx-2 grid">
            {rides.map((x) => (
              <li key={x.id}>
                <RideRow ride={x} net={net} from={from} to={to} now={now} book onOpen={() => onRide(x)} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Timetable({
  net,
  now,
  station,
  onStation,
  date,
  dateField,
  onTrip,
}: {
  net: TransitNetwork;
  now: number;
  station: string | null;
  onStation: (id: string | null) => void;
  date: string | null;
  dateField: ReactNode;
  onTrip: (d: Departure) => void;
}) {
  const next = useNextTrains({ station: date ? null : station }, now, LISTED);
  const onDate = useDepartures(date ? station : null, date, Object.keys(net.agencies));
  const r = date ? onDate : next;
  const deps = (date ? onDate.data?.departures : next.data?.departures) ?? [];
  const name = net.stations.find((s) => s.id === station)?.name;
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <StationSearch label="Station" stations={net.stations} value={station} onChange={onStation} />
        {dateField}
      </div>
      {!station ? (
        <p className="text-sm text-muted">Type a city to find its station.</p>
      ) : r.loading && !deps.length ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : r.error ? (
        <p className="text-sm text-muted">Couldn&apos;t load the schedule.</p>
      ) : !deps.length ? (
        <p className="text-sm text-muted">{date ? `No trains leave ${name} that day.` : `No trains in the next ${next.data?.days ?? 14} days.`}</p>
      ) : (
        <div className="grid gap-2">
          <p className="flex items-center justify-between">
            <span className="text-sm font-medium">{date ? `Trains leaving ${name}` : `Next trains from ${name}`}</span>
            <ScheduledLabel />
          </p>
          <ul className="-mx-2 grid">
            {deps.map((d) => (
              <li key={d.id}>
                <DepartureRow dep={d} net={net} station={station} now={now} onOpen={() => onTrip(d)} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
