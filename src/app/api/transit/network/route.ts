import { network } from "@/lib/server/transit";
import { bad, CACHE, failed, transitRequest, validDate } from "@/lib/server/transit/route";

/** GET /api/transit/network?today=2026-12-16 → stations (shared ones merged), lines with diagrams, each schedule's coverage. */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const today = r.params.get("today");
  if (!validDate(today)) return bad("Give today's date.");
  try {
    const net = await network(today);
    if (!net.stations.length) return Response.json({ error: "No schedule is available." }, { status: 503 });
    return Response.json(net, { headers: CACHE });
  } catch (e) {
    return failed("network", e);
  }
}
