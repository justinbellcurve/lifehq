import { BUS_AGENCIES, busStop } from "@/lib/server/transit/bus";
import { bad, busId, failed, transitRequest } from "@/lib/server/transit/route";

/** GET /api/transit/bus/stop?stop=miway:0001 → its next buses per route and direction (live where a bus is out), and alerts. */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const stop = busId(r.params.get("stop"), BUS_AGENCIES);
  if (!stop) return bad("Give a bus stop.");
  try {
    // Tests only (TRANSIT_TEST_CLOCK=1): answer for another moment, e.g. after midnight or on Dec 25.
    const at = process.env.TRANSIT_TEST_CLOCK === "1" ? Number(r.params.get("at")) || Date.now() : Date.now();
    const view = await busStop(stop.agency, stop.id, at);
    if (!view) return Response.json({ error: "No such stop." }, { status: 404 });
    return Response.json(view, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return failed(`${stop.agency} stop`, e);
  }
}
