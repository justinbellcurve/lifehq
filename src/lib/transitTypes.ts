/* Shapes the /api/transit routes return (shared by the server and the client). */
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
