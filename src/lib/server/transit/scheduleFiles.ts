import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pickSchedule, scheduleCoverage, type ScheduleEntry } from "@/lib/transitModel";

/** How long a manifest is used before checking for the next daily build. */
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

async function fetchJson(file: string): Promise<unknown> {
  const src = source(file);
  const text =
    "url" in src
      ? await fetch(src.url, { cache: "no-store" }).then((r) => {
          if (!r.ok) throw new Error(`schedule ${file} responded ${r.status}`);
          return r.text();
        })
      : await readFile(src.path, "utf8");
  return JSON.parse(text);
}

/**
 * A published data file, tried twice: GitHub's raw host can rate-limit (429) shared servers like
 * Vercel's, and a moment later it usually answers. Callers keep their last good copy for when both fail.
 */
export async function fetchDataFile(file: string): Promise<unknown> {
  try {
    return await fetchJson(file);
  } catch {
    await new Promise((r) => setTimeout(r, 400));
    return fetchJson(file);
  }
}

const validFile = (f: unknown): f is string => typeof f === "string" && /^[a-z]+-[\w.-]+\.json$/.test(f);

export interface ScheduleSet<T> {
  /** The schedule files listed now (refreshed hourly; the last good list is kept if a refresh fails). */
  entries(): Promise<ScheduleEntry[]>;
  /** The schedule for a service date (never mixed with another file), or null. */
  forDate(date: string): Promise<T | null>;
  /** For stations and lines: the schedule covering today, else the next one to start, else the newest. */
  current(today: string): Promise<T | null>;
  coverage(today: string): Promise<ReturnType<typeof scheduleCoverage> & { generated: string | null }>;
}

/**
 * An agency's schedules: `<agency>.json` lists its files side by side (the next schedule is
 * published before the current one ends), each loaded once (file names change with their content).
 * An older single-file `<agency>.json` still works, as one schedule.
 */
export function scheduleSet<T extends { generated: string; dates: string[] }>(agency: string, check: (data: unknown, file: string) => T): ScheduleSet<T> {
  let list: { entries: ScheduleEntry[]; at: number } | null = null;
  let pending: Promise<ScheduleEntry[]> | null = null;
  const files = new Map<string, Promise<T>>();

  async function entries(): Promise<ScheduleEntry[]> {
    if (list && Date.now() - list.at < FRESH_MS) return list.entries;
    pending ??= fetchJson(`${agency}.json`)
      .then((json) => {
        const j = json as { schedules?: unknown };
        let next: ScheduleEntry[];
        if (Array.isArray(j.schedules)) {
          next = j.schedules.filter((e): e is ScheduleEntry => validFile(e?.file) && typeof e.generated === "string" && Array.isArray(e.dates));
        } else {
          const data = check(json, `${agency}.json`);
          const file = `${agency}-${data.generated}.json`;
          files.set(file, Promise.resolve(data));
          next = [{ file, generated: data.generated, dates: data.dates }];
        }
        for (const f of files.keys()) if (!next.some((e) => e.file === f)) files.delete(f);
        list = { entries: next, at: Date.now() };
        return next;
      })
      .catch((e) => {
        console.error(`Transit ${agency} schedule list failed:`, e instanceof Error ? e.message : "unknown error");
        if (list) list.at = Date.now() - FRESH_MS + 5 * 60_000; // retry in 5 minutes
        return list?.entries ?? [];
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  }

  function load(e: ScheduleEntry): Promise<T> {
    let p = files.get(e.file);
    if (!p) {
      p = fetchJson(e.file).then((json) => check(json, e.file));
      p.catch(() => files.delete(e.file));
      files.set(e.file, p);
    }
    return p;
  }

  const safe = (e: ScheduleEntry | null | undefined) =>
    e
      ? load(e).catch((err) => {
          console.error(`Transit ${agency} schedule failed:`, err instanceof Error ? err.message : "unknown error");
          return null;
        })
      : Promise.resolve(null);

  return {
    entries,
    async forDate(date) {
      return safe(pickSchedule(await entries(), date));
    },
    async current(today) {
      const all = await entries();
      const next = all.filter((e) => e.dates.some((d) => d > today)).sort((a, b) => a.dates[0].localeCompare(b.dates[0]))[0];
      return safe(pickSchedule(all, today) ?? next ?? all.toSorted((a, b) => b.generated.localeCompare(a.generated))[0]);
    },
    async coverage(today) {
      const all = await entries();
      return { ...scheduleCoverage(all, today), generated: all.map((e) => e.generated).sort().at(-1) ?? null };
    },
  };
}
