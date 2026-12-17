import { BUS_AGENCIES, busRoute } from "@/lib/server/transit/bus";
import { bad, busId, failed, transitRequest, validDate } from "@/lib/server/transit/route";

/** GET /api/transit/bus/route?route=miway:23&today=2026-12-17 → its stops per direction, its shape and its buses now. */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const route = busId(r.params.get("route"), BUS_AGENCIES);
  const today = r.params.get("today");
  if (!route || !validDate(today)) return bad("Give a bus route and today's date.");
  try {
    const view = await busRoute(route.agency, route.id, today);
    if (!view) return Response.json({ error: "No such route." }, { status: 404 });
    return Response.json(view, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return failed(`${route.agency} route`, e);
  }
}
