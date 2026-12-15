/*
 * Sports: the shapes every provider returns (teams, games) and the pure logic the widget shares
 * (W/L/T/OTL, live status, local times). No React, no fetching: server and client both use it.
 */

export type LeagueId = "nhl" | "mlb" | "nba" | "nfl" | "cfl" | "mls" | "pwhl" | "wnba";
export type Sport = "hockey" | "baseball" | "basketball" | "football" | "soccer";

export interface League {
  id: LeagueId;
  name: string;
  short: string;
  sport: Sport;
  /** Hotlinked from the provider (never committed). */
  logo: string;
}

const espnLeagueLogo = (l: string) => `https://a.espncdn.com/i/teamlogos/leagues/500/${l}.png`;

export const LEAGUES: League[] = [
  { id: "nhl", short: "NHL", name: "National Hockey League", sport: "hockey", logo: espnLeagueLogo("nhl") },
  { id: "nba", short: "NBA", name: "National Basketball Association", sport: "basketball", logo: espnLeagueLogo("nba") },
  { id: "mlb", short: "MLB", name: "Major League Baseball", sport: "baseball", logo: espnLeagueLogo("mlb") },
  { id: "nfl", short: "NFL", name: "National Football League", sport: "football", logo: espnLeagueLogo("nfl") },
  {
    id: "cfl",
    short: "CFL",
    name: "Canadian Football League",
    sport: "football",
    logo: "https://r2.thesportsdb.com/images/media/league/badge/ffypv51488739128.png",
  },
  { id: "mls", short: "MLS", name: "Major League Soccer", sport: "soccer", logo: espnLeagueLogo("mls") },
  {
    id: "pwhl",
    short: "PWHL",
    name: "Professional Women's Hockey League",
    sport: "hockey",
    logo: "https://r2.thesportsdb.com/images/media/league/badge/lcyvdm1784269511.png",
  },
  { id: "wnba", short: "WNBA", name: "Women's National Basketball Association", sport: "basketball", logo: espnLeagueLogo("wnba") },
];

export const LEAGUE_IDS = LEAGUES.map((l) => l.id);
export const isLeagueId = (v: unknown): v is LeagueId => typeof v === "string" && (LEAGUE_IDS as string[]).includes(v);
export const leagueOf = (id: LeagueId) => LEAGUES.find((l) => l.id === id)!;

/** Where a league's data comes from. Swap a league to another source here (and in the server's provider map). */
export type ProviderId = "espn" | "thesportsdb" | "hockeytech";

export interface Venue {
  name: string;
  city?: string;
  region?: string;
  country?: string;
}

export interface Team {
  league: LeagueId;
  provider: ProviderId;
  /** The provider's team ID. */
  id: string;
  /** "Toronto Maple Leafs" */
  name: string;
  /** "Maple Leafs" */
  short: string;
  abbr: string;
  location?: string;
  logo?: string;
  /** A version for dark backgrounds, when the provider has one. */
  logoDark?: string;
  /** [primary, secondary] as "#rrggbb". */
  colors: [string, string];
  /** Home arena or stadium. */
  venue?: Venue;
}

/** A team in the synced "sportsTeams" list. */
export interface FollowedTeam extends Team {
  favorite: boolean;
}

export const teamKey = (t: { league: LeagueId; id: string }) => `${t.league}:${t.id}`;

export type GameState = "pre" | "live" | "post" | "postponed" | "canceled";

export interface Side {
  id: string;
  name: string;
  short?: string;
  abbr: string;
  logo?: string;
  logoDark?: string;
  score?: number;
  winner?: boolean;
}

export interface Game {
  id: string;
  league: LeagueId;
  /** ISO instant with offset or Z. */
  start: string;
  /** The date is set but the time isn't (show the date only). */
  timeTbd?: boolean;
  state: GameState;
  home: Side;
  away: Side;
  venue?: Venue;
  tv: string[];
  /** The provider's short status while live or after: "2nd 12:34", "Top 5th", "Final/OT". */
  status?: string;
  /** Ended in overtime / extra innings ("OT") or a shootout ("SO"). */
  extra?: "OT" | "SO";
  /** Playoffs, preseason, etc. (regular season omitted). */
  note?: string;
}

export interface TeamSchedule {
  /** Sorted by start. Up to ~10 recent and every upcoming game the provider gives. */
  games: Game[];
}

// ---------- game logic ----------

const startMs = (g: Game) => Date.parse(g.start);

/** A game is treated as possibly live from its start until this long after (if the feed hasn't said final). */
const MAX_GAME_MS = 4.5 * 3600_000;

/**
 * Live by the feed, or "should be": started, not final, within MAX_GAME_MS. Schedules are cached for
 * hours, so a game that has started since is polled for live scores.
 */
export function maybeLive(g: Game, now: number) {
  if (g.state === "live") return true;
  if (g.state !== "pre") return false;
  const t = startMs(g);
  return t <= now && now - t < MAX_GAME_MS;
}

export interface TeamView {
  live?: Game;
  next?: Game;
  last?: Game;
  upcoming: Game[];
  recent: Game[];
}

/** Today's live game, the next one, the last result, and the lists for a team's overview. */
export function teamView(games: Game[], now: number): TeamView {
  const sorted = [...games].sort((a, b) => startMs(a) - startMs(b));
  const live = sorted.find((g) => maybeLive(g, now));
  const upcoming = sorted.filter((g) => g !== live && (g.state === "pre" || g.state === "postponed") && startMs(g) > now);
  const recent = sorted.filter((g) => g.state === "post").reverse().slice(0, 5);
  return { live, next: upcoming[0], last: recent[0], upcoming, recent };
}

/** The team's side and the opponent's. */
export function sides(g: Game, teamId: string) {
  const home = g.home.id === teamId;
  return { home, us: home ? g.home : g.away, them: home ? g.away : g.home };
}

export type Outcome = "W" | "L" | "T" | "OTL";

/** W / L / T, and OTL for hockey losses in overtime or a shootout. */
export function outcome(g: Game, teamId: string, sport: Sport): Outcome | null {
  if (g.state !== "post") return null;
  const { us, them } = sides(g, teamId);
  if (us.score === undefined || them.score === undefined) return null;
  if (us.winner || us.score > them.score) return "W";
  if (them.winner || them.score > us.score) return sport === "hockey" && g.extra ? "OTL" : "L";
  return "T";
}

export const outcomeLabel: Record<Outcome, string> = { W: "Win", L: "Loss", T: "Tie", OTL: "Overtime loss" };

/** "3–2" from the team's side. */
export const scoreLine = (g: Game, teamId: string) => {
  const { us, them } = sides(g, teamId);
  return `${us.score ?? 0}–${them.score ?? 0}`;
};

/** The live status line, e.g. "2nd · 12:34", falling back to "In progress". */
export const liveStatus = (g: Game) => g.status?.trim() || "In progress";

/**
 * A team's home venue: where most of its home games are (latest season first, so a team that just
 * moved gets its new building), or `fallback` (the provider's own record).
 */
export function homeVenue(games: Game[], teamId: string, fallback?: Venue): Venue | undefined {
  const counts = new Map<string, { v: Venue; n: number; last: number }>();
  for (const g of games) {
    if (g.home.id !== teamId || !g.venue?.name) continue;
    const c = counts.get(g.venue.name) ?? { v: g.venue, n: 0, last: 0 };
    c.n++;
    c.last = Math.max(c.last, Date.parse(g.start));
    counts.set(g.venue.name, c);
  }
  const best = [...counts.values()].sort((a, b) => b.n - a.n || b.last - a.last)[0];
  if (!best) return fallback;
  // Keep the provider's address details when it's the same building.
  return fallback && fallback.name === best.v.name ? { ...best.v, ...fallback } : { ...best.v, city: best.v.city ?? fallback?.city, country: best.v.country ?? fallback?.country };
}

const PROVINCES = /^(AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT|Alberta|British Columbia|Manitoba|New Brunswick|Newfoundland and Labrador|Nova Scotia|Ontario|Prince Edward Island|Quebec|Québec|Saskatchewan)$/i;

/** The venue's country as photo search knows it ("USA" → "United States"; a Canadian province → "Canada"). */
export function venueCountry(v: Venue): string {
  const c = v.country?.trim();
  if (c) return /^(usa|us|united states of america)$/i.test(c) ? "United States" : c;
  if (v.region && PROVINCES.test(v.region.trim())) return "Canada";
  return v.region ? "United States" : "";
}

// ---------- times (local to this device) ----------

const LOCALE = "en-CA";

export function gameTime(g: Game) {
  return new Date(g.start).toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit" });
}

/** "Tonight", "Tomorrow", "Wed, Dec 16" (local days). */
export function gameDay(g: Game, now: Date) {
  const d = new Date(g.start);
  const key = (x: Date) => x.toLocaleDateString("en-CA");
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (key(d) === key(now)) return d.getHours() >= 17 ? "Tonight" : "Today";
  if (key(d) === key(tomorrow)) return "Tomorrow";
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString(LOCALE, { weekday: "short", month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

/** "Tonight · 7:00 p.m." (the date only when the time isn't set). */
export const gameWhen = (g: Game, now: Date) => (g.timeTbd ? `${gameDay(g, now)} · Time TBD` : `${gameDay(g, now)} · ${gameTime(g)}`);

/** "Dec 13" (past games). */
export const gameDate = (g: Game, now: Date) => {
  const d = new Date(g.start);
  return d.toLocaleDateString(LOCALE, { month: "short", day: "numeric", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
};

// ---------- colours ----------

const HEX = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i;

/** "#rrggbb" or undefined. */
export function hex(v: string | null | undefined): string | undefined {
  const m = v?.trim().match(HEX);
  if (!m) return undefined;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

/**
 * Colours for leagues whose feeds don't carry them (CFL from TheSportsDB, PWHL from HockeyTech),
 * by league and abbreviation. Public team colours, not artwork.
 */
export const FALLBACK_COLORS: Record<string, [string, string]> = {
  "cfl:BC": ["#f05323", "#000000"],
  "cfl:CGY": ["#c8102e", "#000000"],
  "cfl:EDM": ["#124734", "#f2a900"],
  "cfl:HAM": ["#ffb81c", "#000000"],
  "cfl:MTL": ["#00205b", "#c8102e"],
  "cfl:OTT": ["#c8102e", "#000000"],
  "cfl:SSK": ["#00563f", "#ffffff"],
  "cfl:TOR": ["#002d72", "#6caddf"],
  "cfl:WPG": ["#003a70", "#b3995d"],
  "pwhl:BOS": ["#173f35", "#a6aeb1"],
  "pwhl:MIN": ["#2e1a47", "#a6aeb1"],
  "pwhl:MTL": ["#862633", "#eaaa00"],
  "pwhl:NY": ["#00bcb5", "#1d1d1b"],
  "pwhl:OTT": ["#e4002b", "#1d1d1b"],
  "pwhl:TOR": ["#307fe2", "#0c2340"],
  "pwhl:SEA": ["#0c4c5f", "#c4d600"],
  "pwhl:VAN": ["#0f4777", "#eeb111"],
};

const NEUTRAL: [string, string] = ["#5b6770", "#a6aeb1"];

export const teamColors = (league: LeagueId, abbr: string, given?: [string | undefined, string | undefined]): [string, string] => {
  const fallback = FALLBACK_COLORS[`${league}:${abbr}`] ?? NEUTRAL;
  return [given?.[0] ?? fallback[0], given?.[1] ?? fallback[1]];
};
