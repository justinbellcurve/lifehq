import { sourceFailed, sportsRequest, validId } from "@/lib/server/sports/route";

/** GET /api/sports/schedule?league=nhl&team=21 → { games: Game[], venue? } (cached about 3 hours on the server). */
export async function GET(request: Request) {
  const r = await sportsRequest(request);
  if ("error" in r) return r.error;
  const team = r.params.get("team");
  if (!validId(team)) return Response.json({ error: "Give a team." }, { status: 400 });
  try {
    const schedule = await r.provider.schedule(r.league, team);
    return Response.json(schedule, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (e) {
    return sourceFailed("schedule", e);
  }
}
