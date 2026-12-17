"use client";

import { useState, type RefObject } from "react";
import { SlidePanel, type SubView } from "@/components/SlidePanel";
import { useTransitSettings, useTtcAlerts } from "@/lib/transit";
import { serviceById } from "@/lib/transitServices";
import type { TransitNetwork, TtcAlerts } from "@/lib/transitTypes";
import { DataNotice, StationSelect } from "./parts";
import type { PanelStart } from "./TransitPanel";
import { TransitSettings } from "./TransitSettings";
import { alertWhen, LineBadge, LineStatus, StationTrains } from "./ttcParts";
import { TtcMap } from "./TtcMap";

/**
 * The TTC tab's focus view: our own map (tap a station for its trains; closures from current alerts
 * drawn on it) and the list of current and planned alerts. No trip planner on this tab.
 */
export function TtcPanel({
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
  tab: string;
  net: TransitNetwork;
  now: number;
  today: string;
  start: PanelStart;
}) {
  const settings = useTransitSettings(tab);
  const alerts = useTtcAlerts(today);
  const [mode, setMode] = useState<"map" | "alerts">(start.mode === "alerts" ? "alerts" : "map");
  const [station, setStation] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(!!start.settings);
  const service = serviceById("ttc")!;
  const lines = net.lines.map((l) => ({ id: l.id.slice(4), color: l.color, name: l.name }));
  const stationName = (id: string) => net.stations.find((s) => s.id === id)?.name ?? "Station";

  const stack: SubView[] = [];
  if (showSettings) stack.push({ key: "settings", title: "Transit settings", content: <div className="px-2 pb-4"><TransitSettings /></div> });
  if (station)
    stack.push({
      key: `station:${station}`,
      title: stationName(station),
      content: (
        <div className="grid gap-5 px-2 pb-4">
          <StationTrains station={station} lines={lines} nowMs={now} today={today} alerts={alerts.data?.alerts} />
          {settings.home === station ? (
            <p className="text-sm text-muted">This is your home station.</p>
          ) : (
            <button type="button" className="btn justify-self-start font-medium" onClick={() => settings.setHome(station)}>
              Make this my home station
            </button>
          )}
          <DataNotice service={service} />
        </div>
      ),
    });

  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      title="TTC"
      closeLabel="Close TTC"
      returnFocusRef={returnFocusRef}
      size="md"
      sub={stack}
      onBack={() => (station ? setStation(null) : setShowSettings(false))}
    >
      <div className="grid gap-5 px-2 pb-4">
        <div role="tablist" aria-label="View" className="grid grid-cols-2 gap-1 rounded-xl bg-sunk p-1">
          {(["map", "alerts"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              className="min-h-10 rounded-lg px-2 text-sm font-medium aria-selected:bg-surface aria-selected:shadow-sm focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => setMode(m)}
            >
              {m === "map" ? "Map" : "Alerts"}
            </button>
          ))}
        </div>

        {mode === "map" ? (
          <div className="grid gap-4">
            <LineStatus alerts={alerts.data} error={alerts.error} />
            <StationSelect label="Find a station" stations={net.stations} value={null} onChange={(id) => id && setStation(id)} placeholder="Choose a station" />
            <TtcMap net={net} alerts={alerts.data?.alerts ?? []} current={start.station ?? settings.home} onStation={setStation} />
          </div>
        ) : (
          <AlertList alerts={alerts.data} error={alerts.error} />
        )}

        <div className="grid gap-4 border-t border-line pt-4">
          <button type="button" className="btn justify-self-start font-medium" onClick={() => setShowSettings(true)}>
            Transit settings
          </button>
          <DataNotice service={service} />
        </div>
      </div>
    </SlidePanel>
  );
}

function AlertList({ alerts, error }: { alerts: TtcAlerts | null; error: boolean }) {
  if (!alerts) return <p className="text-sm text-muted">{error ? "Alerts are unavailable right now. Service may be affected." : "Checking service alerts…"}</p>;
  const groups = [
    { id: "current", title: "Now", items: alerts.alerts.filter((a) => a.timing === "current"), empty: "No alerts on the subway or LRT lines right now." },
    { id: "planned", title: "Planned", items: alerts.alerts.filter((a) => a.timing === "planned"), empty: "No planned changes announced." },
  ];
  return (
    <div className="grid gap-6">
      {groups.map((g) => (
        <section key={g.id} className="grid gap-2" aria-labelledby={`ttc-alerts-${g.id}`}>
          <h3 id={`ttc-alerts-${g.id}`} className="font-display text-lg font-bold">
            {g.title}
          </h3>
          {g.items.length ? (
            <ul className="grid gap-2">
              {g.items.map((a) => {
                const line = alerts.lines.find((l) => l.id === a.line);
                const when = alertWhen(a);
                // The feed's description often repeats the headline first: then the description alone.
                const detail = (a.description.startsWith(a.header) ? [a.description] : [a.header, a.description]).filter((x) => x && x !== a.summary);
                return (
                  <li key={a.id} className="grid gap-1 rounded-xl bg-sunk p-3">
                    <p className="flex items-start gap-2 font-semibold">
                      {line && <LineBadge line={line} size="sm" />}
                      <span className="sr-only">{line?.name}:</span>
                      <span>{a.summary}</span>
                    </p>
                    {when && <p className="text-sm font-medium">{when}</p>}
                    {detail.map((d) => (
                      <p key={d} className="text-sm text-muted">
                        {d}
                      </p>
                    ))}
                    {a.url && /^https:\/\//.test(a.url) && (
                      <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-accent underline">
                        More details
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">{g.empty}</p>
          )}
        </section>
      ))}
    </div>
  );
}
