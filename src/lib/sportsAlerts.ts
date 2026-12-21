/*
 * Game start alerts for favourite teams: the setting (shared with the future push job), which games
 * are due right now, and which alerts were closed (synced, so closing hides it on every device).
 * Pure (no imports but types), tested in sportsAlerts.test.ts.
 */

import type { FollowedTeam, Game } from "./sportsModel.ts";

// ---------- the setting: synced key `notifications.sports` ----------

export const SPORTS_NOTIFY_KEY = "notifications.sports";

export interface SportsNotify {
  v: 1;
  /**
   * On by default. `minutes`: how long before the start (10). `push`: whether the future push job
   * may send it too (on by default; nothing is sent yet).
   */
  gameStart: { on: boolean; minutes: number; push: boolean };
}

export const DEFAULT_SPORTS_NOTIFY: SportsNotify = { v: 1, gameStart: { on: true, minutes: 10, push: true } };

export function readSportsNotify(raw: unknown): SportsNotify {
  const g = (raw as Partial<SportsNotify> | null)?.gameStart;
  return {
    v: 1,
    gameStart: {
      on: typeof g?.on === "boolean" ? g.on : true,
      minutes: typeof g?.minutes === "number" && g.minutes > 0 && g.minutes <= 120 ? g.minutes : 10,
      push: typeof g?.push === "boolean" ? g.push : true,
    },
  };
}

// ---------- closed alerts: synced key `alerts:sports` ----------

export const SPORTS_DISMISS_KEY = "alerts:sports";

export interface DismissedAlerts {
  v: 1;
  /** Game id → when it was closed (ms). */
  dismissed: Record<string, number>;
}

const KEEP_MS = 2 * 86_400_000;

export function readDismissed(raw: unknown): DismissedAlerts {
  const d = (raw as Partial<DismissedAlerts> | null)?.dismissed;
  const dismissed: Record<string, number> = {};
  if (d && typeof d === "object") for (const [k, v] of Object.entries(d)) if (typeof v === "number") dismissed[k] = v;
  return { v: 1, dismissed };
}

/** Close these games' alert (old entries, over two days, are dropped). */
export function dismissGames(d: DismissedAlerts, ids: readonly string[], now: number): DismissedAlerts {
  const dismissed: Record<string, number> = {};
  for (const [k, at] of Object.entries(d.dismissed)) if (now - at < KEEP_MS) dismissed[k] = at;
  for (const id of ids) dismissed[id] = now;
  return { v: 1, dismissed };
}

// ---------- which games are due ----------

/** The alert stays up until this long after the start. */
export const AFTER_START_MS = 5 * 60_000;
/** From this long before the start, the start time is checked again (it may have moved). */
export const RECHECK_MS = 20 * 60_000;

export interface GameAlert {
  game: Game;
  /** The followed favourites playing in it (one game, two followed teams: shown once). */
  teams: FollowedTeam[];
}

export const startOf = (g: Game) => Date.parse(g.start);

/** Whether one game's alert shows now: a set time, not postponed, canceled or over, inside its window. */
export function isDue(g: Game, now: number, minutesBefore: number): boolean {
  if (g.timeTbd || (g.state !== "pre" && g.state !== "live")) return false;
  const t = startOf(g);
  return Number.isFinite(t) && now >= t - minutesBefore * 60_000 && now < t + AFTER_START_MS;
}

/** A game whose start should be checked again: not started, starting within RECHECK_MS. */
export const needsRecheck = (g: Game, now: number) => g.state === "pre" && !g.timeTbd && startOf(g) > now && startOf(g) - now <= RECHECK_MS;

/**
 * The games to alert about now, soonest first: every due, not closed game of the favourites given.
 * Two at once share one banner (the caller shows this whole list); a game two favourites play in is
 * listed once, with both teams.
 */
export function dueGameAlerts(entries: readonly { team: FollowedTeam; games: readonly Game[] }[], now: number, dismissed: DismissedAlerts, setting: SportsNotify): GameAlert[] {
  if (!setting.gameStart.on) return [];
  const byId = new Map<string, GameAlert>();
  for (const { team, games } of entries) {
    if (!team.favorite) continue;
    for (const g of games) {
      if (dismissed.dismissed[g.id] !== undefined || !isDue(g, now, setting.gameStart.minutes)) continue;
      const had = byId.get(g.id);
      if (had) {
        if (!had.teams.some((t) => t.league === team.league && t.id === team.id)) had.teams.push(team);
      } else byId.set(g.id, { game: g, teams: [team] });
    }
  }
  return [...byId.values()].sort((a, b) => startOf(a.game) - startOf(b.game) || a.game.id.localeCompare(b.game.id));
}

// ---------- text ----------

const sideName = (s: Game["home"]) => s.short || s.name;

/** "Canadiens at Maple Leafs". */
export const matchup = (g: Game) => `${sideName(g.away)} at ${sideName(g.home)}`;

/** "Starts in 10 min", "Starting now", "Started 3 min ago". */
export function startsIn(g: Game, now: number): string {
  const min = Math.round((startOf(g) - now) / 60_000);
  if (min > 0) return `Starts in ${min} min`;
  if (min === 0) return "Starting now";
  return `Started ${-min} min ago`;
}

/** What screen readers hear once per alert: "Game starting soon: Canadiens at Maple Leafs, 7:00 p.m., on Sportsnet." */
export function announcement(alerts: readonly GameAlert[], clock: (g: Game) => string): string {
  if (!alerts.length) return "";
  const parts = alerts.map(({ game }) => `${matchup(game)}, ${clock(game)}${game.tv.length ? `, on ${game.tv.join(", ")}` : ""}`);
  return `${alerts.length === 1 ? "Game starting soon" : "Games starting soon"}: ${parts.join("; ")}.`;
}
