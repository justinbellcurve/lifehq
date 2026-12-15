import "server-only";
import type { LeagueId, ProviderId } from "@/lib/sportsModel";
import { espn } from "./espn";
import { hockeytech, hockeytechConfigured } from "./hockeytech";
import { thesportsdb } from "./thesportsdb";
import type { SportsProvider } from "./types";

/**
 * Which source serves each league. To move a league, change it here (team IDs are per source, so
 * followed teams of that league would need following again).
 */
/** The named source, only if it serves this league (and is set up); else null. */
export function providerById(league: LeagueId, id: string | null | undefined): SportsProvider | null {
  const byId: Partial<Record<ProviderId, SportsProvider>> = {
    thesportsdb: league === "cfl" || league === "pwhl" ? thesportsdb : undefined,
    hockeytech: league === "pwhl" && hockeytechConfigured() ? hockeytech : undefined,
    espn: league !== "cfl" && league !== "pwhl" ? espn : undefined,
  };
  return (id && Object.hasOwn(byId, id) && byId[id as ProviderId]) || null;
}

export function providerFor(league: LeagueId, preferred?: string | null): SportsProvider {
  // A followed team keeps the source its ID came from, while that source still serves the league.
  const chosen = providerById(league, preferred);
  if (chosen) return chosen;
  switch (league) {
    case "cfl":
      return thesportsdb;
    case "pwhl":
      // HockeyTech when its key is set (full schedule, live scores); TheSportsDB otherwise.
      return hockeytechConfigured() ? hockeytech : thesportsdb;
    default:
      return espn;
  }
}
