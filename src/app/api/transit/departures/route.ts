import { departures } from "@/lib/server/transit";
import { bad, CACHE, failed, transitRequest, validDate, validStation } from "@/lib/server/transit/route";

/** GET /api/transit/departures?station=metrolinx:UN&date=2026-12-16 → { departures, stale } for that Toronto date. */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const station = r.params.get("station");
  const date = r.params.get("date");
  if (!validStation(station) || !validDate(date)) return bad("Give a station and a date.");
  try {
    const res = await departures(station, date);
    return res ? Response.json(res, { headers: CACHE }) : Response.json({ error: "No such station." }, { status: 404 });
  } catch (e) {
    return failed("departures", e);
  }
}
