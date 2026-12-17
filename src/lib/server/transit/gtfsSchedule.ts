import "server-only";
import { departuresFor, indexData, onWallDate, ridesFor, tripDetail, type TransitData, type TransitIndex } from "@/lib/transitModel";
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
  /** Runs a query on yesterday's and today's service (after-midnight trains), each from its own file. */
  async function onDate<T>(date: string, run: (ix: TransitIndex, service: string) => T[], at: (item: T) => number) {
    const yesterday = new Date(`${date}T12:00:00Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const y = yesterday.toISOString().slice(0, 10);
    const ix = new Map([
      [y, await forDate(y)],
      [date, await forDate(date)],
    ]);
    return onWallDate(date, (s) => (ix.get(s) ? run(ix.get(s)!, s) : []), at);
  }

  return {
    id,
    stationGroup: group,
    current: async (today) => index(await set.current(today)),
    covers: async (date) => (await set.entries()).some((e) => e.dates.includes(date)),
    coverage: (today) => set.coverage(today),
    departures: (station, date) => onDate(date, (ix, s) => departuresFor(ix, station, s), (d) => d.dep),
    async trip(key, service) {
      const ix = await forDate(service);
      return ix ? tripDetail(ix, key, service) : null;
    },
    rides: (from, to, date) => onDate(date, (ix, s) => ridesFor(ix, from, to, s), (r) => r.dep),
  };
}
