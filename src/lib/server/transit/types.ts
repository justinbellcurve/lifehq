import type { Departure, Ride, TransitIndex, TripDetail } from "@/lib/transitModel";

/**
 * One agency's scheduled service. Every agency goes through this, so another agency (TTC, buses),
 * another city is a new provider, not a change to the widget. IDs here are the
 * agency's own; network.ts namespaces them ("go:UN") and merges stations agencies share.
 */
export interface TransitProvider {
  /** "go" */
  id: string;
  /** Stations that are the same place in several agencies share this key ("metrolinx:UN"). */
  stationGroup(stationId: string): string;
  /** Stations and lines come from this: the schedule covering today, else the next to start. */
  current(today: string): Promise<TransitIndex | null>;
  /** Whether any of its schedules has this service date. */
  covers(date: string): Promise<boolean>;
  coverage(today: string): Promise<{ covers: boolean; first: string | null; last: string | null; daysLeft: number; starts: string | null; generated: string | null }>;
  departures(stationId: string, date: string): Promise<Departure[]>;
  trip(key: string, service: string): Promise<TripDetail | null>;
  rides(from: string, to: string, date: string): Promise<Ride[]>;
}
