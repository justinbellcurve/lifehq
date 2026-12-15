import "server-only";
import { authConfigured, requireUser, unauthorized } from "@/lib/server/auth";
import { isLeagueId, type LeagueId } from "@/lib/sportsModel";
import { providerFor } from ".";
import type { SportsProvider } from "./types";

/** Shared by the /api/sports routes: sign-in (when set up), the league and its provider. */
export async function sportsRequest(
  request: Request,
): Promise<{ error: Response } | { params: URLSearchParams; league: LeagueId; provider: SportsProvider }> {
  if (authConfigured() && !(await requireUser(request))) return { error: unauthorized() };
  const params = new URL(request.url).searchParams;
  const league = params.get("league");
  if (!isLeagueId(league)) return { error: Response.json({ error: "Unknown league." }, { status: 400 }) };
  return { params, league, provider: providerFor(league, params.get("provider")) };
}

/** Logs the source's failure (status only) and answers 502. */
export function sourceFailed(what: string, e: unknown) {
  console.error(`Sports ${what} failed:`, e instanceof Error ? e.message : "unknown error");
  return Response.json({ error: "Couldn't reach the sports data source." }, { status: 502 });
}

/** IDs are digits (every source uses numeric IDs). */
export const validId = (v: string | null): v is string => !!v && /^\d{1,12}$/.test(v);
