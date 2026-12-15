import "server-only";
import { cacheLife } from "next/cache";
import { hex, homeVenue, teamColors, type Game, type GameState, type LeagueId, type Side, type Team, type Venue } from "@/lib/sportsModel";
import { num, SourceError, trimGames, type SportsProvider } from "./types";

/*
 * ESPN's public site API (unofficial, no key): teams with logos and colours, team schedules with
 * results, and the league scoreboard for live scores.
 */

const BASE = "https://site.api.espn.com/apis/site/v2/sports";

const PATH: Partial<Record<LeagueId, string>> = {
  nhl: "hockey/nhl",
  nba: "basketball/nba",
  mlb: "baseball/mlb",
  nfl: "football/nfl",
  mls: "soccer/usa.1",
  wnba: "basketball/wnba",
};

function path(league: LeagueId) {
  const p = PATH[league];
  if (!p) throw new Error(`ESPN doesn't cover ${league}`);
  return p;
}

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" } });
  if (!res.ok) throw new SourceError("ESPN", res.status);
  return (await res.json()) as T;
}

// ---------- raw shapes (only what's read) ----------

interface Logo {
  href: string;
  rel?: string[];
}
interface EspnTeam {
  id: string;
  abbreviation?: string;
  displayName?: string;
  shortDisplayName?: string;
  name?: string;
  location?: string;
  color?: string;
  alternateColor?: string;
  isActive?: boolean;
  logos?: Logo[];
  logo?: string;
  franchise?: { venue?: EspnVenue };
}
interface EspnVenue {
  fullName?: string;
  address?: { city?: string; state?: string; country?: string };
}
interface Competitor {
  id?: string;
  homeAway?: "home" | "away";
  winner?: boolean;
  score?: string | { value?: number; displayValue?: string };
  team?: EspnTeam;
}
interface Status {
  type?: { name?: string; state?: string; completed?: boolean; detail?: string; shortDetail?: string };
}
interface Broadcast {
  media?: { shortName?: string };
  names?: string[];
}
interface EspnEvent {
  id: string;
  date: string;
  timeValid?: boolean;
  seasonType?: { type?: number; name?: string };
  season?: { type?: number; slug?: string };
  status?: Status;
  competitions?: {
    status?: Status;
    venue?: EspnVenue;
    competitors?: Competitor[];
    broadcasts?: Broadcast[];
    neutralSite?: boolean;
  }[];
}

const logoOf = (t: EspnTeam) => {
  const logos = t.logos ?? [];
  const isDark = (l: Logo) => l.rel?.includes("dark");
  const plain = logos.find((l) => l.rel?.includes("default")) ?? logos.find((l) => !isDark(l));
  const dark = logos.find((l) => isDark(l) && !l.rel?.includes("scoreboard"));
  return { logo: plain?.href ?? t.logo, logoDark: dark?.href };
};

const venueOf = (v: EspnVenue | undefined): Venue | undefined =>
  v?.fullName ? { name: v.fullName, city: v.address?.city, region: v.address?.state, country: v.address?.country } : undefined;

function toTeam(league: LeagueId, t: EspnTeam): Team {
  const abbr = t.abbreviation ?? "";
  return {
    league,
    provider: "espn",
    id: t.id,
    name: t.displayName ?? t.name ?? abbr,
    // Soccer's short names are just the city ("Toronto"), so clubs keep their full name ("Toronto FC").
    short: league === "mls" ? (t.displayName ?? abbr) : (t.shortDisplayName ?? t.name ?? abbr),
    abbr,
    location: t.location,
    ...logoOf(t),
    colors: teamColors(league, abbr, [hex(t.color), hex(t.alternateColor)]),
  };
}

const scoreOf = (s: Competitor["score"]) => (typeof s === "object" ? num(s?.value ?? s?.displayValue) : num(s));

function side(c: Competitor): Side {
  const t = c.team ?? ({ id: c.id ?? "" } as EspnTeam);
  return {
    id: t.id ?? c.id ?? "",
    name: t.displayName ?? t.name ?? t.abbreviation ?? "",
    short: t.shortDisplayName ?? t.name,
    abbr: t.abbreviation ?? "",
    ...logoOf(t),
    score: scoreOf(c.score),
    winner: c.winner,
  };
}

function stateOf(s: Status | undefined): GameState {
  const name = s?.type?.name ?? "";
  if (/POSTPONED|DELAYED/.test(name)) return "postponed";
  if (/CANCEL|FORFEIT|SUSPENDED/.test(name)) return "canceled";
  const st = s?.type?.state;
  return st === "in" ? "live" : st === "post" ? "post" : "pre";
}

/** ESPN event → Game, or null if it has no two sides. */
function toGame(league: LeagueId, e: EspnEvent): Game | null {
  const comp = e.competitions?.[0];
  const cs = comp?.competitors ?? [];
  const home = cs.find((c) => c.homeAway === "home");
  const away = cs.find((c) => c.homeAway === "away");
  if (!home || !away) return null;
  const status = comp?.status ?? e.status;
  const state = stateOf(status);
  const detail = status?.type?.shortDetail ?? status?.type?.detail ?? "";
  const extra = state === "post" ? (/\bSO\b/.test(detail) ? "SO" : /OT\b|\/\d+$|AET|Pens/i.test(detail) ? "OT" : undefined) : undefined;
  const tv = [...new Set((comp?.broadcasts ?? []).flatMap((b) => (b.media?.shortName ? [b.media.shortName] : (b.names ?? []))))];
  const type = e.seasonType?.type ?? e.season?.type;
  const note = type === 3 ? "Playoffs" : type === 1 ? "Preseason" : undefined;
  return {
    id: e.id,
    league,
    start: e.date,
    ...(e.timeValid === false && { timeTbd: true }),
    state,
    home: side(home),
    away: side(away),
    venue: venueOf(comp?.venue),
    tv,
    ...(state !== "pre" && detail && { status: detail }),
    ...(extra && { extra }),
    ...(note && { note }),
  };
}

// ---------- cached calls ----------

async function teamList(league: LeagueId): Promise<Team[]> {
  "use cache";
  cacheLife({ stale: 3600, revalidate: 86_400, expire: 172_800 });
  const d = await get<{ sports?: { leagues?: { teams?: { team: EspnTeam }[] }[] }[] }>(`${BASE}/${path(league)}/teams?limit=200`);
  const teams = d.sports?.[0]?.leagues?.[0]?.teams ?? [];
  return teams
    .map((x) => x.team)
    .filter((t) => t.isActive !== false)
    .map((t) => toTeam(league, t))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function teamVenue(league: LeagueId, teamId: string): Promise<Venue | undefined> {
  "use cache";
  cacheLife({ stale: 3600, revalidate: 86_400, expire: 172_800 });
  const d = await get<{ team?: EspnTeam }>(`${BASE}/${path(league)}/teams/${encodeURIComponent(teamId)}`);
  return venueOf(d.team?.franchise?.venue);
}

interface ScheduleResponse {
  events?: EspnEvent[];
  requestedSeason?: { year?: number };
}

async function scheduleOf(league: LeagueId, teamId: string, query: string): Promise<{ games: Game[]; season?: number }> {
  "use cache";
  cacheLife({ stale: 600, revalidate: 10_800, expire: 21_600 });
  const d = await get<ScheduleResponse>(`${BASE}/${path(league)}/teams/${encodeURIComponent(teamId)}/schedule${query}`);
  return {
    games: (d.events ?? []).map((e) => toGame(league, e)).filter((g): g is Game => !!g),
    season: d.requestedSeason?.year,
  };
}

async function scoreboard(league: LeagueId, day: string): Promise<Game[]> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 30, expire: 60 });
  const d = await get<{ events?: EspnEvent[] }>(`${BASE}/${path(league)}/scoreboard?dates=${day}`);
  return (d.events ?? []).map((e) => toGame(league, e)).filter((g): g is Game => !!g);
}

/** YYYYMMDD in US Eastern (ESPN's scoreboard day), for today and yesterday (late games run past midnight). */
function scoreboardDays(now: number) {
  const day = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" }).replaceAll("-", "");
  return [...new Set([day(now - 86_400_000), day(now)])];
}

export const espn: SportsProvider = {
  teams: (league) => teamList(league),

  async schedule(league, teamId) {
    const soccer = league === "mls";
    const optional = (q: string) => scheduleOf(league, teamId, q).catch(() => ({ games: [] as Game[], season: undefined }));
    const [main, venue] = await Promise.all([scheduleOf(league, teamId, ""), teamVenue(league, teamId).catch(() => undefined)]);
    const season = main.season;
    const parts: Game[][] = [main.games];
    // Postseason games are a separate season type (soccer lists them with the season).
    if (!soccer && season) parts.push((await optional(`?season=${season}&seasontype=3`)).games);
    // Off-season (or early in one): last season's results for the recent list.
    if (parts.flat().filter((g) => g.state === "post").length < 5 && season) {
      const prev = await Promise.all([optional(`?season=${season - 1}`), ...(soccer ? [] : [optional(`?season=${season - 1}&seasontype=3`)])]);
      parts.push(...prev.map((p) => p.games));
    }
    const games = trimGames(parts.flat());
    return { games, venue: homeVenue(games, teamId, venue) };
  },

  async live(league) {
    const days = scoreboardDays(Date.now());
    const boards = await Promise.all(days.map((d) => scoreboard(league, d)));
    return boards.flat();
  },
};
