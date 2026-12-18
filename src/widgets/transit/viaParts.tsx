"use client";

import { ExternalIcon } from "@/components/icons";
import { clockIn, dateIn, dayIn, longDuration, stationZone, useTrip, zoneAbbr } from "@/lib/transit";
import { differentClocks, extraDays, plusDays, type Departure, type Ride } from "@/lib/transitModel";
import { TRANSIT_SERVICES } from "@/lib/transitServices";
import type { TransitNetwork } from "@/lib/transitTypes";
import { ScheduledLabel } from "./parts";
import type { TripRef } from "./TripStops";

/*
 * Intercity rows (VIA Rail): every time in its station's own zone, with the zone ("PT") when a trip
 * crosses zones, "+N days" on a later arrival, durations from real elapsed time, and the date whenever
 * it isn't today there (trains can be days apart).
 */

/** "Fri, Dec 19" when that isn't today in the station's zone, else null. */
export function dayUnlessToday(ms: number, zone: string, now: number) {
  return dateIn(ms, zone) === dateIn(now, zone) ? null : dayIn(ms, zone);
}

/** The departure and arrival times of a trip, each in its own zone. */
export function RideTimes({ ride, net, from, to }: { ride: Ride; net: TransitNetwork; from: string; to: string }) {
  const fz = stationZone(net, from);
  const tz = stationZone(net, to);
  const crosses = differentClocks(ride.dep, fz, tz);
  const days = extraDays(ride.dep, fz, ride.arr, tz);
  return (
    <span className="font-semibold tabular-nums">
      {/* Real spaces between the parts, so they read (and copy) as "9:55 a.m. ET → 8:00 a.m. PT +4 days". */}
      {clockIn(ride.dep, fz)}
      {crosses && <> <span className="text-xs font-medium text-muted">{zoneAbbr(ride.dep, fz)}</span></>}{" "}
      <span className="font-normal text-muted">→</span> {clockIn(ride.arr, tz)}
      {crosses && <> <span className="text-xs font-medium text-muted">{zoneAbbr(ride.arr, tz)}</span></>}
      {days > 0 && <> <span className="ml-0.5 rounded-full bg-sunk px-1.5 py-0.5 text-xs font-semibold text-ink">{plusDays(days)}</span></>}
    </span>
  );
}

/** The operator of an agency's trains (its name and website), from the service registry. */
const operatorOf = (agency: string) => TRANSIT_SERVICES.find((s) => s.agencies.includes(agency));

/**
 * Book one train on the operator's site, in a new tab: its ticket search for this train and these two
 * stations, or the site's home page when the feed lacks an ID. Gone once the train has left. Never
 * prices or availability: those stay on the operator's site.
 */
export function BookLink({ ride, net, from, to, now, wide = false }: { ride: Ride; net: TransitNetwork; from: string; to: string; now: number; wide?: boolean }) {
  const op = operatorOf(ride.agency);
  const href = ride.book ?? op?.site;
  if (!href || now >= ride.dep) return null;
  const name = (id: string) => net.stations.find((s) => s.id === id)?.name ?? id;
  const label = `Book train ${ride.trip}, ${name(from)} to ${name(to)}, on ${op?.name ?? "the operator's site"} (opens in a new tab)`;
  return wide ? (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="btn btn-primary inline-flex items-center gap-1.5 justify-self-start font-medium">
      Book on {op?.name} <ExternalIcon width={16} height={16} aria-hidden="true" />
    </a>
  ) : (
    // A pill the height of the row's first line, in a bigger tap area (negative margin: the row doesn't grow).
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="group -m-2 inline-flex rounded-full p-2 focus-visible:outline-none">
      <span className="inline-flex h-6 items-center gap-1 rounded-full border border-line bg-surface px-2.5 text-xs font-semibold group-hover:border-ink/40 group-focus-visible:outline-2 group-focus-visible:outline-accent">
        Book <ExternalIcon width={13} height={13} aria-hidden="true" />
      </span>
    </a>
  );
}

/**
 * One trip between two stations: train number and its date when not today, times and duration. Tapping
 * it opens the train's stops; Book (when `book`) sits beside it, never inside the button.
 */
export function RideRow({ ride, net, from, to, now, onOpen, book = false }: { ride: Ride; net: TransitNetwork; from: string; to: string; now: number; onOpen?: (el: HTMLElement) => void; book?: boolean }) {
  const day = dayUnlessToday(ride.dep, stationZone(net, from), now);
  const link = book ? <BookLink ride={ride} net={net} from={from} to={to} now={now} /> : null;
  const body = (
    <>
      {/* A narrow card puts the trip time on the train's line (it would take a line of its own under the times). */}
      <span className={`flex min-h-6 flex-wrap items-center text-sm ${link ? "pr-20" : ""}`}>
        <span className="font-medium">Train {ride.trip}</span>
        {day && <span className="whitespace-pre text-muted"> · {day}</span>}
        <span className="whitespace-pre text-muted @md:hidden" data-duration>
          {" · "}
          {longDuration(ride.minutes)}
        </span>
      </span>
      <span className="flex w-full flex-wrap items-baseline justify-between gap-x-3">
        <RideTimes ride={ride} net={net} from={from} to={to} />
        <span className="hidden text-sm text-muted @md:inline" data-duration>
          {longDuration(ride.minutes)}
        </span>
      </span>
    </>
  );
  const cls = "grid w-full gap-0.5 rounded-lg px-2 py-2 text-left";
  return (
    <div className="relative">
      {onOpen ? (
        <button type="button" className={`${cls} cursor-pointer hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent`} onClick={(e) => onOpen(e.currentTarget)}>
          {body}
        </button>
      ) : (
        <div className={cls}>{body}</div>
      )}
      {link && <span className="absolute top-2 right-2 flex">{link}</span>}
    </div>
  );
}

/** One departure from a station: train number and destination, time (and date when not today). */
export function DepartureRow({ dep, net, station, now, onOpen }: { dep: Departure; net: TransitNetwork; station: string; now: number; onOpen?: (el: HTMLElement) => void }) {
  const zone = stationZone(net, station);
  const day = dayUnlessToday(dep.dep, zone, now);
  const body = (
    <>
      <span className="w-[5.5rem] shrink-0 font-semibold whitespace-nowrap tabular-nums">{clockIn(dep.dep, zone)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">
          Train {dep.trip} <span className="text-muted">to</span> {dep.dest}
        </span>
        {day && <span className="block text-sm text-muted">{day}</span>}
      </span>
    </>
  );
  const cls = "flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left";
  return onOpen ? (
    <button type="button" className={`${cls} cursor-pointer hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent`} onClick={(e) => onOpen(e.currentTarget)}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/**
 * Every stop of one train in local time: the zone shown at the start and wherever the clocks change,
 * "+N days" from the day it left, a long stop's arrival and departure, request stops marked.
 */
export function ViaTripStops({
  trip,
  net,
  highlight = [],
  onStation,
  ride,
  now,
}: {
  trip: TripRef;
  net: TransitNetwork;
  highlight?: string[];
  onStation: (id: string) => void;
  /** Opened from a trip between two stations (highlight = [from, to]): offers to book it. */
  ride?: Ride;
  now: number;
}) {
  const { data, loading, error } = useTrip(trip);
  const name = (id: string) => net.stations.find((s) => s.id === id)?.name ?? id;
  if (loading) return <p className="px-2 text-sm text-muted">Loading…</p>;
  if (error || !data) return <p className="px-2 text-sm text-muted">Couldn&apos;t load this train.</p>;
  const first = data.stops[0];
  const startZone = stationZone(net, first.station);
  const startMs = first.dep ?? first.arr!;
  const line = net.lines.find((l) => l.id === data.line);

  return (
    <div className="grid gap-4 px-2 pb-4">
      <div className="grid gap-1">
        <p className="font-display text-lg font-bold">
          Train {data.trip} to {data.dest}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
          {line && <span>{line.name}</span>}
          <span>Leaves {dayIn(startMs, startZone)}</span>
          <ScheduledLabel />
        </p>
        {ride && highlight.length === 2 && (
          <div className="mt-2 grid">
            <BookLink ride={ride} net={net} from={highlight[0]} to={highlight[1]} now={now} wide />
          </div>
        )}
      </div>
      <ol className="grid" aria-label="Stops">
        {data.stops.map((s, i) => {
          const zone = stationZone(net, s.station);
          const time = s.arr ?? s.dep!;
          // The zone at the start and wherever its name changes ("PT", "MT", "CST", "CT", "ET").
          const abbr = zoneAbbr(time, zone);
          const prev = i > 0 ? data.stops[i - 1] : null;
          const showZone = !prev || zoneAbbr(prev.arr ?? prev.dep!, stationZone(net, prev.station)) !== abbr;
          const days = extraDays(startMs, startZone, time, zone);
          const marked = highlight.includes(s.station);
          const longStop = s.arr && s.dep && s.dep - s.arr >= 5 * 60_000;
          return (
            <li key={`${s.station}-${i}`} className="relative pl-7">
              <span aria-hidden="true" className={`absolute left-[9px] w-1 bg-ink/40 ${i === 0 ? "top-1/2" : "top-0"} ${i === data.stops.length - 1 ? "bottom-1/2" : "bottom-0"}`} />
              <span aria-hidden="true" className={`absolute top-1/2 left-1 size-3.5 -translate-y-1/2 rounded-full border-[3px] border-ink/60 ${marked ? "bg-ink" : "bg-bg"}`} />
              <button
                type="button"
                className={`flex min-h-11 w-full items-start gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent ${marked ? "font-semibold" : ""}`}
                onClick={() => onStation(s.station)}
              >
                <span className="grid w-[6.5rem] shrink-0 tabular-nums">
                  <span className="whitespace-nowrap">
                    {clockIn(longStop ? s.dep! : time, zone)}
                    {showZone && <> <span className="text-xs font-medium text-muted">{abbr}</span></>}
                  </span>
                  {days > 0 && <span className="text-xs font-medium text-muted">{plusDays(days)}</span>}
                </span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate">{name(s.station)}</span>
                  <span className="flex flex-wrap gap-x-2 text-xs font-normal text-muted">
                    {longStop && <span>Arrives {clockIn(s.arr!, zone)}</span>}
                    {s.request && <span>Request stop</span>}
                    {s.noPickup && <span>Getting off only</span>}
                    {s.noDropOff && <span>Boarding only</span>}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
