"use client";

import { useFillCount } from "@/lib/useFillCount";
import { useState, type ReactNode } from "react";
import { CloseIcon, ExternalIcon, StarIcon, SwapIcon } from "@/components/icons";
import { ScrollRow } from "@/components/ScrollRow";
import { Toast } from "@/components/Toast";
import { useTileSummary } from "@/components/dashboard/WidgetSettingsButton";
import { clockIn, favId, nearestStation, serviceById, stationZone, useCurrentTrip, useNextTrains, useTransitSettings, type ShownTab } from "@/lib/transit";
import type { Departure, Ride } from "@/lib/transitModel";
import type { FavoriteTrip } from "@/lib/transitTabs";
import type { TransitNetwork } from "@/lib/transitTypes";
import { useCurrentLocation } from "@/lib/weather";
import { ScheduledLabel } from "./parts";
import { StationSearch } from "./StationSearch";
import type { PanelStart } from "./TransitPanel";
import { dayUnlessToday, DepartureRow, RideRow } from "./viaParts";

/** How many trains the card shows, and up to how many with spare height in its row (desktop grid). */
const SHOWN = 3;
const SHOWN_MAX = 6;

/**
 * The VIA Rail tab's card. "Trip" always comes first: From and To show their next trains without saving
 * anything (remembered on this device until cleared); a star saves the trip as a favourite (a chip of
 * its own) or unsaves it with Undo, and X clears it back to an empty From / To. Favourites lead when
 * there are any. Each train: number, date when it isn't today, local times with "+N days", duration,
 * and Book. Home and Nearest show a station's next trains. Tapping a train opens its stops.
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
  const service = serviceById(tab.id);
  const settings = useTransitSettings(tab.id);
  const [current, setCurrent] = useCurrentTrip(tab.id);
  const location = useCurrentLocation();
  const [chosen, setChosen] = useState<string | null>(null);
  const [swapped, setSwapped] = useState<Record<string, boolean>>({});
  const [focusFrom, setFocusFrom] = useState(0);
  const [undo, setUndo] = useState<{ n: number; label: string; snapshot: ReturnType<typeof settings.snapshot>; view: string } | null>(null);
  const favs = settings.favorites;
  const name = (id: string) => net?.stations.find((s) => s.id === id)?.name ?? "…";
  const views = [
    { id: "new", label: "Trip" },
    ...favs.map((f) => ({ id: favId(f), label: `${name(f.from)} → ${name(f.to)}` })),
    { id: "home", label: "Home" },
    { id: "nearest", label: "Nearest" },
  ];
  // Favourites lead unless the user chose what the card shows first.
  const wanted = chosen ?? (settings.viewSet ? settings.view : favs[0] ? favId(favs[0]) : "new");
  const view = views.some((v) => v.id === wanted) ? wanted : "new";
  const fav = favs.find((f) => favId(f) === view);
  const trip: FavoriteTrip | null = fav ? (swapped[favId(fav)] ? { from: fav.to, to: fav.from } : fav) : view === "new" ? current : null;
  const near = net && location.coords ? nearestStation(net.stations, location.coords.latitude, location.coords.longitude) : null;
  const station = view === "home" ? settings.home : view === "nearest" ? (near?.station.id ?? null) : null;
  const nowMs = now.getTime();

  const choose = (id: string) => {
    setChosen(id);
    setFocusFrom(0);
  };
  const clear = () => {
    setCurrent(null);
    setChosen("new");
    setFocusFrom((n) => n + 1);
  };
  const toggleSave = (t: FavoriteTrip) => {
    if (!settings.isFavorite(t)) return settings.addFavorite(t);
    // Unsave: the trip stays on screen (under Trip) so Undo has something to put back.
    const snapshot = settings.snapshot();
    settings.removeFavorite(t);
    setCurrent(t);
    setChosen("new");
    setUndo((u) => ({ n: (u?.n ?? 0) + 1, label: `${name(t.from)} → ${name(t.to)}`, snapshot, view }));
  };

  return (
    <div className="flex flex-1 flex-col gap-4">
      <ScrollRow className="-mx-1 -my-1 gap-1.5 px-1 py-1" role="group" aria-label="Show" current={view}>
        {views.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={view === v.id}
            className="min-h-8 shrink-0 cursor-pointer rounded-full border border-line bg-sunk px-3 py-1 text-xs font-medium whitespace-nowrap hover:border-ink/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg"
            onClick={() => choose(v.id)}
          >
            {v.label}
          </button>
        ))}
      </ScrollRow>

      <div className="flex min-h-48 flex-1 flex-col">
        {!net ? (
          <p className="text-sm text-muted">The schedule isn&apos;t available right now. It tries again in a minute.</p>
        ) : trip ? (
          <TripNext
            net={net}
            from={trip.from}
            to={trip.to}
            now={nowMs}
            saved={settings.isFavorite(trip)}
            onSave={() => toggleSave(trip)}
            onClear={clear}
            onSwap={() => (fav ? setSwapped((s) => ({ ...s, [favId(fav)]: !s[favId(fav)] })) : setCurrent({ from: trip.to, to: trip.from }))}
            onRide={(r, el) => onOpen(el, { mode: "planner", from: trip.from, to: trip.to, trip: { ref: { agency: r.agency, trip: r.trip, service: r.service }, highlight: [trip.from, trip.to], ride: r } })}
          />
        ) : view === "new" ? (
          <NewTrip net={net} focusKey={focusFrom} onShow={setCurrent} />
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

      {/* Room for the train in the mountains; the footer's buttons are solid over the ground. One line
          at 375 px: the narrowest card shortens the labels (never the accessible names); a 25% card on
          desktop wraps them. */}
      <div aria-hidden="true" className="h-24 shrink-0" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="btn px-2.5 font-medium whitespace-nowrap @sm:px-3" aria-haspopup="dialog" disabled={!net} onClick={(e) => onOpen(e.currentTarget, { mode: "timetable", station: station ?? trip?.from })}>
          Timetable
        </button>
        {service?.site && (
          <a
            href={service.site}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${service.name} website (opens in a new tab)`}
            className="btn inline-flex items-center gap-1.5 px-2.5 font-medium whitespace-nowrap @sm:px-3"
          >
            <span className="@sm:hidden">Website</span>
            <span className="hidden @sm:inline">VIA website</span>
            <ExternalIcon width={15} height={15} aria-hidden="true" />
          </a>
        )}
        <button type="button" className="btn px-2.5 font-medium whitespace-nowrap @sm:px-3" aria-haspopup="dialog" disabled={!net} onClick={(e) => onOpen(e.currentTarget, { mode: "planner", from: trip?.from ?? station, to: trip?.to })}>
          <span className="@sm:hidden">Plan trip</span>
          <span className="hidden @sm:inline">Plan a trip</span>
        </button>
      </div>

      {undo && (
        <Toast
          id={`via-unsave-${undo.n}`}
          message={`Removed ${undo.label} from favourites.`}
          actionLabel="Undo"
          onAction={() => {
            settings.restore(undo.snapshot);
            setChosen(undo.view);
            setUndo(null);
          }}
          onDismiss={() => setUndo(null)}
        />
      )}
    </div>
  );
}

/** No trip yet: From and To, then its next trains. Nothing is saved until the star. */
function NewTrip({ net, focusKey, onShow }: { net: TransitNetwork; focusKey: number; onShow: (t: FavoriteTrip) => void }) {
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <p className="font-display text-xl font-bold">Where are you going?</p>
      <div className="grid gap-2 @sm:grid-cols-2">
        <StationSearch label="From" stations={net.stations} value={from} onChange={setFrom} focusKey={focusKey} />
        <StationSearch label="To" stations={net.stations} value={to} onChange={setTo} />
      </div>
      <button type="button" className="btn btn-primary justify-self-start font-medium" disabled={!from || !to || from === to} onClick={() => from && to && onShow({ from, to })}>
        Show trains
      </button>
      {from && to && from === to && <p className="text-sm text-muted">Choose two different stations.</p>}
    </div>
  );
}

function TripNext({
  net,
  from,
  to,
  now,
  saved,
  onSave,
  onClear,
  onSwap,
  onRide,
}: {
  net: TransitNetwork;
  from: string;
  to: string;
  now: number;
  saved: boolean;
  onSave: () => void;
  onClear: () => void;
  onSwap: () => void;
  onRide: (r: Ride, el: HTMLElement) => void;
}) {
  const next = useNextTrains({ from, to }, now, SHOWN_MAX);
  const name = (id: string) => net.stations.find((s) => s.id === id)?.name ?? "…";
  const all = next.data?.rides ?? [];
  const { attach: fillRef, style: fillStyle, count: fillCount } = useFillCount<HTMLUListElement>({ min: SHOWN, max: SHOWN_MAX, total: all.length, dataKey: `${from}|${to}|${all.map((r) => r.id).join()}` });
  const rides = all.slice(0, fillCount);
  const title = `${name(from)} to ${name(to)}`;
  // The collapsed card's line (phones): the next train, in the boarding station's time.
  const fz = stationZone(net, from);
  const when = (ms: number) => [dayUnlessToday(ms, fz, now), clockIn(ms, fz)].filter(Boolean).join(" ");
  useTileSummary(`${name(from)} → ${name(to)}${rides[0] ? `: ${when(rides[0].dep)}` : ""}`);
  return (
    <div className="flex flex-1 flex-col gap-2">
      {/* A narrow card (25% on desktop) puts the buttons under the title. */}
      <div className="flex flex-wrap items-start justify-between gap-x-2">
        <h3 className="min-w-0 flex-[1_1_8rem] font-display text-xl leading-tight font-bold">
          {name(from)} <span className="font-normal text-muted">→</span> {name(to)}
        </h3>
        <div className="-mt-1 -mr-1 flex shrink-0">
          <button type="button" className="icon-btn" aria-pressed={saved} aria-label={saved ? `Saved: ${title}. Remove from favourites` : `Save ${title} as a favourite`} onClick={onSave}>
            <StarIcon className={saved ? "fill-sun text-sun" : ""} />
          </button>
          <button type="button" className="icon-btn" aria-label={`Swap: ${name(to)} to ${name(from)}`} onClick={onSwap}>
            <SwapIcon className="rotate-90" />
          </button>
          <button type="button" className="icon-btn" aria-label={`Clear ${title}`} onClick={onClear}>
            <CloseIcon />
          </button>
        </div>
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
          <ul ref={fillRef} style={fillStyle} className="-mx-2 grid min-h-0 content-start">
            {rides.map((r) => (
              <li key={r.id} data-fill-item>
                <RideRow ride={r} net={net} from={from} to={to} now={now} book onOpen={(el) => onRide(r, el)} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function StationNext({ net, station, now, subtitle, onTrip }: { net: TransitNetwork; station: string; now: number; subtitle?: string; onTrip: (d: Departure, el: HTMLElement) => void }) {
  const next = useNextTrains({ station }, now, SHOWN_MAX);
  const name = net.stations.find((s) => s.id === station)?.name ?? "…";
  const all = next.data?.departures ?? [];
  const { attach: fillRef, style: fillStyle, count: fillCount } = useFillCount<HTMLUListElement>({ min: SHOWN, max: SHOWN_MAX, total: all.length, dataKey: `${station}|${all.map((d) => d.id).join()}` });
  const deps = all.slice(0, fillCount);
  const zone = stationZone(net, station);
  useTileSummary(
    deps[0] ? `${name}: ${[dayUnlessToday(deps[0].dep, zone, now), clockIn(deps[0].dep, zone)].filter(Boolean).join(" ")} to ${deps[0].dest}` : name,
  );
  return (
    <div className="flex flex-1 flex-col gap-2">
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
          <ul ref={fillRef} style={fillStyle} className="-mx-2 grid min-h-0 content-start">
            {deps.map((d) => (
              <li key={d.id} data-fill-item>
                <DepartureRow dep={d} net={net} station={station} now={now} onOpen={(el) => onTrip(d, el)} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
