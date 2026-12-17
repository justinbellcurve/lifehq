"use client";

import { useState } from "react";
import { ScrollRow } from "@/components/ScrollRow";
import { nearestStation, useTransitSettings, useTtcAlerts, type ShownTab } from "@/lib/transit";
import type { TransitNetwork } from "@/lib/transitTypes";
import { useCurrentLocation } from "@/lib/weather";
import type { PanelStart } from "./TransitPanel";
import { LineStatus, StationTrains } from "./ttcParts";

/**
 * The TTC tab's card: a status row per line (from the live alerts), then the home or nearest
 * station's trains in each direction. No trip planner here (that's GO Transit's); the panel has
 * the map and every alert.
 */
export function TtcCard({
  tab,
  net,
  now,
  today,
  onOpen,
  nearest: Nearest,
}: {
  tab: ShownTab;
  net: TransitNetwork | null;
  now: Date;
  today: string;
  onOpen: (opener: HTMLElement, start: PanelStart) => void;
  nearest: (p: { status: string; onEnable: () => void }) => React.ReactNode;
}) {
  const settings = useTransitSettings(tab.id);
  const location = useCurrentLocation();
  const alerts = useTtcAlerts(today);
  const [chosen, setChosen] = useState<string | null>(null);
  const views = [
    { id: "home", label: "Home" },
    { id: "nearest", label: "Nearest" },
  ];
  const view = views.some((v) => v.id === (chosen ?? settings.view)) ? (chosen ?? settings.view) : "home";
  const near = net && location.coords ? nearestStation(net.stations, location.coords.latitude, location.coords.longitude) : null;
  const station = view === "home" ? settings.home : (near?.station.id ?? null);
  const name = net?.stations.find((s) => s.id === station)?.name;
  const lines = (net?.lines ?? []).map((l) => ({ id: l.id.slice(4), color: l.color, name: l.name }));

  return (
    <div className="flex flex-1 flex-col gap-4">
      <LineStatus alerts={alerts.data} error={alerts.error} compact />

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

      <div className="min-h-40 flex-1">
        {!net ? (
          <p className="text-sm text-muted">Stations aren&apos;t available right now. It tries again in a minute.</p>
        ) : view === "nearest" && !near ? (
          <Nearest status={location.status} onEnable={location.enable} />
        ) : station && name ? (
          <div className="grid gap-2">
            <h3 className="font-display text-xl font-bold">
              {name}
              {view === "nearest" && near && <span className="ml-2 text-sm font-medium text-ink/80">{near.km < 10 ? near.km.toFixed(1) : Math.round(near.km)} km</span>}
            </h3>
            <StationTrains station={station} lines={lines} nowMs={now.getTime()} today={today} alerts={alerts.data?.alerts} />
          </div>
        ) : (
          <div className="grid justify-items-start gap-3">
            <p className="font-display text-xl font-bold">Choose your home station</p>
            <p className="text-sm text-muted">See how often trains run there, and live times where available.</p>
            <button type="button" className="btn btn-primary font-medium" aria-haspopup="dialog" onClick={(e) => onOpen(e.currentTarget, { mode: "map", settings: true })}>
              Choose a station
            </button>
          </div>
        )}
      </div>

      {/* Room for the train at the platform; the footer's buttons are solid over the platform. */}
      <div aria-hidden="true" className="h-24 shrink-0" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="btn font-medium" aria-haspopup="dialog" disabled={!net} onClick={(e) => onOpen(e.currentTarget, { mode: "map", station })}>
          Map
        </button>
        <button type="button" className="btn font-medium" aria-haspopup="dialog" disabled={!net} onClick={(e) => onOpen(e.currentTarget, { mode: "alerts" })}>
          Alerts
        </button>
      </div>
    </div>
  );
}
