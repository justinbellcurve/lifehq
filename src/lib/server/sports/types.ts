import type { Game, LeagueId, Team, Venue } from "@/lib/sportsModel";

/**
 * One data source for one or more leagues. Every league goes through this, so a league can move to
 * another source by changing `providerFor` (index.ts) without touching the widget.
 */
export interface SportsProvider {
  /** Every team in the league (cached about a day). */
  teams(league: LeagueId): Promise<Team[]>;
  /** A team's recent and upcoming games, sorted (cached about 3 hours), and its home venue if known. */
  schedule(league: LeagueId, teamId: string): Promise<{ games: Game[]; venue?: Venue }>;
  /**
   * Current state of games that are (or should be) in progress, for live scores (cached about 30 s).
   * `ids` are the games the client is watching; providers with a league scoreboard may return more.
   */
  live(league: LeagueId, ids: string[]): Promise<Game[]>;
}

/** Recent results kept per team, and upcoming games returned at most. */
export const RECENT_KEEP = 10;
export const UPCOMING_KEEP = 30;

/**
 * Sorted, deduped, trimmed to the recent results and upcoming games the widget uses. Postponed or
 * canceled games already past their date are dropped (they were made up or never played).
 */
export function trimGames(games: Game[], now = Date.now()): Game[] {
  const byId = new Map<string, Game>();
  for (const g of games) byId.set(g.id, g);
  const sorted = [...byId.values()].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const done = sorted.filter((g) => g.state === "post");
  const rest = sorted.filter((g) => g.state !== "post" && !((g.state === "postponed" || g.state === "canceled") && Date.parse(g.start) < now - 86_400_000));
  return [...done.slice(-RECENT_KEEP), ...rest.slice(0, UPCOMING_KEEP)].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

export const num = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** Every source's failure says only which source and the HTTP status (no URLs: they can carry keys). */
export class SourceError extends Error {
  constructor(source: string, status: number | string) {
    super(`${source} responded ${status}`);
  }
}
