"use client";

import { useId, useMemo, useState, type RefObject } from "react";
import { LocateIcon } from "@/components/icons";
import { SlidePanel, type SubView } from "@/components/SlidePanel";
import { boundName, destinationOf, nearestStops, type BusRouteSummary, type BusStopRow } from "@/lib/busModel";
import { clock, dateLabel, serviceById, useBusAlerts, useBusDay, useBusNetwork, useBusRoute, useBusStop, useTransitSettings } from "@/lib/transit";
import { addDays } from "@/lib/transitModel";
import type { BusAlert } from "@/lib/transitTypes";
import { useCurrentLocation } from "@/lib/weather";
import { RouteBadge, StopArrivals, StopSearch, stopLine } from "./busParts";
import { DataNotice } from "./parts";
import { RouteMap } from "./RouteMap";
import type { PanelStart } from "./TransitPanel";
import { TransitSettings } from "./TransitSettings";

type Level = { kind: "stop"; id: string } | { kind: "route"; id: string; stop?: string | null } | { kind: "timetable"; id: string } | { kind: "settings" };

/**
 * A bus tab's focus view (MiWay): find a stop (name, intersection or the number on the sign) or a
 * route; a stop's next buses (save it from there) and its timetable by date; a route's stops in order
 * per direction, on our own map with its buses now; and the current and planned alerts.
 */
export function BusPanel({
  open,
  onClose,
  returnFocusRef,
  tab,
  today,
  now,
  start,
}: {
  open: boolean;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  tab: string;
  today: string;
  now: number;
  start: PanelStart;
}) {
  const service = serviceById(tab)!;
  const agency = service.agencies[0];
  const net = useBusNetwork(agency, today);
  const [mode, setMode] = useState<"stops" | "routes" | "alerts">(start.mode === "routes" ? "routes" : start.mode === "alerts" ? "alerts" : "stops");
  const [stack, setStack] = useState<Level[]>(() => {
    if (start.settings) return [{ kind: "settings" }];
    if (start.mode === "routes" && start.route) return [{ kind: "route", id: start.route, stop: start.stop }];
    if (start.mode === "timetable" && start.stop) return [{ kind: "timetable", id: start.stop }];
    return [];
  });
  const push = (l: Level) => setStack((s) => [...s, l]);
  const rows = useMemo(() => new Map((net.data?.stops ?? []).map((s) => [s[0], s])), [net.data]);
  const routes = net.data?.routes ?? [];

  const views: SubView[] = stack.map((l, i) => {
    const key = `${i}:${l.kind}:${"id" in l ? l.id : ""}`;
    if (l.kind === "settings") return { key, title: "Transit settings", content: <div className="px-2 pb-4"><TransitSettings section={tab} /></div> };
    if (l.kind === "stop")
      return { key, title: rows.get(l.id)?.[2] ?? "Stop", content: <StopView tab={tab} stop={l.id} row={rows.get(l.id)} routes={routes} now={now} onRoute={(id) => push({ kind: "route", id, stop: l.id })} onTimetable={() => push({ kind: "timetable", id: l.id })} /> };
    if (l.kind === "timetable") return { key, title: `Timetable · ${rows.get(l.id)?.[2] ?? "Stop"}`, content: <Timetable stop={l.id} today={today} routes={routes} /> };
    const r = routes.find((x) => x.id === l.id.slice(l.id.indexOf(":") + 1));
    return { key, title: r ? `${r.short} ${r.name}` : "Route", content: <RouteView route={l.id} today={today} current={l.stop} onStop={(id) => push({ kind: "stop", id })} /> };
  });

  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      title={service.name}
      closeLabel={`Close ${service.name}`}
      returnFocusRef={returnFocusRef}
      size="md"
      sub={views}
      onBack={() => setStack((s) => s.slice(0, -1))}
    >
      <div className="grid gap-5 px-2 pb-4">
        <div role="tablist" aria-label="View" className="grid grid-cols-3 gap-1 rounded-xl bg-sunk p-1">
          {(["stops", "routes", "alerts"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              className="min-h-10 rounded-lg px-2 text-sm font-medium capitalize aria-selected:bg-surface aria-selected:shadow-sm focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => setMode(m)}
            >
              {m}
            </button>
          ))}
        </div>

        {!net.data ? (
          <p className="text-sm text-muted">{net.error ? "The schedule isn’t available right now. It tries again in a minute." : "Loading…"}</p>
        ) : mode === "stops" ? (
          <Stops tab={tab} stops={net.data.stops} rows={rows} onStop={(id) => push({ kind: "stop", id })} />
        ) : mode === "routes" ? (
          <Routes routes={routes} agency={agency} onRoute={(id) => push({ kind: "route", id })} />
        ) : (
          <Alerts agency={agency} routes={routes} />
        )}

        <div className="grid gap-4 border-t border-line pt-4">
          <button type="button" className="btn justify-self-start font-medium" onClick={() => push({ kind: "settings" })}>
            Transit settings
          </button>
          <DataNotice service={service} />
        </div>
      </div>
    </SlidePanel>
  );
}

const rowButton = "flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl bg-sunk px-3 py-2 text-left hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-accent";

function StopRow({ row, name, extra, onClick }: { row: BusStopRow; name?: string; extra?: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" className={rowButton} onClick={onClick}>
        <span className="grid min-w-0 flex-1">
          <span className="font-medium">{name ?? row[2]}</span>
          <span className="text-xs text-muted">
            {name && `${row[2]} · `}
            {stopLine(row)}
            {extra && ` · ${extra}`}
          </span>
        </span>
      </button>
    </li>
  );
}

function Stops({ tab, stops, rows, onStop }: { tab: string; stops: BusStopRow[]; rows: Map<string, BusStopRow>; onStop: (id: string) => void }) {
  const settings = useTransitSettings(tab);
  const location = useCurrentLocation();
  const near = location.coords ? nearestStops(stops, location.coords.latitude, location.coords.longitude, 5) : [];
  return (
    <div className="grid gap-6">
      <StopSearch stops={stops} onPick={(s) => onStop(s[0])} />
      {settings.stops.length > 0 && (
        <section className="grid gap-2" aria-labelledby="bus-saved">
          <h3 id="bus-saved" className="font-display text-lg font-bold">
            My stops
          </h3>
          <ul className="grid gap-1">
            {settings.stops.map((s) => {
              const row = rows.get(s.id);
              return row ? <StopRow key={s.id} row={row} name={s.name} onClick={() => onStop(s.id)} /> : null;
            })}
          </ul>
        </section>
      )}
      <section className="grid gap-2" aria-labelledby="bus-near">
        <h3 id="bus-near" className="font-display text-lg font-bold">
          Near me
        </h3>
        {near.length ? (
          <ul className="grid gap-1">
            {near.map(({ stop, km }) => (
              <StopRow key={stop[0]} row={stop} extra={km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`} onClick={() => onStop(stop[0])} />
            ))}
          </ul>
        ) : location.status === "locating" ? (
          <p className="text-sm text-muted">Finding stops near you…</p>
        ) : location.status === "denied" || location.status === "unavailable" ? (
          <p className="text-sm text-muted">Your location isn&apos;t available. Allow it in your browser&apos;s settings.</p>
        ) : (
          <div className="grid justify-items-start gap-2">
            <p className="text-sm text-muted">Uses your location on this device only; it&apos;s never sent anywhere.</p>
            <button type="button" className="btn inline-flex items-center gap-1.5 font-medium" onClick={location.enable}>
              <LocateIcon width={18} height={18} /> Use my location
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function StopView({
  tab,
  stop,
  row,
  routes,
  now,
  onRoute,
  onTimetable,
}: {
  tab: string;
  stop: string;
  row: BusStopRow | undefined;
  routes: BusRouteSummary[];
  now: number;
  onRoute: (route: string) => void;
  onTimetable: () => void;
}) {
  const settings = useTransitSettings(tab);
  const view = useBusStop(stop);
  const saved = settings.stops.some((s) => s.id === stop);
  const agency = stop.slice(0, stop.indexOf(":"));
  return (
    <div className="grid gap-5 px-2 pb-4">
      {row && <p className="text-sm font-medium text-muted">{stopLine(row)}</p>}
      <StopArrivals view={view.data} error={view.error} nowMs={now} routes={routes} onRoute={(r) => onRoute(`${agency}:${r}`)} />
      <div className="flex flex-wrap gap-2">
        {saved ? (
          <p className="self-center text-sm text-muted">Saved to your stops.</p>
        ) : (
          <button type="button" className="btn btn-primary font-medium" disabled={!row?.[6]} onClick={() => settings.addStop(stop)}>
            Save stop
          </button>
        )}
        <button type="button" className="btn font-medium" onClick={onTimetable}>
          Timetable
        </button>
      </div>
      {view.data?.alerts && view.data.alerts.length > 0 && <AlertItems alerts={view.data.alerts} routes={routes} title="Alerts here" />}
    </div>
  );
}

function Timetable({ stop, today, routes }: { stop: string; today: string; routes: BusRouteSummary[] }) {
  const id = useId();
  const [date, setDate] = useState(today);
  const day = useBusDay(stop, date);
  const byId = new Map(routes.map((r) => [r.id, r]));
  return (
    <div className="grid gap-5 px-2 pb-4">
      <div className="grid gap-1">
        <label htmlFor={id} className="label">
          Date
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input id={id} type="date" className="field field-date" value={date} min={addDays(today, -1)} onChange={(e) => e.target.value && setDate(e.target.value)} />
          <button type="button" className="btn py-1.5 text-sm font-medium" disabled={date === today} onClick={() => setDate(today)}>
            Today
          </button>
          <button type="button" className="btn py-1.5 text-sm font-medium" onClick={() => setDate(addDays(date, 1))}>
            Next day
          </button>
        </div>
      </div>
      <h3 className="font-display text-lg font-bold">{dateLabel(date)}</h3>
      {!day.data ? (
        <p className="text-sm text-muted">{day.error ? "The schedule isn’t available right now." : "Loading…"}</p>
      ) : !day.data.runs ? (
        <p className="text-sm text-muted">The schedule for this date isn&apos;t out yet.</p>
      ) : !day.data.groups.length ? (
        <p className="text-sm text-muted">No buses are scheduled at this stop on this date.</p>
      ) : (
        day.data.groups.map((g) => (
          <section key={`${g.label}|${g.dir}|${g.head}`} className="grid gap-2">
            <h4 className="flex items-center gap-2 font-semibold">
              <RouteBadge label={g.label} route={byId.get(g.route)} />
              <span>
                {boundName(g.dir) || g.head}
                {boundName(g.dir) && <span className="block text-xs font-normal text-muted">{g.head}</span>}
              </span>
            </h4>
            <p className="text-sm leading-relaxed tabular-nums">{g.times.map((t) => clock(t)).join(" · ")}</p>
          </section>
        ))
      )}
      <p className="text-xs text-muted">Scheduled times. Buses after midnight belong to the day before, as on the printed schedule.</p>
    </div>
  );
}

function RouteView({ route, today, current, onStop }: { route: string; today: string; current?: string | null; onStop: (id: string) => void }) {
  const view = useBusRoute(route, today);
  const [pick, setPick] = useState<number | null>(null);
  if (!view.data) return <p className="px-2 text-sm text-muted">{view.error ? "This route isn’t available right now." : "Loading…"}</p>;
  const r = view.data.route;
  // Open on the direction that serves the stop it came from.
  const start = current ? Math.max(0, view.data.variants.findIndex((v) => v.stops.some((s) => s.id === current))) : 0;
  const i = Math.min(pick ?? start, view.data.variants.length - 1);
  const v = view.data.variants[i];
  const title = (x: (typeof view.data.variants)[number]) => `${x.l} ${boundName(x.d) || destinationOf(x.h)}`;
  return (
    <div className="grid gap-5 px-2 pb-4">
      {view.data.variants.length > 1 && (
        <div role="group" aria-label="Direction" className="flex flex-wrap gap-1.5">
          {view.data.variants.map((x, k) => (
            <button
              key={`${x.l}|${x.d}`}
              type="button"
              aria-pressed={k === i}
              className="min-h-9 cursor-pointer rounded-full border border-line bg-sunk px-3 text-sm font-medium hover:border-ink/40 focus-visible:outline-2 focus-visible:outline-accent aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg"
              onClick={() => setPick(k)}
            >
              {title(x)}
            </button>
          ))}
        </div>
      )}
      <p className="text-sm text-muted">{destinationOf(v.h)}</p>
      <RouteMap shape={v.shape} stops={v.stops} vehicles={view.data.vehicles} color={r.color} label={title(v)} current={current} onStop={onStop} />
      <p className="text-xs text-muted">
        {view.data.live.status === "ok"
          ? view.data.vehicles.length
            ? `${view.data.vehicles.length} bus${view.data.vehicles.length === 1 ? "" : "es"} on this route now.`
            : "No buses on this route right now."
          : "Where the buses are isn’t available right now."}
      </p>
      {view.data.alerts && view.data.alerts.length > 0 && <AlertItems alerts={view.data.alerts} routes={[r]} title="Alerts on this route" />}
      <section className="grid gap-2" aria-label={`${title(v)} stops`}>
        <h3 className="font-display text-lg font-bold">Stops</h3>
        <ol className="grid">
          {v.stops.map((s, k) => (
            <li key={`${s.id}-${k}`} className="relative">
              <button type="button" className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-2 text-left hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-accent" onClick={() => onStop(s.id)}>
                <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full border-2 border-ink ${s.boarding ? "bg-surface" : "bg-muted"} ${s.id === current ? "ring-2 ring-ink ring-offset-2 ring-offset-bg" : ""}`} />
                <span className="grid min-w-0 flex-1">
                  <span className={s.id === current ? "font-semibold" : "font-medium"}>{s.name}</span>
                  <span className="text-xs text-muted">
                    {[s.code && `#${s.code}`, !s.boarding && "Drop-off only"].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Routes({ routes, agency, onRoute }: { routes: BusRouteSummary[]; agency: string; onRoute: (id: string) => void }) {
  const id = useId();
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const shown = t ? routes.filter((r) => r.short.toLowerCase().startsWith(t) || r.name.toLowerCase().includes(t) || r.variants.some((v) => v.l.toLowerCase().startsWith(t))) : routes;
  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <label htmlFor={id} className="label">
          Find a route
        </label>
        <input id={id} type="search" className="field" placeholder="Number or name" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {shown.length ? (
        <ul className="grid gap-1">
          {shown.map((r) => (
            <li key={r.id}>
              <button type="button" className={rowButton} onClick={() => onRoute(`${agency}:${r.id}`)}>
                <RouteBadge label={r.short} route={r} />
                <span className="grid min-w-0 flex-1">
                  <span className="font-medium">{r.name || `Route ${r.short}`}</span>
                  <span className="text-xs text-muted">{[...new Set(r.variants.map((v) => `${v.l} ${boundName(v.d) || destinationOf(v.h)}`))].join(" · ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No route matches “{q.trim()}”.</p>
      )}
    </div>
  );
}

function Alerts({ agency, routes }: { agency: string; routes: BusRouteSummary[] }) {
  const alerts = useBusAlerts(agency);
  if (!alerts.data) return <p className="text-sm text-muted">{alerts.error ? "Alerts are unavailable right now. Service may be affected." : "Checking service alerts…"}</p>;
  const now = alerts.data.alerts.filter((a) => a.timing === "current");
  const planned = alerts.data.alerts.filter((a) => a.timing === "planned");
  return (
    <div className="grid gap-6">
      {now.length ? <AlertItems alerts={now} routes={routes} title="Now" /> : <Empty title="Now" text="No alerts right now." />}
      {planned.length ? <AlertItems alerts={planned} routes={routes} title="Planned" /> : <Empty title="Planned" text="No planned changes announced." />}
    </div>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <section className="grid gap-2">
      <h3 className="font-display text-lg font-bold">{title}</h3>
      <p className="text-sm text-muted">{text}</p>
    </section>
  );
}

const fmtWhen = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function AlertItems({ alerts, routes, title }: { alerts: BusAlert[]; routes: BusRouteSummary[]; title: string }) {
  const byId = new Map(routes.map((r) => [r.id, r]));
  return (
    <section className="grid gap-2">
      <h3 className="font-display text-lg font-bold">{title}</h3>
      <ul className="grid gap-2">
        {alerts.map((a) => (
          <li key={a.id} className="grid gap-1 rounded-xl bg-sunk p-3">
            <p className="flex flex-wrap items-center gap-1.5 font-semibold">
              {a.routes.map((r) => (
                <RouteBadge key={r} label={byId.get(r)?.short ?? r} route={byId.get(r)} size="sm" />
              ))}
              <span>{a.header}</span>
            </p>
            {a.timing === "planned" && a.start && <p className="text-sm font-medium">From {fmtWhen.format(a.start)}</p>}
            {a.description && a.description !== a.header && <p className="text-sm whitespace-pre-line text-muted">{a.description}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
