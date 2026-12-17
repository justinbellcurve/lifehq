"use client";

import { useId } from "react";
import type { TransitService } from "@/lib/transitServices";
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
/** A service's notice: what its data is, and the attribution its licence requires (this service only). */
export function DataNotice({ service }: { service: TransitService }) {
  return (
    <div className="grid gap-2 text-xs text-muted">
      {service.notice.map((p) => (
        <p key={p}>{p}</p>
      ))}
      {service.noticeLinks?.map((l) => (
        <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="justify-self-start font-medium underline">
          {l.label}
        </a>
      ))}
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
 * Departures in groups: by line at the hub (Union), else toward the hub and away from it; on a network
 * without a hub, by line and direction ("Line 1 to Finch"). Keys come from every departure given
 * (today's and the next day's), so a direction with none left today still shows, with its next train.
 */
export function groupDepartures(deps: Departure[], station: string, net: TransitNetwork): DepartureGroup[] {
  const lines = new Map(net.lines.map((l) => [l.id, l]));
  const lineOrder = (id: string) => net.lines.findIndex((l) => l.id === id);
  if (net.hub === null) {
    const groups = new Map<string, DepartureGroup & { dirId: number }>();
    for (const d of deps) {
      const key = `${d.line}|${d.dirId}`;
      if (!groups.has(key)) groups.set(key, { key, label: "", line: lines.get(d.line), dirId: d.dirId, items: [] });
      groups.get(key)!.items.push(d);
    }
    for (const g of groups.values()) {
      const counts = new Map<string, number>();
      for (const d of g.items) counts.set(d.dest, (counts.get(d.dest) ?? 0) + 1);
      const dest = [...counts].sort((a, b) => b[1] - a[1])[0][0];
      g.label = `${g.line?.name ?? g.items[0].line} to ${dest}`;
    }
    return [...groups.values()].sort((a, b) => lineOrder(a.items[0].line) - lineOrder(b.items[0].line) || a.dirId - b.dirId);
  }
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
  const order = atHub ? (g: DepartureGroup) => lineOrder(g.key) : (g: DepartureGroup) => (g.key === "in" ? 0 : 1);
  return [...groups.values()].sort((a, b) => order(a) - order(b));
}
