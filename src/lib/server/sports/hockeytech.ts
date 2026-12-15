import "server-only";
import { cacheLife } from "next/cache";
import { homeVenue, teamColors, type Game, type GameState, type LeagueId, type Side, type Team, type Venue } from "@/lib/sportsModel";
import { num, SourceError, trimGames, type SportsProvider } from "./types";

/*
 * HockeyTech (LeagueStat), the feed behind the PWHL's own site: every game with live period and
 * clock. Used for the PWHL because TheSportsDB's free tier covers it poorly (no team list, one
 * next/last game, no live scores). Needs HOCKEYTECH_KEY (server-only).
 */

const BASE = "https://lscluster.hockeytech.com/feed/index.php";
const CLIENT: Partial<Record<LeagueId, string>> = { pwhl: "pwhl" };

export const hockeytechConfigured = () => !!process.env.HOCKEYTECH_KEY;

function client(league: LeagueId) {
  const c = CLIENT[league];
  if (!c) throw new Error(`HockeyTech isn't set up for ${league}`);
  return c;
}

async function feed<T>(league: LeagueId, params: Record<string, string>): Promise<T> {
  const key = process.env.HOCKEYTECH_KEY;
  if (!key) throw new SourceError("HockeyTech", "no key");
  const q = new URLSearchParams({ feed: "modulekit", key, client_code: client(league), fmt: "json", ...params });
  const res = await fetch(`${BASE}?${q}`, { cache: "no-store" });
  // Status only: the URL carries the key.
  if (!res.ok) throw new SourceError("HockeyTech", res.status);
  return ((await res.json()) as { SiteKit: T }).SiteKit;
}

const logoUrl = (league: LeagueId, teamId: string) => `https://assets.leaguestat.com/${client(league)}/logos/${teamId}.png`;

interface Season {
  season_id: string;
  career: string;
  playoff: string;
  start_date: string;
}
interface HtTeam {
  id: string;
  name: string;
  city?: string;
  code: string;
  nickname?: string;
  team_logo_url?: string;
}
interface HtGame {
  game_id?: string;
  id?: string;
  GameDateISO8601?: string;
  time_tbd?: string;
  date_tbd?: string;
  home_team: string;
  visiting_team: string;
  home_team_name?: string;
  visiting_team_name?: string;
  home_team_nickname?: string;
  visiting_team_nickname?: string;
  home_team_code?: string;
  visiting_team_code?: string;
  home_goal_count?: string;
  visiting_goal_count?: string;
  period?: string;
  game_clock?: string;
  intermission?: string;
  overtime?: string;
  shootout?: string;
  started?: string;
  final?: string;
  status?: string;
  game_status?: string;
  game_type?: string;
  venue_name?: string;
  venue_location?: string;
  broadcasters?: Record<string, { name?: string }[]> | [];
}
interface ScorebarGame {
  ID: string;
  GameDateISO8601: string;
  HomeID: string;
  VisitorID: string;
  HomeLongName: string;
  VisitorLongName: string;
  HomeNickname: string;
  VisitorNickname: string;
  HomeCode: string;
  VisitorCode: string;
  HomeGoals: string;
  VisitorGoals: string;
  Period: string;
  PeriodNameLong?: string;
  GameClock?: string;
  GameStatus: string;
  GameStatusString?: string;
  Intermission?: string;
  TimeTbd?: string;
  venue_name?: string;
  venue_location?: string;
}

const ordinal = (p: number) => (p === 1 ? "1st" : p === 2 ? "2nd" : p === 3 ? "3rd" : p === 4 ? "OT" : p >= 5 ? `${p - 3}OT` : "");

/** "Pacific Coliseum | Vancouver" + "Vancouver, BC" → venue. */
function venueOf(name?: string, location?: string): Venue | undefined {
  const [venue, cityFromName] = (name ?? "").split("|").map((s) => s.trim());
  if (!venue) return undefined;
  const [city, region] = (location ?? "").split(",").map((s) => s.trim());
  return { name: venue, city: city || cityFromName || undefined, region: region || undefined };
}

/** "2:34" from "00:02:34" / "02:34". */
const clock = (c?: string) => (c ?? "").replace(/^00:/, "").replace(/^0(\d:)/, "$1");

function liveText(period: number, gameClock: string | undefined, intermission: boolean) {
  const p = ordinal(period);
  if (!p) return "Starting";
  if (intermission) return `End of ${p}`;
  const c = clock(gameClock);
  return c && c !== "0:00" ? `${p} · ${c}` : p;
}

function toGame(league: LeagueId, g: HtGame): Game {
  const final = g.final === "1" || g.status === "4";
  const started = g.started === "1" || g.status === "2" || g.status === "3";
  const state: GameState = /postpon/i.test(g.game_status ?? "") ? "postponed" : /cancel/i.test(g.game_status ?? "") ? "canceled" : final ? "post" : started ? "live" : "pre";
  const scored = state === "post" || state === "live";
  const side = (id: string, name?: string, nick?: string, code?: string, goals?: string): Side => ({
    id,
    name: name ?? code ?? "",
    short: nick,
    abbr: code ?? "",
    logo: logoUrl(league, id),
    score: scored ? num(goals) : undefined,
  });
  const home = side(g.home_team, g.home_team_name, g.home_team_nickname, g.home_team_code, g.home_goal_count);
  const away = side(g.visiting_team, g.visiting_team_name, g.visiting_team_nickname, g.visiting_team_code, g.visiting_goal_count);
  if (state === "post" && home.score !== undefined && away.score !== undefined) {
    home.winner = home.score > away.score;
    away.winner = away.score > home.score;
  }
  const tv = Array.isArray(g.broadcasters) ? [] : [...new Set(Object.values(g.broadcasters ?? {}).flatMap((list) => list.map((b) => b.name ?? "")))].filter(Boolean);
  const extra = g.shootout === "1" || /SO/.test(g.game_status ?? "") ? "SO" : g.overtime === "1" || /OT/.test(g.game_status ?? "") ? "OT" : undefined;
  return {
    id: g.game_id ?? g.id ?? "",
    league,
    start: g.GameDateISO8601 ?? "",
    ...(g.time_tbd === "1" && { timeTbd: true }),
    state,
    home,
    away,
    venue: venueOf(g.venue_name, g.venue_location),
    tv,
    ...(state === "live" && { status: liveText(num(g.period) ?? 0, g.game_clock, g.intermission === "1") }),
    ...(state === "post" && { status: g.game_status }),
    ...(state === "post" && extra && { extra }),
    ...(/playoff/i.test(g.game_type ?? "") && { note: "Playoffs" }),
  };
}

function scorebarGame(league: LeagueId, s: ScorebarGame): Game {
  const status = s.GameStatus;
  const state: GameState = status === "4" ? "post" : status === "1" ? "pre" : "live";
  const scored = state !== "pre";
  const side = (id: string, name: string, nick: string, code: string, goals: string): Side => ({
    id,
    name,
    short: nick,
    abbr: code,
    logo: logoUrl(league, id),
    score: scored ? num(goals) : undefined,
  });
  const home = side(s.HomeID, s.HomeLongName, s.HomeNickname, s.HomeCode, s.HomeGoals);
  const away = side(s.VisitorID, s.VisitorLongName, s.VisitorNickname, s.VisitorCode, s.VisitorGoals);
  const extra = /SO/.test(s.GameStatusString ?? "") ? "SO" : /OT/.test(s.GameStatusString ?? "") ? "OT" : undefined;
  return {
    id: s.ID,
    league,
    start: s.GameDateISO8601,
    ...(s.TimeTbd === "1" && { timeTbd: true }),
    state,
    home,
    away,
    venue: venueOf(s.venue_name, s.venue_location),
    tv: [],
    ...(state === "live" && { status: liveText(num(s.Period) ?? 0, s.GameClock, s.Intermission === "1") }),
    ...(state === "post" && { status: s.GameStatusString }),
    ...(state === "post" && extra && { extra }),
  };
}

// ---------- cached calls ----------

const DAY = { stale: 3600, revalidate: 86_400, expire: 172_800 };
const HOURS = { stale: 600, revalidate: 10_800, expire: 21_600 };

/** Seasons that count (regular season and playoffs, not preseason), newest first, that have started by `today`. */
async function seasons(league: LeagueId, today: string): Promise<Season[]> {
  "use cache";
  cacheLife(DAY);
  const d = await feed<{ Seasons?: Season[] }>(league, { view: "seasons" });
  return (d.Seasons ?? []).filter((s) => s.career === "1" && s.start_date <= today).sort((a, b) => Number(b.season_id) - Number(a.season_id));
}

async function seasonGames(league: LeagueId, seasonId: string): Promise<Game[]> {
  "use cache";
  cacheLife(HOURS);
  const d = await feed<{ Schedule?: HtGame[] }>(league, { view: "schedule", season_id: seasonId });
  return (d.Schedule ?? []).map((g) => toGame(league, g)).filter((g) => g.id && g.start);
}

async function seasonTeams(league: LeagueId, seasonId: string): Promise<HtTeam[]> {
  "use cache";
  cacheLife(DAY);
  const d = await feed<{ Teamsbyseason?: HtTeam[] }>(league, { view: "teamsbyseason", season_id: seasonId });
  return d.Teamsbyseason ?? [];
}

async function scorebar(league: LeagueId): Promise<Game[]> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 30, expire: 60 });
  const d = await feed<{ Scorebar?: ScorebarGame[] }>(league, { view: "scorebar", numberofdaysback: "1", numberofdaysahead: "0" });
  return (d.Scorebar ?? []).map((s) => scorebarGame(league, s));
}

const todayKey = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });

/** The latest season plus the one before (recent results across the break between seasons). */
async function recentSeasons(league: LeagueId) {
  const list = await seasons(league, todayKey());
  return list.slice(0, 2);
}

export const hockeytech: SportsProvider = {
  async teams(league) {
    const [season] = await recentSeasons(league);
    if (!season) return [];
    const [teams, games] = await Promise.all([seasonTeams(league, season.season_id), seasonGames(league, season.season_id).catch(() => [])]);
    return teams
      .map(
        (t): Team => ({
          league,
          provider: "hockeytech",
          id: t.id,
          name: t.name,
          short: t.nickname || t.name,
          abbr: t.code,
          location: t.city,
          logo: t.team_logo_url || logoUrl(league, t.id),
          colors: teamColors(league, t.code),
          venue: homeVenue(games, t.id),
        }),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async schedule(league, teamId) {
    const list = await recentSeasons(league);
    const all = (await Promise.all(list.map((s) => seasonGames(league, s.season_id).catch(() => [])))).flat();
    const mine = all.filter((g) => g.home.id === teamId || g.away.id === teamId);
    return { games: trimGames(mine), venue: homeVenue(all, teamId) };
  },

  live: (league) => scorebar(league),
};
