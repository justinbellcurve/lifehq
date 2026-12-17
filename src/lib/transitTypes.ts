/* Shapes the /api/transit routes return (shared by the server and the client). */
import type { ArrivalGroup, BusRouteSummary, BusRouteVariant, BusStopRow, LiveStatus } from "./busModel";
import type { ZoneOffsets } from "./transitModel";
import type { LineAlert, PlatformService } from "./ttcModel";

export interface TransitNetworkStation {
  /** "metrolinx:UN": one per place, even when several agencies serve it. */
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Its zone for showing times (IANA), when it differs from its agency's. */
  tz?: string;
  /** The agency stops behind it ("go:UN", "up:UN"). */
  stops: string[];
  /** Lines calling here ("go:LW"). */
  lines: string[];
}

export interface TransitNetworkLine {
  /** "go:LW" */
  id: string;
  agency: string;
  name: string;
  color: string;
  text: string;
  /** Stations from the hub outward, as parent → children (branches), for the line diagram. */
  tree: { root: string; children: Record<string, string[]> } | null;
}

export interface TransitNetwork {
  /**
   * Where lines meet (Union): departures there are grouped by line. The server sends the first
   * agency's; `serviceNetwork` narrows it to a tab's service (null: no hub, group by line + direction).
   */
  hub: string | null;
  /** Each agency's hub station, if it has one. */
  hubs: Record<string, string | null>;
  /** Each agency's schedule: when it was built and the dates it covers. */
  agencies: Record<
    string,
    {
      generated: string;
      covers: boolean;
      first: string | null;
      last: string | null;
      daysLeft: number;
      starts: string | null;
      zone?: string;
      /** Its zones' UTC offsets, which win over the device's own tz database (see ZoneOffsets). */
      offsets?: ZoneOffsets;
    }
  >;
  lines: TransitNetworkLine[];
  stations: TransitNetworkStation[];
}

/* The TTC tab (/api/transit/ttc/…). */

export interface TtcStationView {
  station: { id: string; name: string };
  platforms: {
    line: string;
    dir: number;
    toward: string;
    /** Service per date (yesterday to a week ahead), each from the schedule file that has it. */
    days: Record<string, PlatformService | null>;
  }[];
  /** Whether a schedule has today; if not, when the next one starts. */
  covers: boolean;
  starts: string | null;
}

export interface TtcLive {
  /** Server time, epoch seconds. */
  now: number;
  /** Next trains (epoch seconds) per platform with trustworthy live data. */
  trains: { line: string; dir: number; times: number[] }[];
}

export interface TtcAlerts {
  updated: number;
  lines: { id: string; name: string; color: string; text: string }[];
  alerts: (LineAlert & { timing: "current" | "planned" })[];
}

// ---------- buses (/api/transit/bus/*) ----------

/** Stops and routes for search and Nearest (worked out on the device). Stop IDs are namespaced ("miway:0001"). */
export interface BusNetwork {
  agency: string;
  generated: string;
  /** Whether the schedule covers today, else when the next one starts and when it all ends. */
  covers: boolean;
  starts: string | null;
  last: string | null;
  stops: BusStopRow[];
  routes: BusRouteSummary[];
}

export interface BusAlert {
  id: string;
  header: string;
  description: string;
  effect: string;
  /** route_ids it affects (directly, or at one of its stops). */
  routes: string[];
  /** stop_ids it names. */
  stops: string[];
  timing: "current" | "planned";
  start?: number;
  end?: number;
}

export interface BusLive {
  /** "ok" (live where a bus is on its way), "stale" (over 2 min old) or "failed": then all times are scheduled. */
  status: LiveStatus;
  /** When the feed was generated (ms). */
  updated?: number;
}

export interface BusStopInfo {
  id: string;
  code: string;
  name: string;
  /** Directions served ("E", "NS"). */
  dirs: string;
  /** false: drop-off only. */
  boarding: boolean;
}

export interface BusStopView {
  stop: BusStopInfo;
  now: number;
  live: BusLive;
  /** Per route label + direction, its next 3 buses; soonest first. */
  groups: ArrivalGroup[];
  /** Current alerts for this stop or a route shown; null when alerts can't be read. */
  alerts: BusAlert[] | null;
}

export interface BusDay {
  date: string;
  /** false: no schedule has this date yet. */
  runs: boolean;
  groups: { title: string; label: string; dir: string; route: string; head: string; times: number[] }[];
}

export interface BusRouteView {
  route: BusRouteSummary;
  variants: (Omit<BusRouteVariant, "stops"> & { stops: { id: string; code: string; name: string; lat: number; lon: number; boarding: boolean }[] })[];
  live: BusLive;
  /** Buses on this route now (only with a fresh feed). */
  vehicles: { lat: number; lon: number; bearing?: number }[];
  alerts: BusAlert[] | null;
}
