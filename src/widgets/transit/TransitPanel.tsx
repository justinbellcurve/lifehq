"use client";

import { useState, type RefObject } from "react";
import { StarIcon, SwapIcon } from "@/components/icons";
import { SlidePanel, type SubView } from "@/components/SlidePanel";
import { clock, duration, serviceById, useDepartures, useRides, useTransitSettings } from "@/lib/transit";
import type { Departure, Ride } from "@/lib/transitModel";
import type { TransitNetwork } from "@/lib/transitTypes";
import { LineDiagram } from "./LineDiagram";
import { DataNotice, ExpressBadge, groupDepartures, LineDot, ScheduledLabel, StationSelect } from "./parts";
import { TransitSettings } from "./TransitSettings";
import { TripStops, type TripRef } from "./TripStops";

/** GO Transit: timetable, trip planner, lines. TTC: map, alerts. */
export type PanelMode = "timetable" | "planner" | "lines" | "map" | "alerts" | "stops" | "routes";
export interface PanelStart {
  mode: PanelMode;
  station?: string | null;
  from?: string | null;
  to?: string | null;
  /** A train to open on: `ride` when it came from a trip between two stations (its Book link). */
  trip?: { ref: TripRef; highlight: string[]; ride?: Ride } | null;
  settings?: boolean;
  /** Bus tabs: a stop or route to open on ("miway:1234", "miway:23"). */
  stop?: string | null;
  route?: string | null;
  date?: string;
}

const MODES: { id: PanelMode; label: string }[] = [
  { id: "timetable", label: "Timetable" },
  { id: "planner", label: "Trip planner" },
  { id: "lines", label: "Lines" },
];

/**
 * The Transit focus view: any station's timetable for a date (by direction, or by line at the hub),
 * station to station (only trains that stop at both, through trains included), and line diagrams.
 * A train opens its stops; Settings opens the widget's settings. Mounted fresh for each opening.
 */
export function TransitPanel({
  open,
  onClose,
  returnFocusRef,
  tab,
  net,
  now,
  today,
  start,
}: {
  open: boolean;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  /** The card's current tab: the panel shows its service (`net` is already narrowed to it). */
  tab: string;
  net: TransitNetwork;
  now: number;
  today: string;
  start: PanelStart;
}) {
  const settings = useTransitSettings(tab);
  const [mode, setMode] = useState<PanelMode>(MODES.some((m) => m.id === start.mode) ? start.mode : "timetable");
  const [station, setStation] = useState<string | null>(start.station ?? settings.home);
  const [date, setDate] = useState(today);
  const [filter, setFilter] = useState("all");
  const [from, setFrom] = useState<string | null>(start.from ?? settings.home);
  const [to, setTo] = useState<string | null>(start.to ?? null);
  const [lineId, setLineId] = useState<string | null>(net.stations.find((s) => s.id === (start.station ?? settings.home))?.lines[0] ?? net.lines[0]?.id ?? null);
  const [trip, setTrip] = useState<{ ref: TripRef; highlight: string[] } | null>(start.trip ?? null);
  const [showSettings, setShowSettings] = useState(!!start.settings);

  const maxDate = Object.values(net.agencies).reduce<string | null>((m, a) => (a.last && (!m || a.last > m) ? a.last : m), null) ?? today;
  const line = net.lines.find((l) => l.id === lineId) ?? net.lines[0];

  const openStation = (id: string) => {
    setStation(id);
    setFilter("all");
    setTrip(null);
    setMode("timetable");
  };

  const stack: SubView[] = [];
  if (showSettings) stack.push({ key: "settings", title: "Transit settings", content: <div className="px-2 pb-4"><TransitSettings /></div> });
  if (trip)
    stack.push({
      key: `trip:${trip.ref.agency}:${trip.ref.trip}:${trip.ref.service}`,
      title: "Train",
      content: (
        <TripStops
          trip={trip.ref}
          net={net}
          highlight={trip.highlight}
          onContinue={(ref) => setTrip({ ref, highlight: trip.highlight })}
          onStation={openStation}
        />
      ),
    });

  const dateField = (
    <div className="grid gap-1">
      <label htmlFor="transit-date" className="label">
        Date
      </label>
      <input id="transit-date" type="date" className="field field-date" min={today} max={maxDate} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
    </div>
  );

  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      title="Transit"
      closeLabel="Close transit"
      returnFocusRef={returnFocusRef}
      size="md"
      sub={stack}
      onBack={() => (trip ? setTrip(null) : setShowSettings(false))}
    >
      <div className="grid gap-5 px-2 pb-4">
        <div role="tablist" aria-label="View" className="grid grid-cols-3 gap-1 rounded-xl bg-sunk p-1">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              className="min-h-10 rounded-lg px-2 text-sm font-medium aria-selected:bg-surface aria-selected:shadow-sm focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => setMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === "timetable" && (
          <Timetable
            net={net}
            now={now}
            today={today}
            station={station}
            onStation={(id) => {
              setStation(id);
              setFilter("all");
            }}
            date={date}
            dateField={dateField}
            filter={filter}
            onFilter={setFilter}
            onTrip={(d) => setTrip({ ref: { agency: d.agency, trip: d.trip, service: d.service }, highlight: station ? [station] : [] })}
          />
        )}
        {mode === "planner" && (
          <Planner
            tab={tab}
            net={net}
            now={now}
            today={today}
            from={from}
            to={to}
            onFrom={setFrom}
            onTo={setTo}
            date={date}
            dateField={dateField}
            onRide={(r) => setTrip({ ref: { agency: r.agency, trip: r.trip, service: r.service }, highlight: [from, to].filter((x): x is string => !!x) })}
          />
        )}
        {mode === "lines" && line && (
          <div className="grid gap-4">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Line">
              {net.lines.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={l.id === line.id}
                  className="btn inline-flex min-h-10 items-center gap-2 py-1 text-sm aria-pressed:border-ink aria-pressed:font-semibold"
                  onClick={() => setLineId(l.id)}
                >
                  <LineDot line={l} /> {l.name}
                </button>
              ))}
            </div>
            <LineDiagram line={line} net={net} current={station} onStation={openStation} />
          </div>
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

function Timetable({
  net,
  now,
  today,
  station,
  onStation,
  date,
  dateField,
  filter,
  onFilter,
  onTrip,
}: {
  net: TransitNetwork;
  now: number;
  today: string;
  station: string | null;
  onStation: (id: string | null) => void;
  date: string;
  dateField: React.ReactNode;
  filter: string;
  onFilter: (f: string) => void;
  onTrip: (d: Departure) => void;
}) {
  const [earlier, setEarlier] = useState(false);
  const deps = useDepartures(station, date, Object.keys(net.agencies));
  const all = deps.data?.departures ?? [];
  const groups = station ? groupDepartures(all, station, net) : [];
  const shown = filter === "all" ? all : (groups.find((g) => g.key === filter)?.items ?? []);
  const past = date === today ? shown.filter((d) => d.dep < now - 30_000) : [];
  const list = earlier ? shown : shown.filter((d) => !past.includes(d));
  const lines = new Map(net.lines.map((l) => [l.id, l]));
  const multiLine = (net.stations.find((s) => s.id === station)?.lines.length ?? 0) > 1;

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <StationSelect label="Station" stations={net.stations} value={station} onChange={onStation} />
        {dateField}
      </div>
      {station && groups.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={net.hub === null ? "Line and direction" : station === net.hub ? "Line" : "Direction"}>
          {[{ key: "all", label: "All", line: undefined }, ...groups].map((g) => (
            <button
              key={g.key}
              type="button"
              aria-pressed={filter === g.key}
              className="btn inline-flex min-h-10 items-center gap-2 py-1 text-sm aria-pressed:border-ink aria-pressed:font-semibold"
              onClick={() => onFilter(g.key)}
            >
              {g.line && <LineDot line={g.line} />}
              {g.label}
            </button>
          ))}
        </div>
      )}
      {!station ? (
        <p className="text-sm text-muted">Choose a station to see its trains.</p>
      ) : deps.loading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : deps.error ? (
        <p className="text-sm text-muted">Couldn&apos;t load the schedule.</p>
      ) : deps.data?.stale.length && !all.length ? (
        <p className="rounded-xl bg-sunk px-4 py-3 text-sm">The schedule doesn&apos;t cover this date yet. It&apos;s updated daily.</p>
      ) : !shown.length ? (
        <p className="text-sm text-muted">No trains scheduled.</p>
      ) : (
        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <ScheduledLabel />
            {past.length > 0 && (
              <button type="button" className="btn-ghost text-sm" onClick={() => setEarlier(!earlier)}>
                {earlier ? "Hide earlier trains" : `Show ${past.length} earlier`}
              </button>
            )}
          </div>
          <ul className="grid">
            {list.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent ${past.includes(d) ? "text-muted" : ""}`}
                  onClick={() => onTrip(d)}
                >
                  <span className="w-[5.5rem] shrink-0 whitespace-nowrap font-semibold tabular-nums">{clock(d.dep)}</span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5">
                    {multiLine && <LineDot line={lines.get(d.line)} />}
                    <span className="truncate">{d.dest}</span>
                    {d.express && <ExpressBadge />}
                    {d.continues && <span className="text-xs text-muted">continues as {lines.get(d.continues.line)?.name}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Planner({
  tab,
  net,
  now,
  today,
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
  today: string;
  from: string | null;
  to: string | null;
  onFrom: (id: string | null) => void;
  onTo: (id: string | null) => void;
  date: string;
  dateField: React.ReactNode;
  onRide: (r: Ride) => void;
}) {
  const settings = useTransitSettings(tab);
  const [earlier, setEarlier] = useState(false);
  const rides = useRides(from, to, date, Object.keys(net.agencies));
  const all = rides.data?.rides ?? [];
  const past = date === today ? all.filter((r) => r.dep < now - 30_000) : [];
  const list = earlier ? all : all.filter((r) => !past.includes(r));
  const lines = new Map(net.lines.map((l) => [l.id, l]));
  const fav = from && to && from !== to ? { from, to } : null;
  const saved = fav ? settings.isFavorite(fav) : false;

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
        <StationSelect label="From" stations={net.stations} value={from} onChange={onFrom} />
        <button
          type="button"
          className="icon-btn mb-0.5"
          aria-label="Swap From and To"
          onClick={() => {
            onFrom(to);
            onTo(from);
          }}
        >
          <SwapIcon className="rotate-90" />
        </button>
        <StationSelect label="To" stations={net.stations} value={to} onChange={onTo} />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        {dateField}
        {fav && (
          <button
            type="button"
            className="btn inline-flex items-center gap-1.5 font-medium"
            aria-pressed={saved}
            onClick={() => (saved ? settings.removeFavorite(fav) : settings.addFavorite(fav))}
          >
            <StarIcon width={18} height={18} className={saved ? "fill-sun text-sun" : ""} /> {saved ? "Saved" : "Save trip"}
          </button>
        )}
      </div>
      {!from || !to ? (
        <p className="text-sm text-muted">Choose where you&apos;re leaving from and going to.</p>
      ) : from === to ? (
        <p className="text-sm text-muted">Choose two different stations.</p>
      ) : rides.loading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : rides.error ? (
        <p className="text-sm text-muted">Couldn&apos;t load the schedule.</p>
      ) : rides.data?.stale.length && !all.length ? (
        <p className="rounded-xl bg-sunk px-4 py-3 text-sm">The schedule doesn&apos;t cover this date yet. It&apos;s updated daily.</p>
      ) : !all.length ? (
        <p className="text-sm text-muted">No direct train stops at both stations on this date.</p>
      ) : (
        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <ScheduledLabel />
            {past.length > 0 && (
              <button type="button" className="btn-ghost text-sm" onClick={() => setEarlier(!earlier)}>
                {earlier ? "Hide earlier trains" : `Show ${past.length} earlier`}
              </button>
            )}
          </div>
          <ul className="grid">
            {list.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className={`flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg px-2 py-1.5 text-left hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent ${past.includes(r) ? "text-muted" : ""}`}
                  onClick={() => onRide(r)}
                >
                  <span className="font-semibold tabular-nums">
                    {clock(r.dep)} <span className="font-normal text-muted">→</span> {clock(r.arr)}
                  </span>
                  <span className="text-sm text-muted">{duration(r.minutes)}</span>
                  {r.express && <ExpressBadge />}
                  {r.via && (
                    <span className="flex items-center gap-1 text-xs text-muted">
                      <LineDot line={lines.get(r.via)} className="size-2" /> continues as {lines.get(r.via)?.name}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
