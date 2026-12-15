import { sourceFailed, sportsRequest } from "@/lib/server/sports/route";

/** GET /api/sports/teams?league=nhl → { teams: Team[] } (cached about a day on the server). */
export async function GET(request: Request) {
  const r = await sportsRequest(request);
  if ("error" in r) return r.error;
  try {
    const teams = await r.provider.teams(r.league);
    return Response.json({ teams }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    return sourceFailed("teams", e);
  }
}
