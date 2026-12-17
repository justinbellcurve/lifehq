import { ttcAlerts } from "@/lib/server/transit/ttc";
import { bad, transitRequest, validDate } from "@/lib/server/transit/route";

/** GET /api/transit/ttc/alerts?today=2026-12-16 → current and planned alerts per rapid transit line (cached 60 s). */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const today = r.params.get("today");
  if (!validDate(today)) return bad("Give today's date.");
  try {
    return Response.json(await ttcAlerts(today), { headers: { "Cache-Control": "private, max-age=30" } });
  } catch (e) {
    console.error("TTC alerts failed:", e instanceof Error ? e.message : "unknown error");
    return Response.json({ error: "Couldn't load alerts." }, { status: 502 });
  }
}
