import type { Departure, Ride, TransitIndex, TripDetail } from "@/lib/transitModel";

/**
 * One agency's scheduled service. Every agency goes through this, so another agency (TTC, buses),
 * another city or live data is a new provider, not a change to the widget. IDs here are the
 * agency's own; network.ts namespaces them ("go:UN") and merges stations agencies share.
 */
export interface TransitProvider {
  /** "go" */
  id: string;
  /** Stations that are the same place in several agencies share this key ("metrolinx:UN"). */
  stationGroup(stationId: string): string;
  /** The loaded schedule, or null if none is available. */
  load(): Promise<TransitIndex | null>;
  departures(stationId: string, date: string): Promise<Departure[]>;
  trip(key: string, service: string): Promise<TripDetail | null>;
  rides(from: string, to: string, date: string): Promise<Ride[]>;
}
