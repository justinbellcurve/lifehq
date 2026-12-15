/*
 * iCalendar (RFC 5545) for a team's games: the subscribed feed (/api/sports/calendar/…) and the
 * one-time download build their file here. Pure: no React, no fetching, no clock (pass `now`).
 * Public schedule data only (no scores, nothing about the user).
 */

import { leagueOf, sides, type Game, type LeagueId, type Sport } from "./sportsModel";

/** The team a calendar is for (names only). */
export interface CalendarTeam {
  league: LeagueId;
  id: string;
  name: string;
  short: string;
}

/** How long a game blocks out, by sport (broadcast windows, rounded). */
const LENGTH_MIN: Record<Sport, number> = { hockey: 180, basketball: 150, baseball: 180, football: 210, soccer: 120 };

/** Games with only a date get an all-day event on that date in this zone (the leagues are North American). */
const DATE_ZONE = "America/New_York";

const CRLF = "\r\n";

/** Text value escaping: backslash, semicolon, comma, newline. */
export function escapeText(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Folds a content line at 75 octets (UTF-8, never splitting a character), continuation lines start with a space. */
export function foldLine(line: string) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    // The first line holds 75 octets; continuations 74 (the leading space counts).
    const limit = parts.length ? 74 : 75;
    if (bytes + n > limit) {
      parts.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  parts.push(cur);
  return parts.join(`${CRLF} `);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 20261216T010000Z */
export const utcStamp = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
};

/** 20261216 (the game's date in DATE_ZONE) and the next day, for all-day events. */
function dateRange(ms: number) {
  const day = new Date(ms).toLocaleDateString("en-CA", { timeZone: DATE_ZONE });
  const [y, m, d] = day.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return [day.replaceAll("-", ""), `${next.getUTCFullYear()}${pad(next.getUTCMonth() + 1)}${pad(next.getUTCDate())}`];
}

/** "Maple Leafs vs Canadiens" / "Maple Leafs @ Wild" (from this team's side). */
export function gameTitle(g: Game, team: CalendarTeam) {
  const { home, them } = sides(g, team.id);
  const opp = them.short || them.name || them.abbr;
  const title = `${team.short} ${home ? "vs" : "@"} ${opp}`;
  if (g.state === "canceled") return `Cancelled: ${title}`;
  if (g.state === "postponed") return `Postponed: ${title}`;
  return g.note ? `${title} (${g.note})` : title;
}

function event(g: Game, team: CalendarTeam, now: number): string[] {
  const start = Date.parse(g.start);
  const sport = leagueOf(team.league).sport;
  const when = g.timeTbd
    ? (([a, b]) => [`DTSTART;VALUE=DATE:${a}`, `DTEND;VALUE=DATE:${b}`])(dateRange(start))
    : [`DTSTART:${utcStamp(start)}`, `DTEND:${utcStamp(start + LENGTH_MIN[sport] * 60_000)}`];
  const location = [g.venue?.name, g.venue?.city].filter(Boolean).join(", ");
  const desc = [
    `${leagueOf(team.league).short}${g.note ? ` ${g.note}` : ""}`,
    g.tv.length ? `TV: ${g.tv.join(", ")}` : "",
    g.timeTbd ? "Start time to be announced." : "",
    g.state === "postponed" ? "Postponed: a new date will be announced." : "",
    g.state === "canceled" ? "Cancelled." : "",
  ].filter(Boolean);
  return [
    "BEGIN:VEVENT",
    // Stable per game, whatever moves: a re-sync updates the event instead of duplicating it.
    `UID:${team.league}-${g.id}@lifehq`,
    `DTSTAMP:${utcStamp(now)}`,
    ...when,
    `SUMMARY:${escapeText(gameTitle(g, team))}`,
    ...(location ? [`LOCATION:${escapeText(location)}`] : []),
    `DESCRIPTION:${escapeText(desc.join("\n"))}`,
    `STATUS:${g.state === "canceled" ? "CANCELLED" : g.state === "postponed" ? "TENTATIVE" : "CONFIRMED"}`,
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
  ];
}

export interface CalendarOptions {
  team: CalendarTeam;
  games: Game[];
  /** Time of generation (DTSTAMP). */
  now: number;
  /**
   * "feed": every game the schedule has (past ones stay on the calendar), postponed and cancelled
   * ones marked. "download": upcoming games only, without postponed or cancelled ones.
   */
  kind: "feed" | "download";
}

/** Which games a calendar holds. */
export function calendarGames({ games, now, kind }: Pick<CalendarOptions, "games" | "now" | "kind">) {
  const sorted = [...games].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  if (kind === "feed") return sorted;
  return sorted.filter((g) => g.state === "pre" && Date.parse(g.start) > now);
}

/** The whole VCALENDAR, CRLF line endings, folded. */
export function buildCalendar(opts: CalendarOptions): string {
  const { team, now, kind } = opts;
  const name = `${team.name} (${leagueOf(team.league).short})`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LifeHQ//My teams//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(name)}`,
    ...(kind === "feed"
      ? // How often subscribers should check back (the schedule behind it is cached ~3 h).
        ["REFRESH-INTERVAL;VALUE=DURATION:PT3H", "X-PUBLISHED-TTL:PT3H"]
      : []),
    ...calendarGames(opts).flatMap((g) => event(g, team, now)),
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join(CRLF) + CRLF;
}

/** "toronto-maple-leafs.ics" */
export const calendarFileName = (team: CalendarTeam) =>
  `${team.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}.ics`;

/** Path of a team's subscribable feed (append to the site's origin). */
export const calendarFeedPath = (t: { league: LeagueId; provider: string; id: string }) =>
  `/api/sports/calendar/${t.league}/${t.provider}/${encodeURIComponent(t.id)}.ics`;
