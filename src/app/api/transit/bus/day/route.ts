import { BUS_AGENCIES, busStopDay } from "@/lib/server/transit/bus";
import { bad, busId, CACHE, failed, transitRequest, validDate } from "@/lib/server/transit/route";

/** GET /api/transit/bus/day?stop=miway:0001&date=2026-12-25 → that date's scheduled departures at the stop. */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const stop = busId(r.params.get("stop"), BUS_AGENCIES);
  const date = r.params.get("date");
  if (!stop || !validDate(date)) return bad("Give a bus stop and date.");
  try {
    const day = await busStopDay(stop.agency, stop.id, date);
    if (!day) return Response.json({ error: "No such stop." }, { status: 404 });
    return Response.json(day, { headers: CACHE });
  } catch (e) {
    return failed(`${stop.agency} timetable`, e);
  }
}
