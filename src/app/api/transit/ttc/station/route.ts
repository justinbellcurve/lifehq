import { ttcStation } from "@/lib/server/transit/ttc";
import { bad, CACHE, failed, transitRequest, ttcSlug, validDate } from "@/lib/server/transit/route";

/** GET /api/transit/ttc/station?station=ttc:union&date=2026-12-16 → each platform's service, yesterday to a week ahead. */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const slug = ttcSlug(r.params.get("station"));
  const date = r.params.get("date");
  if (!slug || !validDate(date)) return bad("Give a TTC station and date.");
  try {
    const view = await ttcStation(slug, date);
    if (!view) return Response.json({ error: "No such station." }, { status: 404 });
    return Response.json(view, { headers: CACHE });
  } catch (e) {
    return failed("TTC station", e);
  }
}
