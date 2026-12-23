"use client";

import { useTileSummary, WidgetSettingsButton } from "@/components/dashboard/WidgetSettingsButton";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { LocateIcon, PlusIcon } from "@/components/icons";
import { favId, nearestStation, serviceById, serviceNetwork, transitToday, useCurrentTab, useNetwork, useTransitSettings, useTransitTabs, type ShownTab } from "@/lib/transit";
import type { TransitNetwork } from "@/lib/transitTypes";
import { useNow } from "@/lib/useNow";
import { useCurrentLocation } from "@/lib/weather";
import { ScrollRow } from "@/components/ScrollRow";
import { AddTransitPanel } from "./transit/AddTransit";
import { BusCard } from "./transit/BusCard";
import { BusPanel } from "./transit/BusPanel";
import { StationBoard, TripBoard } from "./transit/boards";
import { TransitPanel, type PanelStart } from "./transit/TransitPanel";
import { TtcCard } from "./transit/TtcCard";
import { TtcPanel } from "./transit/TtcPanel";
import { ViaCard } from "./transit/ViaCard";
import { ViaPanel } from "./transit/ViaPanel";

/**
 * Transit: one tab per service the user has added (transitServices.ts; "Add transit" when there are
 * none). The header's tab bar shows whenever there's a tab, never cycles, and the last one used is
 * remembered on this device; each tab sits over its service's illustration. In a tab: the next
 * scheduled departures (never live) at its home station, the nearest station (opt-in location, worked
 * out on this device only) or a favourite trip, switched with the chips (the default comes from the
 * tab's settings). Tapping a train opens its stops; Timetable and Plan a trip open the tab's service.
 * A "frequency" service (TTC) has its own card and panel instead (line status, how often, a map), and
 * so does an "intercity" one (VIA Rail: favourite trips first, trains days apart, local times).
 */
export function TransitWidget() {
  const now = useNow();
  const today = now ? transitToday(now) : null;
  const network = useNetwork(today);
  const { tabs } = useTransitTabs();
  const [tab, chooseTab] = useCurrentTab();
  // The collapsed line (phones) comes from the tab's board (its next departure); none without tabs.
  useTileSummary(tab ? undefined : "No transit yet");
  const net = useMemo(() => (network.data && tab ? serviceNetwork(network.data, tab.service) : null), [network.data, tab]);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const addRef = useRef<HTMLElement | null>(null);
  const [adding, setAdding] = useState(false);

  // The focus view lives here, not in a tab, so it stays open (with Settings and its Undo) while tabs
  // are removed or reordered. It shows the service of the tab it was opened from.
  const openerRef = useRef<HTMLElement | null>(null);
  const [panel, setPanel] = useState<{ open: boolean; session: number; start: PanelStart; service: string }>({ open: false, session: 0, start: { mode: "timetable" }, service: "" });
  const panelService = serviceById(panel.service);
  const panelNet = useMemo(() => (network.data && panelService ? serviceNetwork(network.data, panelService) : null), [network.data, panelService]);
  function openPanel(service: string, opener: HTMLElement, start: PanelStart) {
    openerRef.current = opener;
    setPanel((p) => ({ open: true, session: p.session + 1, start, service }));
  }
  const Scene = tab?.service.Scene;

  // Arrow keys (and Home/End) move between tabs and choose them: nothing heavy to load.
  const onTabKey = (e: KeyboardEvent) => {
    if (!tab) return;
    const i = tabs.findIndex((t) => t.id === tab.id);
    const j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
    if (j === null) return;
    e.preventDefault();
    const next = tabs[(j + tabs.length) % tabs.length];
    chooseTab(next.id);
    tabRefs.current.get(next.id)?.focus();
  };

  return (
    <div className="@container relative isolate flex flex-1 flex-col text-ink">
      {Scene && <Scene />}
      <div className="relative flex flex-1 flex-col gap-4 p-5">
        {/* Header: the title, then a tab bar (one tab per service; changes only when tapped). */}
        <header className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold">Transit</h2>
            {/* Opens at the current tab's settings, or Add transit when there's none. */}
            <WidgetSettingsButton section={tab?.id ?? "add"} />
          </div>
          {tab && (
            // The baseline is on the wrapper and the underline inside each tab, so nothing overflows the row.
            <div className="-mx-5 min-w-0 border-b border-ink/15">
              <ScrollRow role="tablist" aria-label="Transit services" className="px-3" current={tab.id} onKeyDown={onTabKey}>
              {tabs.map((t) => (
                <button
                  key={t.id}
                  ref={(el) => {
                    if (el) tabRefs.current.set(t.id, el);
                    else tabRefs.current.delete(t.id);
                  }}
                  id={`transit-tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-selected={t.id === tab.id}
                  aria-controls="transit-tabpanel"
                  tabIndex={t.id === tab.id ? 0 : -1}
                  className="min-h-11 shrink-0 px-2 font-display font-semibold whitespace-nowrap text-ink/70 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-selected:text-ink aria-selected:shadow-[inset_0_-3px_0_var(--ink)]"
                  onClick={() => chooseTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
              </ScrollRow>
            </div>
          )}
        </header>
        {tab ? (
          <div id="transit-tabpanel" role="tabpanel" aria-labelledby={`transit-tab-${tab.id}`} className="flex flex-1 flex-col">
            {tab.service.kind === "stops" ? (
              now && today ? (
                <BusCard key={tab.id} tab={tab} now={now} today={today} onOpen={(el, start) => openPanel(tab.id, el, start)} />
              ) : (
                <p className="text-sm text-muted">Loading…</p>
              )
            ) : tab.service.kind === "frequency" ? (
              now && today && !network.loading ? (
                <TtcCard key={tab.id} tab={tab} net={net} now={now} today={today} onOpen={(el, start) => openPanel(tab.id, el, start)} nearest={Nearest} />
              ) : (
                <p className="text-sm text-muted">Loading…</p>
              )
            ) : tab.service.kind === "intercity" ? (
              now && !network.loading ? (
                <ViaCard key={tab.id} tab={tab} net={net} now={now} onOpen={(el, start) => openPanel(tab.id, el, start)} nearest={Nearest} />
              ) : (
                <p className="text-sm text-muted">Loading…</p>
              )
            ) : (
              <TabBody key={tab.id} tab={tab} net={net} loading={network.loading} now={now} today={today} onOpen={openPanel} />
            )}
          </div>
        ) : (
          <div className="grid flex-1 content-center justify-items-start gap-3 py-6">
            <p className="font-display text-xl font-bold">No transit yet</p>
            <p className="text-sm text-muted">Add the services you ride to see their next departures here.</p>
            <button
              type="button"
              className="btn btn-primary inline-flex items-center gap-1.5 font-medium"
              aria-haspopup="dialog"
              onClick={(e) => {
                addRef.current = e.currentTarget;
                setAdding(true);
              }}
            >
              <PlusIcon width={18} height={18} /> Add transit
            </button>
          </div>
        )}
      </div>
      <AddTransitPanel open={adding} onClose={() => setAdding(false)} returnFocusRef={addRef} />
      {/* Bus tabs load their own stops and routes, so they don't wait for the rail network. */}
      {now && today && panelService?.kind === "stops" && (
        <BusPanel
          key={panel.session}
          open={panel.open}
          onClose={() => setPanel((p) => ({ ...p, open: false }))}
          returnFocusRef={openerRef}
          tab={panel.service}
          today={today}
          now={now.getTime()}
          start={panel.start}
        />
      )}
      {panelNet && now && today && panelService?.kind === "frequency" && (
        <TtcPanel
          key={panel.session}
          open={panel.open}
          onClose={() => setPanel((p) => ({ ...p, open: false }))}
          returnFocusRef={openerRef}
          tab={panel.service}
          net={panelNet}
          now={now.getTime()}
          today={today}
          start={panel.start}
        />
      )}
      {panelNet && now && panelService?.kind === "intercity" && (
        <ViaPanel
          key={panel.session}
          open={panel.open}
          onClose={() => setPanel((p) => ({ ...p, open: false }))}
          returnFocusRef={openerRef}
          tab={panel.service}
          net={panelNet}
          now={now.getTime()}
          start={panel.start}
        />
      )}
      {panelNet && now && today && panelService?.kind === "trips" && (
        <TransitPanel
          key={panel.session}
          open={panel.open}
          onClose={() => setPanel((p) => ({ ...p, open: false }))}
          returnFocusRef={openerRef}
          tab={panel.service}
          net={panelNet}
          now={now.getTime()}
          today={today}
          start={panel.start}
        />
      )}
    </div>
  );
}

function TabBody({
  tab,
  net,
  loading,
  now,
  today,
  onOpen,
}: {
  tab: ShownTab;
  net: TransitNetwork | null;
  loading: boolean;
  now: Date | null;
  today: string | null;
  onOpen: (service: string, opener: HTMLElement, start: PanelStart) => void;
}) {
  const openPanel = (opener: HTMLElement, start: PanelStart) => onOpen(tab.id, opener, start);
  const settings = useTransitSettings(tab.id);
  const location = useCurrentLocation();
  const [chosen, setChosen] = useState<string | null>(null);
  const [swapped, setSwapped] = useState<Record<string, boolean>>({});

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

      <div className="flex min-h-48 flex-1 flex-col">
        {!now || !today || loading ? (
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
            <p className="text-sm text-muted">See its next departures here, and save the trips you take most.</p>
            <button type="button" className="btn btn-primary font-medium" aria-haspopup="dialog" onClick={(e) => openPanel(e.currentTarget, { mode: "timetable", settings: true })}>
              Choose a station
            </button>
          </div>
        )}
      </div>

      {/* Room for the illustration's skyline; the footer's buttons are solid over the train. */}
      <div aria-hidden="true" className="h-10 shrink-0" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="btn font-medium" aria-haspopup="dialog" disabled={!net} onClick={(e) => openPanel(e.currentTarget, { mode: "timetable", station: shownStation ?? trip?.from })}>
          Timetable
        </button>
        <button
          type="button"
          className="btn font-medium"
          aria-haspopup="dialog"
          disabled={!net}
          onClick={(e) => openPanel(e.currentTarget, { mode: "planner", from: trip?.from ?? shownStation, to: trip?.to })}
        >
          Plan a trip
        </button>
      </div>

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
