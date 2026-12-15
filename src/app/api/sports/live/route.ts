import { sourceFailed, sportsRequest, validId } from "@/lib/server/sports/route";

/**
 * GET /api/sports/live?league=nhl&ids=401892924,… → { games: Game[] }: the current state of games in
 * progress (cached about 30 s on the server). Called every minute only while a followed team is playing.
 */
export async function GET(request: Request) {
  const r = await sportsRequest(request);
  if ("error" in r) return r.error;
  const ids = (r.params.get("ids") ?? "").split(",").filter(validId).slice(0, 10);
  if (!ids.length) return Response.json({ error: "Give game ids." }, { status: 400 });
  try {
    const all = await r.provider.live(r.league, ids);
    const games = all.filter((g) => ids.includes(g.id));
    return Response.json({ games }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return sourceFailed("live scores", e);
  }
}
