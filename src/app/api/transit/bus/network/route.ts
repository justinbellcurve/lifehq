import { BUS_AGENCIES, busNetwork } from "@/lib/server/transit/bus";
import { bad, CACHE, failed, transitRequest, validDate } from "@/lib/server/transit/route";

/** GET /api/transit/bus/network?agency=miway&today=2026-12-17 → every stop and route, for search and Nearest on the device. */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const agency = r.params.get("agency");
  const today = r.params.get("today");
  if (!agency || !Object.hasOwn(BUS_AGENCIES, agency) || !validDate(today)) return bad("Give a bus agency and today's date.");
  try {
    const net = await busNetwork(agency, today);
    if (!net) return Response.json({ error: "The schedule isn't available." }, { status: 502 });
    return Response.json(net, { headers: CACHE });
  } catch (e) {
    return failed(`${agency} stops`, e);
  }
}
