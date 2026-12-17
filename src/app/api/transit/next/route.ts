import { nextTrains } from "@/lib/server/transit";
import { bad, CACHE, failed, transitRequest, validStation } from "@/lib/server/transit/route";

/** How far ahead to look: trains days apart, around holiday cancellations. */
const MAX_DAYS = 14;

/**
 * GET /api/transit/next?station=via:X&after=<ms>&limit=3, or ?from=…&to=… → the next trains, up to 14
 * days out, in one request (`direct`: whether any train links the two at all). The client rounds
 * `after` down to a quarter hour, so the answer caches.
 */
export async function GET(request: Request) {
  const r = await transitRequest(request);
  if ("error" in r) return r.error;
  const station = r.params.get("station");
  const from = r.params.get("from");
  const to = r.params.get("to");
  const after = Number(r.params.get("after"));
  const limit = Math.min(12, Math.max(1, Number(r.params.get("limit")) || 3));
  const days = Math.min(MAX_DAYS, Math.max(1, Number(r.params.get("days")) || MAX_DAYS));
  if (!Number.isFinite(after) || after < 1.6e12 || after > 4e12) return bad("Give a time.");
  if (station ? !validStation(station) : !validStation(from) || !validStation(to) || from === to) return bad("Give a station, or two different stations.");
  try {
    const res = await nextTrains({ ...(station ? { station } : { from: from!, to: to! }), after, days, limit });
    return res ? Response.json({ ...res, days }, { headers: CACHE }) : Response.json({ error: "No such station." }, { status: 404 });
  } catch (e) {
    return failed("next", e);
  }
}
