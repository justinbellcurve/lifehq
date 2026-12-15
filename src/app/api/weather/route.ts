import { authConfigured, requireUser, unauthorized } from "@/lib/server/auth";
import { alertsConfigured, getAlerts, getForecast } from "@/lib/server/weather";
import type { WeatherResponse } from "@/lib/weatherModel";

/**
 * GET /api/weather?lat=43.59&lon=-79.64 → WeatherResponse (signed in only, when sign-in is set up).
 * Coordinates are rounded to 2 decimals (~1 km) so nearby requests share the server cache.
 * Alerts are best effort: without WEATHERAPI_KEY, or if WeatherAPI fails, `alerts` is null.
 */
export async function GET(request: Request) {
  if (authConfigured() && !(await requireUser(request))) return unauthorized();

  const params = new URL(request.url).searchParams;
  const lat = Number(params.get("lat"));
  const lon = Number(params.get("lon"));
  if (!params.get("lat") || !params.get("lon") || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) {
    return Response.json({ error: "Give lat and lon." }, { status: 400 });
  }
  const r = (v: number) => Math.round(v * 100) / 100;

  const [forecast, alerts] = await Promise.allSettled([
    getForecast(r(lat), r(lon)),
    alertsConfigured() ? getAlerts(r(lat), r(lon)) : Promise.resolve(null),
  ]);
  if (forecast.status === "rejected") {
    console.error("Weather forecast failed:", forecast.reason instanceof Error ? forecast.reason.message : "unknown error");
    return Response.json({ error: "Couldn't reach the weather service." }, { status: 502 });
  }
  if (alerts.status === "rejected") {
    console.warn("Weather alerts failed:", alerts.reason instanceof Error ? alerts.reason.message : "unknown error");
  }

  const body: WeatherResponse = { ...forecast.value, alerts: alerts.status === "fulfilled" ? alerts.value : null };
  return Response.json(body, { headers: { "Cache-Control": "private, max-age=300" } });
}
