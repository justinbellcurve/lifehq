import "server-only";
import { cacheLife } from "next/cache";
import { hex, homeVenue, teamColors, type Game, type GameState, type LeagueId, type Side, type Team, type Venue } from "@/lib/sportsModel";
import { num, SourceError, trimGames, type SportsProvider } from "./types";

/*
 * TheSportsDB v1 with the free public key. The free tier ignores the league on "all teams" and
 * restricts name search, and gives one next / one last event per team and 15 events per season. So
 * everything is looked up by ID: teams from the season's events plus a lookup each, and a team's
 * games from its last/next event plus the league's rounds around them (each round cached and shared
 * by every team). The free key allows about 12 calls before a 2-minute block, so calls go through
 * a limiter (10 per 125 s) and every lookup is kept to the few calls it needs: teams come from the
 * season's events (names and badges), not one lookup per team.
 */

const BASE = `https://www.thesportsdb.com/api/v1/json/${process.env.THESPORTSDB_KEY || "123"}`;

interface LeagueConfig {
  id: string;
  /** Rounds in season order (regular weeks, then playoff rounds as TheSportsDB numbers them). */
  rounds?: number[];
  /** Standard abbreviations by team ID (the feed's own are inconsistent, e.g. "HTC", "WBB"). */
  abbr?: Record<string, string>;
}

const LEAGUES: Partial<Record<LeagueId, LeagueConfig>> = {
  cfl: {
    id: "4405",
    // Weeks 1–21, then division semifinals (160), finals (150) and the Grey Cup (200).
    rounds: [...Array.from({ length: 21 }, (_, i) => i + 1), 160, 150, 200],
    abbr: {
      "135006": "BC",
      "135007": "CGY",
      "135008": "EDM",
      "135002": "HAM",
      "135003": "MTL",
      "135004": "OTT",
      "135009": "SSK",
      "135005": "TOR",
      "135010": "WPG",
    },
  },
  pwhl: { id: "5928" },
};

function config(league: LeagueId) {
  const c = LEAGUES[league];
  if (!c) throw new Error(`TheSportsDB isn't set up for ${league}`);
  return c;
}

// ---------- rate limit: ≤ 10 calls per 125 s (measured: ~12 calls, then 429 for 120 s), two retries on 429 ----------

const WINDOW_MS = 125_000;
const MAX_CALLS = 10;
const MIN_GAP_MS = 300;
const calls: number[] = [];
let queue: Promise<unknown> = Promise.resolve();

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function slot() {
  for (;;) {
    const now = Date.now();
    while (calls.length && now - calls[0] > WINDOW_MS) calls.shift();
    const gap = calls.length ? MIN_GAP_MS - (now - calls[calls.length - 1]) : 0;
    if (calls.length < MAX_CALLS && gap <= 0) {
      calls.push(now);
      return;
    }
    await wait(Math.max(gap, calls.length >= MAX_CALLS ? WINDOW_MS - (now - calls[0]) + 50 : 0));
  }
}

async function get<T>(path: string): Promise<T> {
  const run = async () => {
    for (let attempt = 0; ; attempt++) {
      await slot();
      const res = await fetch(`${BASE}/${path}`, { cache: "no-store" });
      if (res.status === 429 && attempt < 2) {
        await wait(Math.min(125, num(res.headers.get("retry-after")) ?? 60) * 1000);
        continue;
      }
      if (!res.ok) throw new SourceError("TheSportsDB", res.status);
      const text = await res.text();
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new SourceError("TheSportsDB", "an invalid body");
      }
    }
  };
  // One call at a time, so the window count stays exact.
  const p = queue.then(run, run);
  queue = p.catch(() => undefined);
  return p;
}

// ---------- raw shapes ----------

interface DbEvent {
  idEvent: string;
  idLeague?: string;
  strSeason?: string;
  intRound?: string;
  strTimestamp?: string;
  dateEvent?: string;
  strTime?: string;
  idHomeTeam: string;
  idAwayTeam: string;
  strHomeTeam?: string;
  strAwayTeam?: string;
  strHomeTeamBadge?: string;
  strAwayTeamBadge?: string;
  intHomeScore?: string | null;
  intAwayScore?: string | null;
  strStatus?: string | null;
  strPostponed?: string | null;
  strVenue?: string | null;
  strCity?: string | null;
  strCountry?: string | null;
  strTVStation?: string | null;
}
interface DbTeam {
  idTeam: string;
  idLeague?: string;
  strTeam: string;
  strTeamShort?: string | null;
  strColour1?: string | null;
  strColour2?: string | null;
  strStadium?: string | null;
  strLocation?: string | null;
  strCountry?: string | null;
  strBadge?: string | null;
  strLogo?: string | null;
}

/** "Hamilton Tiger-Cats" → "Tiger-Cats" (the last word, or the last two when hyphen-free names run long). */
const nickname = (name: string, location?: string) => {
  const city = location?.split(",")[0]?.trim();
  if (city && name.startsWith(city + " ")) return name.slice(city.length + 1);
  return name.split(" ").slice(-1)[0];
};

const abbrOf = (c: LeagueConfig, id: string, short?: string | null, name?: string) =>
  c.abbr?.[id] ?? (short?.trim() || (name ?? "").split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase());

function toTeam(league: LeagueId, c: LeagueConfig, t: DbTeam): Team {
  const abbr = abbrOf(c, t.idTeam, t.strTeamShort, t.strTeam);
  const [city, region] = (t.strLocation ?? "").split(",").map((s) => s.trim());
  return {
    league,
    provider: "thesportsdb",
    id: t.idTeam,
    name: t.strTeam,
    short: nickname(t.strTeam, t.strLocation ?? undefined),
    abbr,
    location: city || undefined,
    logo: t.strBadge || t.strLogo || undefined,
    colors: teamColors(league, abbr, [hex(t.strColour1), hex(t.strColour2)]),
    ...(t.strStadium && { venue: { name: t.strStadium, city: city || undefined, region: region || undefined, country: t.strCountry ?? undefined } }),
  };
}

const LIVE = /^(1H|2H|HT|Q[1-4]|OT|ET|P[1-3]|LIVE|IN ?PLAY|BT|PT)$/i;

function stateOf(e: DbEvent): GameState {
  const s = (e.strStatus ?? "").trim();
  if (e.strPostponed === "yes" || /postp|delay/i.test(s)) return "postponed";
  if (/canc|abandon/i.test(s)) return "canceled";
  if (/^(FT|AOT|AET|AP|PEN|Match Finished|Final)/i.test(s)) return "post";
  if (LIVE.test(s)) return "live";
  // Some events never get a status: a score on a past event means it's over.
  if (num(e.intHomeScore) !== undefined && num(e.intAwayScore) !== undefined && s === "") return "post";
  return "pre";
}

function toGame(league: LeagueId, c: LeagueConfig, e: DbEvent): Game {
  const state = stateOf(e);
  const s = (e.strStatus ?? "").trim();
  const stamp = e.strTimestamp || (e.dateEvent && `${e.dateEvent}T${e.strTime || "00:00:00"}`);
  const sideOf = (id: string, name?: string, badge?: string, score?: string | null): Side => {
    const sc = state === "post" || state === "live" ? num(score) : undefined;
    return { id, name: name ?? "", short: name ? nickname(name) : undefined, abbr: abbrOf(c, id, undefined, name), logo: badge || undefined, score: sc };
  };
  const home = sideOf(e.idHomeTeam, e.strHomeTeam, e.strHomeTeamBadge, e.intHomeScore);
  const away = sideOf(e.idAwayTeam, e.strAwayTeam, e.strAwayTeamBadge, e.intAwayScore);
  const round = num(e.intRound) ?? 0;
  const venue: Venue | undefined = e.strVenue ? { name: e.strVenue, city: e.strCity?.split(",")[0]?.trim() || undefined, country: e.strCountry ?? undefined } : undefined;
  return {
    id: e.idEvent,
    league,
    // Timestamps are UTC without a zone.
    start: stamp ? (/[zZ]|[+-]\d\d:?\d\d$/.test(stamp) ? stamp : `${stamp}Z`) : new Date(0).toISOString(),
    state,
    home,
    away,
    venue,
    tv: e.strTVStation ? e.strTVStation.split(/\s*,\s*/).filter(Boolean) : [],
    ...(state === "live" && s && { status: s }),
    ...(state === "post" && /^(AOT|AET)/i.test(s) && { extra: "OT" as const }),
    ...(round >= 100 && { note: round === 200 ? "Final" : "Playoffs" }),
  };
}

// ---------- cached calls ----------

const DAY = { stale: 3600, revalidate: 86_400, expire: 172_800 };
const HOURS = { stale: 600, revalidate: 10_800, expire: 21_600 };

async function currentSeason(leagueId: string): Promise<string | undefined> {
  "use cache";
  cacheLife(DAY);
  const d = await get<{ leagues?: { strCurrentSeason?: string }[] }>(`lookupleague.php?id=${leagueId}`);
  return d.leagues?.[0]?.strCurrentSeason ?? undefined;
}

/** The first events of a season (the free tier caps it at 15): used to find the league's teams. */
async function seasonEvents(leagueId: string, season: string): Promise<DbEvent[]> {
  "use cache";
  cacheLife(DAY);
  const d = await get<{ events?: DbEvent[] | null }>(`eventsseason.php?id=${leagueId}&s=${encodeURIComponent(season)}`);
  return d.events ?? [];
}

async function lookupTeam(teamId: string): Promise<DbTeam | null> {
  "use cache";
  cacheLife(DAY);
  const d = await get<{ teams?: DbTeam[] | null }>(`lookupteam.php?id=${encodeURIComponent(teamId)}`);
  return d.teams?.[0] ?? null;
}

async function teamEvents(kind: "next" | "last", teamId: string): Promise<DbEvent[]> {
  "use cache";
  cacheLife(HOURS);
  const d = await get<{ events?: DbEvent[] | null; results?: DbEvent[] | null }>(`events${kind}.php?id=${encodeURIComponent(teamId)}`);
  return d.events ?? d.results ?? [];
}

/** One round of a season (every game in it). Finished rounds keep for a week. */
async function roundEvents(leagueId: string, season: string, round: number): Promise<DbEvent[]> {
  "use cache";
  const d = await get<{ events?: DbEvent[] | null }>(`eventsround.php?id=${leagueId}&r=${round}&s=${encodeURIComponent(season)}`);
  const events = d.events ?? [];
  const done = events.length > 0 && events.every((e) => /^(FT|AOT|AET)/i.test(e.strStatus ?? ""));
  if (done) cacheLife({ stale: 3600, revalidate: 7 * 86_400, expire: 14 * 86_400 });
  else cacheLife(HOURS);
  return events;
}

async function lookupEvent(eventId: string): Promise<DbEvent | null> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 120 });
  const d = await get<{ events?: DbEvent[] | null }>(`lookupevent.php?id=${encodeURIComponent(eventId)}`);
  return d.events?.[0] ?? null;
}

async function teamList(league: LeagueId): Promise<Team[]> {
  "use cache";
  cacheLife(DAY);
  const c = config(league);
  const current = await currentSeason(c.id);
  // The current season may not be scheduled yet: fall back to the one before ("2027" → "2026", "2026-2027" → "2025-2026").
  const prev = current?.replace(/\d{4}/g, (y) => String(Number(y) - 1));
  let events = current ? await seasonEvents(c.id, current) : [];
  if (!events.length && prev) events = await seasonEvents(c.id, prev);
  // Teams from the events themselves (name, badge): no lookup per team. No venue here: early-season
  // games include neutral sites; the schedule finds the real home venue from its home games.
  const byId = new Map<string, DbTeam>();
  for (const e of events) {
    for (const [id, name, badge] of [
      [e.idHomeTeam, e.strHomeTeam, e.strHomeTeamBadge],
      [e.idAwayTeam, e.strAwayTeam, e.strAwayTeamBadge],
    ] as const) {
      if (!id || !name) continue;
      if (!byId.has(id)) byId.set(id, { idTeam: id, idLeague: c.id, strTeam: name, strBadge: badge });
    }
  }
  // A team with a bye through the first games (the free tier returns 15): look up just those.
  const missing = Object.keys(c.abbr ?? {}).filter((id) => !byId.has(id));
  for (const t of await Promise.all(missing.map((id) => lookupTeam(id)))) if (t) byId.set(t.idTeam, t);
  return [...byId.values()].map((t) => toTeam(league, c, t)).sort((a, b) => a.name.localeCompare(b.name));
}

export const thesportsdb: SportsProvider = {
  teams: (league) => teamList(league),

  async schedule(league, teamId) {
    const c = config(league);
    const [last, next] = await Promise.all([teamEvents("last", teamId).catch(() => []), teamEvents("next", teamId).catch(() => [])]);
    const events: DbEvent[] = [...last, ...next];
    const rounds = c.rounds;
    if (rounds) {
      // The rounds around the last game (recent results) and from the next one (upcoming).
      const around = (e: DbEvent | undefined, from: number, to: number) => {
        const i = e ? rounds.indexOf(num(e.intRound) ?? -1) : -1;
        return i < 0 || !e?.strSeason ? [] : rounds.slice(Math.max(0, i + from), i + to + 1).map((r) => [e.strSeason!, r] as const);
      };
      // Enough for the last 5 results (allowing a bye) and the next few games, in as few calls as possible.
      const wanted = [...around(last.at(-1), -5, -1), ...around(next[0], 0, 2)];
      const fetched = await Promise.all(wanted.map(([s, r]) => roundEvents(c.id, s, r).catch(() => [])));
      events.push(...fetched.flat());
    }
    const mine = events.filter((e) => e.idHomeTeam === teamId || e.idAwayTeam === teamId);
    const games = trimGames(mine.map((e) => toGame(league, c, e)));
    return { games, venue: homeVenue(games, teamId) };
  },

  async live(league, ids) {
    const c = config(league);
    const events = await Promise.all(ids.slice(0, 4).map((id) => lookupEvent(id).catch(() => null)));
    return events.filter((e): e is DbEvent => !!e).map((e) => toGame(league, c, e));
  },
};
