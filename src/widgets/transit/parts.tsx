"use client";

import { useId } from "react";
import { TRANSIT_DISCLAIMER, TRANSIT_LEGEND } from "@/lib/transit";
import type { Departure } from "@/lib/transitModel";
import type { TransitNetwork, TransitNetworkLine, TransitNetworkStation } from "@/lib/transitTypes";

/** A line's colour as a small dot (our own marker, not the agency's artwork). */
export function LineDot({ line, className = "" }: { line: TransitNetworkLine | undefined; className?: string }) {
  return <span aria-hidden="true" className={`inline-block size-2.5 shrink-0 rounded-full ${className}`} style={{ background: line?.color ?? "currentColor" }} />;
}

export function ExpressBadge() {
  return <span className="rounded-full bg-sunk px-1.5 py-0.5 text-[0.7rem] font-semibold tracking-wide text-muted uppercase">Express</span>;
}

/** Every time shown is from the published timetable. */
export function ScheduledLabel({ className = "" }: { className?: string }) {
  return <span className={`label ${className}`}>Scheduled</span>;
}

export function StationSelect({
  label,
  stations,
  value,
  onChange,
  placeholder = "Choose a station",
  hideLabel = false,
}: {
  label: string;
  stations: TransitNetworkStation[];
  value: string | null;
  onChange: (id: string | null) => void;
  placeholder?: string;
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-1">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "label"}>
        {label}
      </label>
      <select id={id} className="field min-w-0" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{placeholder}</option>
        {stations.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The Access and Use Agreement's legend and disclaimer (shown in the panel and in settings). */
export function DataNotice() {
  return (
    <div className="grid gap-2 text-xs text-muted">
      <p>Times are scheduled, from the published timetable. They don&apos;t show delays or cancellations.</p>
      <p>{TRANSIT_LEGEND}</p>
      <p>{TRANSIT_DISCLAIMER}</p>
    </div>
  );
}

export interface DepartureGroup {
  key: string;
  label: string;
  line?: TransitNetworkLine;
  items: Departure[];
}

/**
 * Departures in groups: by line at the hub (Union), else toward the hub and away from it. Keys come
 * from every departure given (today's and the next day's), so a direction with none left today still
 * shows, with its next train.
 */
export function groupDepartures(deps: Departure[], station: string, net: TransitNetwork): DepartureGroup[] {
  const lines = new Map(net.lines.map((l) => [l.id, l]));
  const hubName = net.stations.find((s) => s.id === net.hub)?.name ?? "the hub";
  const atHub = station === net.hub;
  const groups = new Map<string, DepartureGroup>();
  for (const d of deps) {
    const key = atHub ? d.line : d.dir;
    if (!groups.has(key)) {
      groups.set(
        key,
        atHub
          ? { key, label: lines.get(d.line)?.name ?? d.line, line: lines.get(d.line), items: [] }
          : { key, label: d.dir === "in" ? `To ${hubName}` : `From ${hubName}`, items: [] },
      );
    }
    groups.get(key)!.items.push(d);
  }
  const order = atHub ? (g: DepartureGroup) => net.lines.findIndex((l) => l.id === g.key) : (g: DepartureGroup) => (g.key === "in" ? 0 : 1);
  return [...groups.values()].sort((a, b) => order(a) - order(b));
}
