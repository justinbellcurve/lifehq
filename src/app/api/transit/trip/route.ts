import { trip } from "@/lib/server/transit";
import { bad, CACHE, failed, transitRequest, validDate, validKey } from "@/lib/server/transit/route";

/** GET /api/transit/trip?agency=go&trip=1234&service=2026-12-16 → every stop and time, and where a through train continues. */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const agency = r.params.get("agency");
  const key = r.params.get("trip");
  const service = r.params.get("service");
  if (!agency || !/^[a-z]{1,12}$/.test(agency) || !validKey(key) || !validDate(service)) return bad("Give an agency, a trip and a service date.");
  try {
    const res = await trip(agency, key, service);
    return res ? Response.json(res, { headers: CACHE }) : Response.json({ error: "No such trip." }, { status: 404 });
  } catch (e) {
    return failed("trip", e);
  }
}
