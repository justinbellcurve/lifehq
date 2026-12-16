import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { departuresFor, indexData, onWallDate, ridesFor, tripDetail, type TransitData, type TransitIndex } from "@/lib/transitModel";
import type { TransitProvider } from "./types";

/** How long a loaded schedule is used before checking for the next daily build. */
const FRESH_MS = 60 * 60_000;

/**
 * Where the published schedule files are: TRANSIT_DATA_URL if set, else this repo's `transit-data`
 * branch on GitHub (from Vercel's system variables), else a local build in `.transit-data/`
 * (`node scripts/build-transit.mjs --out .transit-data`).
 */
function source(file: string): { url: string } | { path: string } {
  const base =
    process.env.TRANSIT_DATA_URL ??
    (process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG
      ? `https://raw.githubusercontent.com/${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}/transit-data`
      : null);
  return base ? { url: `${base.replace(/\/$/, "")}/${file}` } : { path: join(process.cwd(), ".transit-data", file) };
}

async function fetchData(file: string): Promise<TransitData> {
  const src = source(file);
  const text =
    "url" in src
      ? await fetch(src.url, { cache: "no-store" }).then((r) => {
          if (!r.ok) throw new Error(`schedule ${file} responded ${r.status}`);
          return r.text();
        })
      : await readFile(src.path, "utf8");
  const data = JSON.parse(text) as TransitData;
  if (data.v !== 1 || !Array.isArray(data.trips)) throw new Error(`schedule ${file} has an unknown format`);
  return data;
}

/**
 * A provider for an agency whose schedule comes from a GTFS feed via the daily build (one JSON file).
 * Kept in memory and refreshed hourly; the last good copy is kept if a refresh fails.
 */
export function gtfsSchedule(id: string, group: (stationId: string) => string): TransitProvider {
  let cached: { index: TransitIndex; at: number } | null = null;
  let pending: Promise<TransitIndex | null> | null = null;

  async function load(): Promise<TransitIndex | null> {
    if (cached && Date.now() - cached.at < FRESH_MS) return cached.index;
    pending ??= fetchData(`${id}.json`)
      .then((data) => {
        cached = { index: indexData(data), at: Date.now() };
        return cached.index;
      })
      .catch((e) => {
        console.error(`Transit ${id} schedule failed:`, e instanceof Error ? e.message : "unknown error");
        if (cached) cached.at = Date.now() - FRESH_MS + 5 * 60_000; // retry in 5 minutes
        return cached?.index ?? null;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  }

  return {
    id,
    stationGroup: group,
    load,
    async departures(station, date) {
      const ix = await load();
      return ix ? onWallDate(date, (s) => departuresFor(ix, station, s), (d) => d.dep) : [];
    },
    async trip(key, service) {
      const ix = await load();
      return ix ? tripDetail(ix, key, service) : null;
    },
    async rides(from, to, date) {
      const ix = await load();
      return ix ? onWallDate(date, (s) => ridesFor(ix, from, to, s), (r) => r.dep) : [];
    },
  };
}
