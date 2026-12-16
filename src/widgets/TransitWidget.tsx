"use client";

import { useRef, useState } from "react";
import { LocateIcon } from "@/components/icons";
import { favId, nearestStation, transitToday, useNetwork, useTransitSettings } from "@/lib/transit";
import { useNow } from "@/lib/useNow";
import { useCurrentLocation } from "@/lib/weather";
import { StationBoard, TripBoard } from "./transit/boards";
import { TransitPanel, type PanelStart } from "./transit/TransitPanel";

/**
 * Transit: the next scheduled trains (never live) at your home station, the nearest station (opt-in
 * location, worked out on this device only) or a favourite trip, switched with the chips on top
 * (the default comes from settings). Tapping a train opens its stops; Timetable and Trip planner
 * open the focus view.
 */
export function TransitWidget() {
  const now = useNow();
  const today = now ? transitToday(now) : null;
  const network = useNetwork(today);
  const net = network.data;
  const settings = useTransitSettings();
  const location = useCurrentLocation();
  const [chosen, setChosen] = useState<string | null>(null);
  const [swapped, setSwapped] = useState<Record<string, boolean>>({});

  const openerRef = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const [start, setStart] = useState<PanelStart>({ mode: "timetable" });
  function openPanel(opener: HTMLElement, s: PanelStart) {
    openerRef.current = opener;
    setStart(s);
    setSession((n) => n + 1);
    setOpen(true);
  }

  const favs = settings.favorites;
  const name = (id: string) => net?.stations.find((s) => s.id === id)?.name ?? "…";
  const views = [{ id: "home", label: "Home" }, { id: "nearest", label: "Nearest" }, ...favs.map((f) => ({ id: favId(f), label: `${name(f.from)} → ${name(f.to)}` }))];
  const wanted = chosen ?? settings.view;
  const view = views.some((v) => v.id === wanted) ? wanted : "home";
  const near = net && location.coords ? nearestStation(net.stations, location.coords.latitude, location.coords.longitude) : null;
  const fav = favs.find((f) => favId(f) === view);
  const trip = fav && (swapped[favId(fav)] ? { from: fav.to, to: fav.from } : fav);
  const shownStation = view === "home" ? settings.home : view === "nearest" ? (near?.station.id ?? null) : null;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Show">
        {views.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={view === v.id}
            className="btn min-h-9 shrink-0 py-1 text-sm whitespace-nowrap aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg"
            onClick={() => setChosen(v.id)}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div className="min-h-48 flex-1">
        {!now || !today || network.loading ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : !net ? (
          <p className="text-sm text-muted">The schedule isn&apos;t available right now. It tries again in a minute.</p>
        ) : view === "nearest" && !near ? (
          <Nearest status={location.status} onEnable={location.enable} />
        ) : trip ? (
          <TripBoard
            from={trip.from}
            to={trip.to}
            net={net}
            now={now.getTime()}
            today={today}
            onSwap={() => setSwapped((s) => ({ ...s, [favId(fav!)]: !s[favId(fav!)] }))}
            onRide={(r, el) =>
              openPanel(el, { mode: "planner", from: trip.from, to: trip.to, trip: { ref: { agency: r.agency, trip: r.trip, service: r.service }, highlight: [trip.from, trip.to] } })
            }
          />
        ) : shownStation ? (
          <StationBoard
            station={shownStation}
            net={net}
            now={now.getTime()}
            today={today}
            subtitle={view === "nearest" && near ? `Nearest station · ${near.km < 10 ? near.km.toFixed(1) : Math.round(near.km)} km` : undefined}
            onTrip={(d, el) => openPanel(el, { mode: "timetable", station: shownStation, trip: { ref: { agency: d.agency, trip: d.trip, service: d.service }, highlight: [shownStation] } })}
          />
        ) : (
          <div className="grid justify-items-start gap-3">
            <p className="font-display text-xl font-bold">Choose your home station</p>
            <p className="text-sm text-muted">See its next trains here, and save the trips you take most.</p>
            <button type="button" className="btn btn-primary font-medium" aria-haspopup="dialog" onClick={(e) => openPanel(e.currentTarget, { mode: "timetable", settings: true })}>
              Choose a station
            </button>
          </div>
        )}
      </div>

      <div className="-mx-2 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-line pt-2">
        <button
          type="button"
          className="btn-ghost min-h-11 px-2 font-medium"
          aria-haspopup="dialog"
          disabled={!net}
          onClick={(e) => openPanel(e.currentTarget, { mode: "timetable", station: shownStation ?? trip?.from })}
        >
          Timetable
        </button>
        <button
          type="button"
          className="btn mr-2 font-medium"
          aria-haspopup="dialog"
          disabled={!net}
          onClick={(e) => openPanel(e.currentTarget, { mode: "planner", from: trip?.from ?? shownStation, to: trip?.to })}
        >
          Plan a trip
        </button>
      </div>

      {net && now && today && (
        <TransitPanel key={session} open={open} onClose={() => setOpen(false)} returnFocusRef={openerRef} net={net} now={now.getTime()} today={today} start={start} />
      )}
    </div>
  );
}

function Nearest({ status, onEnable }: { status: string; onEnable: () => void }) {
  if (status === "locating") return <p className="text-sm text-muted">Finding the nearest station…</p>;
  if (status === "denied" || status === "unavailable")
    return <p className="text-sm text-muted">Your location isn&apos;t available. Allow it in your browser&apos;s settings, or use Home.</p>;
  return (
    <div className="grid justify-items-start gap-3">
      <p className="font-display text-xl font-bold">Nearest station</p>
      <p className="text-sm text-muted">Uses your location to find the closest station. It stays on this device and is never sent anywhere.</p>
      <button type="button" className="btn inline-flex items-center gap-1.5 font-medium" onClick={onEnable}>
        <LocateIcon width={18} height={18} /> Use my location
      </button>
    </div>
  );
}
