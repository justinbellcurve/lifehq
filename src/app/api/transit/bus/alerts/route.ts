import { BUS_AGENCIES, busAlerts } from "@/lib/server/transit/bus";
import { bad, transitRequest } from "@/lib/server/transit/route";

/** GET /api/transit/bus/alerts?agency=miway → current and planned alerts; 502 when they can't be read (never "no alerts"). */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const agency = r.params.get("agency");
  if (!agency || !Object.hasOwn(BUS_AGENCIES, agency)) return bad("Give a bus agency.");
  const alerts = await busAlerts(agency);
  if (!alerts) return Response.json({ error: "Alerts are unavailable." }, { status: 502 });
  return Response.json({ alerts }, { headers: { "Cache-Control": "private, no-store" } });
}
