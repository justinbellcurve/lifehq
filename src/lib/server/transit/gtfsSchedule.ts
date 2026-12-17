import "server-only";
import { addDays, departuresFor, hasDirectTrain, indexData, onWallDate, ridesFor, tripDetail, upcoming, wallAt, type TransitData, type TransitIndex } from "@/lib/transitModel";
import { scheduleSet } from "./scheduleFiles";
import type { TransitProvider } from "./types";

/**
 * A provider for an agency whose trips come from a GTFS feed via the daily build. Its schedule files
 * sit side by side (scheduleFiles.ts); each service date is answered from its own file, so stop IDs
 * from two files are never mixed.
 */
export function gtfsSchedule(id: string, group: (stationId: string) => string): TransitProvider {
  const indexes = new WeakMap<TransitData, TransitIndex>();
  const set = scheduleSet<TransitData>(id, (json, file) => {
    const data = json as TransitData;
    if (data.v !== 1 || !Array.isArray(data.trips)) throw new Error(`schedule ${file} has an unknown format`);
    return data;
  });
  const index = (data: TransitData | null) => {
    if (!data) return null;
    let ix = indexes.get(data);
    if (!ix) indexes.set(data, (ix = indexData(data)));
    return ix;
  };
  const forDate = async (date: string) => index(await set.forDate(date));
  /** Service dates, each answered from its own file (loaded first: the model's queries are synchronous). */
  async function loadRange(first: string, last: string) {
    const out = new Map<string, TransitIndex | null>();
    for (let d = first; d <= last; d = addDays(d, 1)) out.set(d, await forDate(d));
    return out;
  }
  /** How far back and ahead a query looks, and the station's zone, from the schedule nearest `date`. */
  async function reach(date: string, station?: string) {
    const ix = (await forDate(date)) ?? index(await set.current(date));
    return { back: ix?.lookBack ?? 1, zone: ix?.zone, stationZone: (station && ix?.stationZone.get(station)) || ix?.zone };
  }
  /**
   * A query for a wall date at a station (its own zone): every service date that can have trains on
   * it, from yesterday's after-midnight trains to a train four days out, and one day ahead for a
   * station west of the agency's zone.
   */
  async function onDate<T>(date: string, station: string, run: (ix: TransitIndex, service: string) => T[], at: (item: T) => number) {
    const { back, stationZone } = await reach(date, station);
    const ahead = stationZone && stationZone !== (await reach(date)).zone ? 1 : 0;
    const ix = await loadRange(addDays(date, -back), addDays(date, ahead));
    return onWallDate(date, (s) => (ix.get(s) ? run(ix.get(s)!, s) : []), at, stationZone, back, ahead);
  }
  /** The next `limit` trains after `after`, up to `days` days out, in one pass. */
  async function next<T>(after: number, days: number, limit: number, run: (ix: TransitIndex, service: string) => T[], at: (item: T) => number) {
    const probe = index(await set.current(wallAt(after).date));
    const zone = probe?.zone;
    const start = wallAt(after, zone).date;
    const back = probe?.lookBack ?? 1;
    const ix = await loadRange(addDays(start, -back), addDays(start, days + 1));
    return upcoming(after, days, limit, (s) => (ix.get(s) ? run(ix.get(s)!, s) : []), at, zone, back, 1);
  }

  return {
    id,
    stationGroup: group,
    current: async (today) => index(await set.current(today)),
    covers: async (date) => (await set.entries()).some((e) => e.dates.includes(date)),
    coverage: (today) => set.coverage(today),
    departures: (station, date) => onDate(date, station, (ix, s) => departuresFor(ix, station, s), (d) => d.dep),
    async trip(key, service) {
      const ix = await forDate(service);
      return ix ? tripDetail(ix, key, service) : null;
    },
    rides: (from, to, date) => onDate(date, from, (ix, s) => ridesFor(ix, from, to, s), (r) => r.dep),
    nextDepartures: (station, after, days, limit) => next(after, days, limit, (ix, s) => departuresFor(ix, station, s), (d) => d.dep),
    nextRides: (from, to, after, days, limit) => next(after, days, limit, (ix, s) => ridesFor(ix, from, to, s), (r) => r.dep),
    async direct(from, to, today) {
      const ix = index(await set.current(today));
      return !!ix && hasDirectTrain(ix, from, to);
    },
  };
}
