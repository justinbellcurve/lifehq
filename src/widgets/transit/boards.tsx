"use client";

import { SwapIcon } from "@/components/icons";
import { useTileSummary } from "@/components/dashboard/WidgetSettingsButton";
import { useFillCount } from "@/lib/useFillCount";
import { clock, duration, minutesAway, useDepartures, useRides, weekday } from "@/lib/transit";
import { addDays, type Departure, type Ride } from "@/lib/transitModel";
import type { TransitNetwork } from "@/lib/transitTypes";
import { ExpressBadge, groupDepartures, LineDot, ScheduledLabel } from "./parts";

const SHOW = 3;
/** A favourite trip's list: up to this many trains with spare height in its row (desktop grid). */
const SHOW_MAX = 6;

function OutOfDate() {
  return (
    <p className="rounded-xl bg-sunk px-4 py-3 text-sm">
      This schedule is out of date. A new one is published daily; check back later, or use the agency&apos;s own trip planner.
    </p>
  );
}

/**
 * A station's next trains: by line at the hub, else toward the hub and away from it (2–3 each). A
 * group with none left today shows its next train on the next day.
 */
export function StationBoard({
  station,
  net,
  now,
  today,
  subtitle,
  onTrip,
}: {
  station: string;
  net: TransitNetwork;
  now: number;
  today: string;
  subtitle?: string;
  onTrip: (d: Departure, opener: HTMLElement) => void;
}) {
  const name = net.stations.find((s) => s.id === station)?.name ?? "Station";
  const todays = useDepartures(station, today, Object.keys(net.agencies));
  // The next day too: today's service runs past midnight (those trains are still "today's"), and a
  // direction with none left shows its next train.
  const next = useDepartures(todays.data ? station : null, addDays(today, 1), Object.keys(net.agencies));
  const nextDeps = next.data?.departures ?? [];
  const upcoming = [...(todays.data?.departures ?? []), ...nextDeps.filter((d) => d.service === today)].filter((d) => d.dep >= now - 30_000);
  const later = nextDeps.filter((d) => d.service !== today);
  const groups = todays.data ? groupDepartures([...(todays.data.departures ?? []), ...nextDeps], station, net) : [];
  const needNext = !next.data;
  // Grouped by line (at the hub, or anywhere on a network without one): 2 trains a group, one column.
  const atHub = net.hub === null || station === net.hub;
  const stale = !!todays.data?.stale.length;
  const lines = new Map(net.lines.map((l) => [l.id, l]));
  // The collapsed card's line (phones): the next train from here.
  useTileSummary(
    todays.data ? (upcoming[0] ? `${name}: ${clock(upcoming[0].dep)} to ${upcoming[0].dest}` : `${name}: no more trains today`) : name,
  );

  return (
    <div className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-display text-xl font-bold">{name}</p>
          {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
        </div>
        <ScheduledLabel className="shrink-0" />
      </div>
      {todays.loading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : todays.error ? (
        <p className="text-sm text-muted">Couldn&apos;t load the schedule. It tries again in a minute.</p>
      ) : stale && !upcoming.length ? (
        <OutOfDate />
      ) : !groups.length ? (
        <p className="text-sm text-muted">{needNext ? "Loading…" : "No trains are scheduled here today or tomorrow."}</p>
      ) : (
        <div className={`grid gap-4 ${atHub ? "" : "@lg:grid-cols-2"}`}>
          {groups.map((g) => {
            const todayItems = upcoming.filter((d) => g.items.includes(d));
            const shown = todayItems.slice(0, atHub ? 2 : SHOW);
            const firstNext = !todayItems.length ? later.find((d) => g.items.includes(d)) : null;
            return (
              <section key={g.key} aria-label={g.label} className="grid content-start gap-1">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  {g.line && <LineDot line={g.line} />}
                  {g.label}
                </h3>
                {shown.length ? (
                  <ul className="grid">
                    {shown.map((d) => (
                      <li key={d.id}>
                        <button
                          type="button"
                          className="-mx-2 flex w-[calc(100%+1rem)] flex-wrap items-center gap-x-3 rounded-lg px-2 py-1.5 text-left hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent @xs:flex-nowrap"
                          onClick={(e) => onTrip(d, e.currentTarget)}
                        >
                          <span className="w-[5.5rem] shrink-0 whitespace-nowrap font-semibold tabular-nums">{clock(d.dep)}</span>
                          {/* A narrow card (25% on desktop): the destination on its own line under the time. */}
                          <span className="flex min-w-0 flex-1 items-center gap-1.5 @max-xs:order-last @max-xs:basis-full">
                            {!atHub && (net.stations.find((s) => s.id === station)?.lines.length ?? 0) > 1 && <LineDot line={lines.get(d.line)} />}
                            {/* Under "To Union Station", a train ending there doesn't repeat it (screen readers still hear it). */}
                            <span className={g.label === `To ${d.dest}` ? "sr-only" : "truncate"}>{d.dest}</span>
                            {d.express && <ExpressBadge />}
                          </span>
                          <span className="ml-auto shrink-0 text-sm text-muted tabular-nums">{minutesAway(d.dep, now)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm">
                    <span className="font-medium">No more trains today.</span>{" "}
                    <span className="text-muted">
                      {firstNext
                        ? `Next: ${weekday(firstNext.dep)} ${clock(firstNext.dep)} to ${firstNext.dest}.`
                        : stale
                          ? "The schedule is out of date."
                          : next.loading
                            ? ""
                            : "None tomorrow either."}
                    </span>
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}
      {stale && upcoming.length > 0 && <OutOfDate />}
    </div>
  );
}

/** A favourite trip: the next 2–3 trains that stop at both stations, with arrival times, and a swap. */
export function TripBoard({
  from,
  to,
  net,
  now,
  today,
  onSwap,
  onRide,
}: {
  from: string;
  to: string;
  net: TransitNetwork;
  now: number;
  today: string;
  onSwap: () => void;
  onRide: (r: Ride, opener: HTMLElement) => void;
}) {
  const name = (id: string) => net.stations.find((s) => s.id === id)?.name ?? "Station";
  const lines = new Map(net.lines.map((l) => [l.id, l]));
  const todays = useRides(from, to, today, Object.keys(net.agencies));
  const next = useRides(todays.data ? from : null, to, addDays(today, 1), Object.keys(net.agencies));
  // Today's service runs past midnight: those trains still count as today's.
  const nextRides = next.data?.rides ?? [];
  const upcoming = [...(todays.data?.rides ?? []), ...nextRides.filter((r) => r.service === today)].filter((r) => r.dep >= now - 30_000);
  const later = nextRides.filter((r) => r.service !== today);
  const stale = !!todays.data?.stale.length;
  const { attach: fillRef, style: fillStyle, count: fillCount } = useFillCount<HTMLUListElement>({ min: SHOW, max: SHOW_MAX, total: upcoming.length, dataKey: `${from}|${to}|${upcoming.slice(0, SHOW_MAX).map((r) => r.id).join()}` });
  useTileSummary(
    `${name(from)} → ${name(to)}${todays.data ? (upcoming[0] ? `: ${clock(upcoming[0].dep)}` : ": no more trains today") : ""}`,
  );

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 font-display text-xl leading-tight font-bold">
          {name(from)} <span className="text-muted">→</span> {name(to)}
        </p>
        <button type="button" className="icon-btn shrink-0" aria-label={`Swap to ${name(to)} to ${name(from)}`} onClick={onSwap}>
          <SwapIcon />
        </button>
      </div>
      <ScheduledLabel />
      {todays.loading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : todays.error ? (
        <p className="text-sm text-muted">Couldn&apos;t load the schedule. It tries again in a minute.</p>
      ) : stale && !upcoming.length ? (
        <OutOfDate />
      ) : upcoming.length ? (
        <ul ref={fillRef} style={fillStyle} className="grid min-h-0 content-start">
          {upcoming.slice(0, fillCount).map((r) => (
            <li key={r.id} data-fill-item>
              <button
                type="button"
                className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent"
                onClick={(e) => onRide(r, e.currentTarget)}
              >
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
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
                </span>
                <span className="shrink-0 text-sm text-muted tabular-nums">{minutesAway(r.dep, now)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm">
          <span className="font-medium">No more trains today.</span>{" "}
          <span className="text-muted">
            {later[0]
              ? `Next: ${weekday(later[0].dep)} ${clock(later[0].dep)}, arriving ${clock(later[0].arr)}.`
              : next.data
                ? "None tomorrow either."
                : ""}
          </span>
        </p>
      )}
    </div>
  );
}
