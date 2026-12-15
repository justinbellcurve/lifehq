import "server-only";
import { cacheLife } from "next/cache";
import { alertKind, alertSeverity, type Forecast, type WeatherAlert } from "@/lib/weatherModel";

/*
 * Server side of the weather widget. Forecasts come from Open-Meteo (no key); alerts from
 * WeatherAPI.com with WEATHERAPI_KEY (server-only: never NEXT_PUBLIC_, never sent to the client,
 * never logged). Both are cached per rounded location with `use cache`.
 */

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const ALERTS_URL = "https://api.weatherapi.com/v1/alerts.json";

export const alertsConfigured = () => !!process.env.WEATHERAPI_KEY;

interface OpenMeteo {
  timezone: string;
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    weather_code: number;
    is_day: number;
    relative_humidity_2m: number;
    precipitation: number;
    wind_speed_10m: number;
    wind_gusts_10m: number;
    wind_direction_10m: number;
    uv_index: number;
  };
  hourly: { time: string[]; temperature_2m: number[]; weather_code: number[]; is_day: number[]; precipitation_probability: number[] };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    sunrise: string[];
    sunset: string[];
    uv_index_max: number[];
    precipitation_sum: number[];
    wind_speed_10m_max: number[];
    wind_gusts_10m_max: number[];
  };
}

/** Current, hourly and 8-day forecast. Cached 10 min (served up to 15 min while refreshing). */
export async function getForecast(lat: number, lon: number): Promise<Forecast> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 900 });
  const url =
    `${FORECAST_URL}?` +
    new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      current:
        "temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m,uv_index",
      hourly: "temperature_2m,weather_code,is_day,precipitation_probability",
      daily:
        "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max",
      timezone: "auto",
      forecast_days: "8",
    });
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Open-Meteo responded ${res.status}`);
  const d: OpenMeteo = await res.json();
  const c = d.current;
  const n = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

  // From the hour before now: enough for the next 24 h even when this copy is 15 minutes old.
  const from = Math.max(0, d.hourly.time.findIndex((t) => t.slice(0, 13) >= c.time.slice(0, 13)) - 1);
  const hourly = d.hourly.time.slice(from, from + 50).map((time, j) => {
    const i = from + j;
    return {
      time,
      temp: n(d.hourly.temperature_2m[i]),
      code: n(d.hourly.weather_code[i]),
      isDay: d.hourly.is_day[i] === 1,
      pop: n(d.hourly.precipitation_probability[i]),
    };
  });
  const daily = d.daily.time.map((date, i) => ({
    date,
    code: n(d.daily.weather_code[i]),
    max: n(d.daily.temperature_2m_max[i]),
    min: n(d.daily.temperature_2m_min[i]),
    pop: n(d.daily.precipitation_probability_max[i]),
    sunrise: d.daily.sunrise[i] ?? "",
    sunset: d.daily.sunset[i] ?? "",
    uvMax: n(d.daily.uv_index_max[i]),
    precipSum: n(d.daily.precipitation_sum[i]),
    windMax: n(d.daily.wind_speed_10m_max[i]),
    gustMax: n(d.daily.wind_gusts_10m_max[i]),
  }));

  return {
    timezone: d.timezone,
    current: {
      time: c.time,
      temp: n(c.temperature_2m),
      feelsLike: n(c.apparent_temperature),
      code: n(c.weather_code),
      isDay: c.is_day === 1,
      humidity: n(c.relative_humidity_2m),
      precip: n(c.precipitation),
      windSpeed: n(c.wind_speed_10m),
      windGusts: n(c.wind_gusts_10m),
      windDir: n(c.wind_direction_10m),
      uv: n(c.uv_index),
    },
    hourly,
    daily,
  };
}

interface WeatherApiAlert {
  identifier?: string;
  headline?: string;
  msgtype?: string;
  severity?: string;
  areas?: string;
  event?: string;
  note?: string;
  effective?: string;
  expires?: string;
  desc?: string;
  instruction?: string;
}

/** Who issues official alerts, by country (WeatherAPI doesn't say). */
const AGENCIES: Record<string, string> = {
  Canada: "Environment and Climate Change Canada",
  "United States of America": "National Weather Service",
  USA: "National Weather Service",
  "United Kingdom": "Met Office",
};

const sentence = (s: string) => {
  const t = s.replace(/\s+in effect\.?$/i, "").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
};

/** Official alerts for a location. Cached 15 min. Throws if WeatherAPI fails (the route degrades). */
export async function getAlerts(lat: number, lon: number): Promise<WeatherAlert[]> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 1800 });
  const key = process.env.WEATHERAPI_KEY;
  if (!key) return [];
  const res = await fetch(`${ALERTS_URL}?` + new URLSearchParams({ key, q: `${lat},${lon}` }), { cache: "no-store" });
  // Status only: the request URL carries the key, so it never goes into an error or a log.
  if (!res.ok) throw new Error(`WeatherAPI alerts responded ${res.status}`);
  const d: { location?: { country?: string }; alerts?: { alert?: WeatherApiAlert[] } } = await res.json();
  const country = d.location?.country ?? "";

  const seen = new Set<string>();
  const out: WeatherAlert[] = [];
  // Canada sends each alert in English and French: English first, then one per time window (below).
  const english = (a: WeatherApiAlert) => /\b(warning|watch|advisory|statement|alert|in effect)\b/i.test(`${a.headline} ${a.event}`);
  const list = [...(d.alerts?.alert ?? [])].sort((a, b) => Number(english(b)) - Number(english(a)));
  for (const a of list) {
    if (/cancel/i.test(a.msgtype ?? "")) continue;
    // A generic event ("weather") says less than the headline ("special weather statement in effect").
    const headline = a.headline?.trim() ?? "";
    const event = a.event?.trim() ?? "";
    const named = event && !/^(weather|met|alert)$/i.test(event) ? event : "";
    const byAgency = headline.match(/\bby (.+)$/i)?.[1];
    const title = sentence(named || headline.replace(/\s+issued .*$/i, "") || "Weather alert");
    const description = (a.desc ?? "").trim();
    const dedupe = `${a.effective}|${a.expires}|${a.severity}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push({
      id: a.identifier || `${title}|${a.effective}`,
      title,
      severity: alertSeverity(`${title} ${headline}`, a.severity),
      kind: alertKind(title, description),
      effective: a.effective || undefined,
      expires: a.expires || undefined,
      description,
      instruction: a.instruction?.trim() || undefined,
      areas: a.areas?.trim() || undefined,
      agency: byAgency ?? AGENCIES[country],
    });
  }
  return out;
}
