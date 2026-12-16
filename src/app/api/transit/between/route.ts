import { rides } from "@/lib/server/transit";
import { bad, CACHE, failed, transitRequest, validDate, validStation } from "@/lib/server/transit/route";

/** GET /api/transit/between?from=metrolinx:A&to=metrolinx:B&date=2026-12-16 → trains that stop at both, with arrival and duration. */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const from = r.params.get("from");
  const to = r.params.get("to");
  const date = r.params.get("date");
  if (!validStation(from) || !validStation(to) || !validDate(date)) return bad("Give two stations and a date.");
  try {
    const res = await rides(from, to, date);
    return res ? Response.json(res, { headers: CACHE }) : Response.json({ error: "No such station." }, { status: 404 });
  } catch (e) {
    return failed("between", e);
  }
}
