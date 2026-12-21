"use client";

import { useMemo, useState } from "react";
import { LocateIcon, StarIcon } from "@/components/icons";
import { ScrollRow } from "@/components/ScrollRow";
import { nearestStops, type BusStopRow } from "@/lib/busModel";
import { useTileSummary } from "@/components/dashboard/WidgetSettingsButton";
import { clock, dateLabel, useBusNetwork, useBusStop, useTransitSettings, type ShownTab } from "@/lib/transit";
import { useCurrentLocation } from "@/lib/weather";
import { AlertBadge, StopArrivals, StopSearch, stopLine } from "./busParts";
import type { PanelStart } from "./TransitPanel";

/**
 * A bus tab's card (MiWay): chips for the saved stops and Nearest, then the shown stop's next buses
 * per route and direction ("23 Eastbound: 4, 19, 34 min"), live where a bus is on its way, with an
 * alert badge when a shown route is affected. With no stops saved it starts with the stop search and
 * Near me. Nearest is worked out here, on the device: the position is never sent.
 */
export function BusCard({ tab, now, today, onOpen }: { tab: ShownTab; now: Date; today: string; onOpen: (opener: HTMLElement, start: PanelStart) => void }) {
  const agency = tab.service.agencies[0];
  const settings = useTransitSettings(tab.id);
  const net = useBusNetwork(agency, today);
  const location = useCurrentLocation();
  const [chosen, setChosen] = useState<string | null>(null);
  // A stop picked from the search but not saved: shown until another is chosen.
  const [looking, setLooking] = useState<string | null>(null);
  const rows = useMemo(() => new Map((net.data?.stops ?? []).map((s) => [s[0], s])), [net.data]);
  const near = useMemo(() => (net.data && location.coords ? (nearestStops(net.data.stops, location.coords.latitude, location.coords.longitude, 1)[0] ?? null) : null), [net.data, location.coords]);

  const saved = settings.stops;
  const views = [...saved.map((s) => ({ id: s.id, label: s.name ?? rows.get(s.id)?.[2] ?? "Stop" })), { id: "nearest", label: "Nearest" }];
  const wanted = chosen ?? (settings.viewSet ? settings.view : null) ?? saved[0]?.id ?? null;
  const view = looking ? null : views.some((v) => v.id === wanted) ? wanted : (saved[0]?.id ?? (chosen === "nearest" ? "nearest" : null));
  const stopId = looking ?? (view === "nearest" ? (near?.stop[0] ?? null) : view);
  const row = stopId ? rows.get(stopId) : undefined;
  const stop = useBusStop(stopId);
  const nowMs = now.getTime();
  const own = saved.find((s) => s.id === stopId);
  const routes = net.data?.routes ?? [];

  // The collapsed card's line (phones): the next bus you can catch here, as a clock time (live
  // polling waits while collapsed, so "in 4 min" would go stale).
  const soonest = (stop.data?.groups ?? [])
    .flatMap((g) => g.arrivals.filter((a) => !a.cancelled && !a.skipped && a.time >= nowMs - 30_000).map((a) => ({ g, a })))
    .sort((x, y) => x.a.time - y.a.time)[0];
  const stopName = row ? (own?.name ?? row[2]) : null;
  useTileSummary(stopName ? (soonest ? `${stopName}: ${soonest.g.title} at ${clock(soonest.a.time)}` : stopName) : saved.length ? null : "No stops saved yet");

  const pick = (s: BusStopRow) => {
    setLooking(saved.some((x) => x.id === s[0]) ? null : s[0]);
    if (saved.some((x) => x.id === s[0])) setChosen(s[0]);
  };

  return (
    <div className="flex flex-1 flex-col gap-4">
      {(saved.length > 0 || view === "nearest") && (
        <ScrollRow className="-mx-1 -my-1 gap-1.5 px-1 py-1" role="group" aria-label="Show" current={view ?? undefined}>
          {views.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              className="min-h-8 shrink-0 cursor-pointer rounded-full border border-line bg-sunk px-3 py-1 text-xs font-medium whitespace-nowrap hover:border-ink/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg"
              onClick={() => {
                setLooking(null);
                setChosen(v.id);
              }}
            >
              {v.label}
            </button>
          ))}
        </ScrollRow>
      )}

      <div className="min-h-40 flex-1">
        {!net.data ? (
          <p className="text-sm text-ink/80">{net.error ? "The schedule isn’t available right now. It tries again in a minute." : "Loading…"}</p>
        ) : !net.data.covers && net.data.starts ? (
          <p className="text-sm text-ink/80">The next schedule starts {dateLabel(net.data.starts)}.</p>
        ) : view === "nearest" && !near ? (
          <NearMe status={location.status} onEnable={location.enable} />
        ) : row ? (
          <div className="grid gap-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display text-xl leading-tight font-bold">{own?.name ?? row[2]}</h3>
                <p className="text-xs font-medium text-ink/75">
                  {own?.name && `${row[2]} · `}
                  {stopLine(row)}
                  {view === "nearest" && near && ` · ${near.km < 1 ? `${Math.round(near.km * 1000)} m` : `${near.km.toFixed(1)} km`} away`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {stop.data?.alerts && <AlertBadge alerts={stop.data.alerts} onOpen={(el) => onOpen(el, { mode: "alerts", stop: stopId })} />}
                {!own && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Save ${row[2]} (${stopLine(row)})`}
                    onClick={() => {
                      settings.addStop(row[0]);
                      setLooking(null);
                      setChosen(row[0]);
                    }}
                  >
                    <StarIcon width={20} height={20} />
                  </button>
                )}
              </div>
            </div>
            <StopArrivals view={stop.data} error={stop.error} nowMs={nowMs} routes={routes} onRoute={(route, el) => onOpen(el, { mode: "routes", route: `${agency}:${route}`, stop: stopId })} />
            {looking && (
              <button type="button" className="btn justify-self-start py-1.5 text-sm font-medium" onClick={() => setLooking(null)}>
                Back to {saved.length ? "my stops" : "search"}
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-3">
            <StopSearch stops={net.data.stops} onPick={pick} label="Find your stop">
              <p className="text-sm text-ink/80">Save the stops you use to see their next buses here.</p>
            </StopSearch>
            <button
              type="button"
              className="btn inline-flex items-center gap-1.5 justify-self-start font-medium"
              onClick={() => {
                setChosen("nearest");
                if (location.status === "off") location.enable();
              }}
            >
              <LocateIcon width={18} height={18} /> Near me
            </button>
          </div>
        )}
      </div>

      {/* Room for the street and the bus; the footer's buttons are solid over the sidewalk. */}
      <div aria-hidden="true" className="h-14 shrink-0" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="btn font-medium" aria-haspopup="dialog" disabled={!net.data} onClick={(e) => onOpen(e.currentTarget, { mode: "stops" })}>
          Stops
        </button>
        <button type="button" className="btn font-medium" aria-haspopup="dialog" disabled={!net.data} onClick={(e) => onOpen(e.currentTarget, { mode: "routes" })}>
          Routes
        </button>
        <button type="button" className="btn font-medium" aria-haspopup="dialog" disabled={!stopId} onClick={(e) => onOpen(e.currentTarget, { mode: "timetable", stop: stopId, date: today })}>
          Timetable
        </button>
      </div>
    </div>
  );
}

function NearMe({ status, onEnable }: { status: string; onEnable: () => void }) {
  if (status === "locating") return <p className="text-sm text-ink/80">Finding the nearest stop…</p>;
  if (status === "denied" || status === "unavailable")
    return <p className="text-sm text-ink/80">Your location isn&apos;t available. Allow it in your browser&apos;s settings, or find a stop.</p>;
  return (
    <div className="grid justify-items-start gap-3">
      <p className="font-display text-xl font-bold">Nearest stop</p>
      <p className="text-sm text-ink/80">Uses your location to find the closest stop. It stays on this device and is never sent anywhere.</p>
      <button type="button" className="btn inline-flex items-center gap-1.5 font-medium" onClick={onEnable}>
        <LocateIcon width={18} height={18} /> Use my location
      </button>
    </div>
  );
}
