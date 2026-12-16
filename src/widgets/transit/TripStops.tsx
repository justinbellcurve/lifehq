"use client";

import { clock, dateLabel, useTrip } from "@/lib/transit";
import type { TransitNetwork } from "@/lib/transitTypes";
import { ExpressBadge, LineDot, ScheduledLabel } from "./parts";

export interface TripRef {
  agency: string;
  trip: string;
  service: string;
}

/** Every stop of one train, with its times; a through train ends with where it carries on as another line. */
export function TripStops({
  trip,
  net,
  highlight = [],
  onContinue,
  onStation,
}: {
  trip: TripRef;
  net: TransitNetwork;
  /** Stations to mark (the station you came from, or a trip's From and To). */
  highlight?: string[];
  onContinue: (next: TripRef) => void;
  onStation: (id: string) => void;
}) {
  const { data, loading, error } = useTrip(trip);
  const lines = new Map(net.lines.map((l) => [l.id, l]));
  const name = (id: string) => net.stations.find((s) => s.id === id)?.name ?? id;
  if (loading) return <p className="px-2 text-sm text-muted">Loading…</p>;
  if (error || !data) return <p className="px-2 text-sm text-muted">Couldn&apos;t load this train.</p>;
  const line = lines.get(data.line);

  return (
    <div className="grid gap-4 px-2 pb-4">
      <div className="grid gap-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <LineDot line={line} />
          {line?.name} to {data.dest}
          {data.express && <ExpressBadge />}
        </p>
        <p className="flex items-center gap-2 text-sm text-muted">
          {dateLabel(data.service)} <ScheduledLabel />
        </p>
      </div>
      <ol className="grid" aria-label="Stops">
        {data.stops.map((s, i) => {
          const marked = highlight.includes(s.station);
          const time = s.dep ?? s.arr!;
          return (
            <li key={`${s.station}-${i}`} className="relative pl-7" style={{ "--line": line?.color ?? "currentColor" } as React.CSSProperties}>
              <span aria-hidden="true" className={`absolute left-[9px] w-1 bg-(--line) ${i === 0 ? "top-1/2" : "top-0"} ${i === data.stops.length - 1 && !data.continuesAt ? "bottom-1/2" : "bottom-0"}`} />
              <span aria-hidden="true" className={`absolute top-1/2 left-1 size-3.5 -translate-y-1/2 rounded-full border-[3px] border-(--line) ${marked ? "bg-(--line)" : "bg-bg"}`} />
              <button
                type="button"
                className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent ${marked ? "font-semibold" : ""}`}
                onClick={() => onStation(s.station)}
              >
                <span className="w-[5.5rem] shrink-0 whitespace-nowrap tabular-nums">{clock(time)}</span>
                <span className="min-w-0 flex-1 truncate">{name(s.station)}</span>
                {s.arr && s.dep && s.dep - s.arr >= 120_000 && <span className="text-xs text-muted">arrives {clock(s.arr)}</span>}
              </button>
            </li>
          );
        })}
      </ol>
      {data.continuesAt && (
        <button
          type="button"
          className="btn inline-flex items-center gap-2 justify-self-start"
          onClick={() => onContinue({ agency: data.agency, trip: data.continuesAt!.trip, service: data.service })}
        >
          <LineDot line={lines.get(data.continuesAt.line)} />
          Continues as {lines.get(data.continuesAt.line)?.name} to {data.continuesAt.dest}
        </button>
      )}
    </div>
  );
}
