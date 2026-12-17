import { ttcLive } from "@/lib/server/transit/ttc";
import { bad, transitRequest, ttcSlug, validDate } from "@/lib/server/transit/route";

/** GET /api/transit/ttc/live?station=ttc:union&today=2026-12-16 → the next trains per platform, where live data can be trusted. */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const slug = ttcSlug(r.params.get("station"));
  const today = r.params.get("today");
  if (!slug || !validDate(today)) return bad("Give a TTC station and today's date.");
  return Response.json(await ttcLive(slug, today), { headers: { "Cache-Control": "private, no-store" } });
}
