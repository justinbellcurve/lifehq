"use client";

import type { CSSProperties } from "react";
import { SportArt } from "@/components/sports/SportArt";
import { TeamLogo } from "@/components/sports/TeamLogo";
import { leagueOf, outcomeLabel, sides, type Game, type Outcome, type Side, type Team } from "@/lib/sportsModel";

/** The logo a backdrop shows (the team's own, or e.g. the opponent's). */
export type BackdropLogo = Pick<Side, "logo" | "logoDark" | "abbr">;

/**
 * Behind a team's card or a game: a gradient in the team's colours (mixed into the theme's surface,
 * so text keeps its contrast in light and dark), the sport's gear drawn large and faint, and a logo,
 * large and subtle: the team's own unless `logo` gives another (the opponent's, for a game).
 * `placement`: "edge" bleeds it off the right side (the dashboard card); "center" shows all of it,
 * centred vertically at the right (a short panel). Decorative.
 */
export function TeamBackdrop({
  team,
  logo = team,
  placement = "edge",
  className = "",
  style,
}: {
  team: Team;
  logo?: BackdropLogo;
  placement?: "edge" | "center";
  className?: string;
  style?: CSSProperties;
}) {
  const [primary, secondary] = team.colors;
  const mix = (c: string, pct: number) => `color-mix(in oklab, ${c} ${pct}%, var(--surface))`;
  const box =
    placement === "edge"
      ? "top-1/2 right-[-8%] h-[125%] -translate-y-1/2"
      : "top-1/2 right-[4%] h-[82%] max-h-56 -translate-y-1/2";
  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      style={{ background: `linear-gradient(135deg, ${mix(primary, 30)} 0%, ${mix(primary, 16)} 55%, ${mix(secondary, 24)} 100%)`, ...style }}
      aria-hidden="true"
    >
      <SportArt sport={leagueOf(team.league).sport} className="absolute -bottom-[6%] left-[-4%] w-[58%] max-w-80 text-ink opacity-[0.09]" />
      {(logo.logo || logo.logoDark) && (
        <div className={`absolute aspect-square opacity-[0.1] ${box}`}>
          <TeamLogo logo={logo.logo} logoDark={logo.logoDark} abbr="" fill />
        </div>
      )}
    </div>
  );
}

/** "vs [logo] Canadiens" / "@ [logo] Canadiens". */
export function Opponent({ game, teamId, size = 24, className = "" }: { game: Game; teamId: string; size?: number; className?: string }) {
  const { home, them } = sides(game, teamId);
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>
      <span className="shrink-0 text-muted">{home ? "vs" : "@"}</span>
      <TeamLogo logo={them.logo} logoDark={them.logoDark} abbr={them.abbr} size={size} />
      <span className="truncate">{sideName(them)}</span>
      <span className="sr-only">{home ? " (home)" : " (away)"}</span>
    </span>
  );
}

/** "Canadiens" (the nickname when the feed has one). */
export const sideName = (s: Side) => s.short || s.name || s.abbr;

const OUTCOME_STYLE: Record<Outcome, string> = {
  W: "bg-good/15 text-good ring-good/40",
  L: "bg-danger/12 text-danger ring-danger/35",
  T: "bg-ink/8 text-ink ring-line",
  OTL: "bg-warn/15 text-warn ring-warn/40",
};

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  return (
    <span
      className={`inline-grid h-6 min-w-8 shrink-0 place-items-center rounded-md px-1.5 text-xs font-bold ring-1 ${OUTCOME_STYLE[outcome]}`}
      title={outcomeLabel[outcome]}
    >
      <span aria-hidden="true">{outcome}</span>
      <span className="sr-only">{outcomeLabel[outcome]}</span>
    </span>
  );
}

/** A pulsing dot and "Live". */
export function LiveBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full bg-danger/15 px-2.5 py-0.5 text-sm font-semibold text-danger ${className}`}>
      <span className="size-2 rounded-full bg-danger motion-safe:animate-pulse" aria-hidden="true" />
      Live
    </span>
  );
}

/** The score of a live game, both sides, with logos. */
export function LiveScore({ game, size = "lg" }: { game: Game; size?: "lg" | "md" }) {
  const big = size === "lg";
  const side = (s: Side, end = false) => (
    <span className={`flex min-w-0 items-center gap-2 ${end ? "flex-row-reverse" : ""}`}>
      <TeamLogo logo={s.logo} logoDark={s.logoDark} abbr={s.abbr} size={big ? 36 : 28} />
      <span className="grid min-w-0 justify-items-center">
        <span className={`font-display leading-none font-bold tabular-nums ${big ? "text-5xl" : "text-3xl"}`}>{s.score ?? 0}</span>
        <span className="text-xs font-semibold text-muted">{s.abbr}</span>
      </span>
    </span>
  );
  return (
    <div className="flex items-center gap-3" aria-label={`${game.away.name} ${game.away.score ?? 0}, ${game.home.name} ${game.home.score ?? 0}`}>
      {side(game.away)}
      <span className="text-2xl text-muted" aria-hidden="true">
        –
      </span>
      {side(game.home, true)}
    </div>
  );
}

/** "Scotiabank Arena · Sportsnet, TSN" */
export const venueAndTv = (g: Game) => [g.venue?.name, g.tv.slice(0, 3).join(", ")].filter(Boolean).join(" · ");
