// Weather data as LifeHQ uses it: what /api/weather returns, plus the pure logic shared by the card and
// the focus view (conditions from WMO codes, alert severity, local times). No React, no fetching.

export interface CurrentWeather {
  /** Local wall time at the place, "YYYY-MM-DDTHH:MM". */
  time: string;
  temp: number;
  feelsLike: number;
  code: number;
  isDay: boolean;
  humidity: number;
  /** mm in the last 15 minutes. */
  precip: number;
  windSpeed: number;
  windGusts: number;
  /** Degrees the wind comes from. */
  windDir: number;
  uv: number;
}

export interface HourWeather {
  time: string;
  temp: number;
  code: number;
  isDay: boolean;
  /** Precipitation probability, %. */
  pop: number;
}

export interface DayWeather {
  /** YYYY-MM-DD, local. */
  date: string;
  code: number;
  max: number;
  min: number;
  pop: number;
  sunrise: string;
  sunset: string;
  uvMax: number;
  precipSum: number;
  windMax: number;
  gustMax: number;
}

export interface Forecast {
  timezone: string;
  current: CurrentWeather;
  /** From the hour before `current.time`, ~50 hours. */
  hourly: HourWeather[];
  /** From today (local), 8 days. */
  daily: DayWeather[];
}

export type AlertSeverity = "advisory" | "watch" | "warning";
export type AlertKind = "heat" | "cold" | "wind" | "storm" | "flood" | "snow" | "fog" | "generic";

export interface WeatherAlert {
  id: string;
  title: string;
  severity: AlertSeverity;
  kind: AlertKind;
  /** ISO with offset. */
  effective?: string;
  expires?: string;
  description: string;
  instruction?: string;
  areas?: string;
  agency?: string;
}

export interface WeatherResponse extends Forecast {
  /** null = alerts unavailable (no key, or the alerts service failed). */
  alerts: WeatherAlert[] | null;
}

// ---------- conditions ----------

export type Condition =
  | "clear"
  | "mostly-clear"
  | "partly-cloudy"
  | "overcast"
  | "fog"
  | "drizzle"
  | "rain"
  | "heavy-rain"
  | "sleet"
  | "snow"
  | "thunderstorm"
  | "hail"
  | "windy";

/** Sustained wind or gusts (km/h) at which a dry sky shows as "Windy". */
export const WINDY_KMH = 40;
export const WINDY_GUST_KMH = 60;

/** WMO weather code (Open-Meteo) → condition. Dry skies become "windy" past the wind thresholds. */
export function conditionOf(code: number, wind = 0, gusts = 0): Condition {
  let c: Condition;
  if (code === 0) c = "clear";
  else if (code === 1) c = "mostly-clear";
  else if (code === 2) c = "partly-cloudy";
  else if (code === 3) c = "overcast";
  else if (code === 45 || code === 48) c = "fog";
  else if (code >= 51 && code <= 55) c = "drizzle";
  else if (code === 56 || code === 57 || code === 66 || code === 67) c = "sleet";
  else if (code === 65 || code === 82) c = "heavy-rain";
  else if ((code >= 61 && code <= 63) || code === 80 || code === 81) c = "rain";
  else if ((code >= 71 && code <= 77) || code === 85 || code === 86) c = "snow";
  else if (code === 96 || code === 99) c = "hail";
  else if (code === 95) c = "thunderstorm";
  else c = "overcast";
  const dry = c === "clear" || c === "mostly-clear" || c === "partly-cloudy" || c === "overcast";
  return dry && (wind >= WINDY_KMH || gusts >= WINDY_GUST_KMH) ? "windy" : c;
}

/** Plain-language label ("Mostly sunny" by day, "Mostly clear" at night). */
export function conditionLabel(c: Condition, isDay = true, code?: number): string {
  switch (c) {
    case "clear":
      return isDay ? "Sunny" : "Clear";
    case "mostly-clear":
      return isDay ? "Mostly sunny" : "Mostly clear";
    case "partly-cloudy":
      return "Partly cloudy";
    case "overcast":
      return "Cloudy";
    case "fog":
      return "Fog";
    case "drizzle":
      return "Drizzle";
    case "rain":
      return code === 80 || code === 81 ? "Showers" : "Rain";
    case "heavy-rain":
      return "Heavy rain";
    case "sleet":
      return code === 66 || code === 67 ? "Freezing rain" : "Freezing drizzle";
    case "snow":
      return code === 75 || code === 86 ? "Heavy snow" : code === 77 ? "Snow grains" : "Snow";
    case "thunderstorm":
      return "Thunderstorms";
    case "hail":
      return "Thunderstorms with hail";
    case "windy":
      return "Windy";
  }
}

export const currentCondition = (c: CurrentWeather) => conditionOf(c.code, c.windSpeed, c.windGusts);

// ---------- alerts ----------

const SEVERITY_RANK: Record<AlertSeverity, number> = { advisory: 0, watch: 1, warning: 2 };

/** Highest severity first, then soonest. */
export function sortAlerts(alerts: WeatherAlert[]): WeatherAlert[] {
  return [...alerts].sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || (a.effective ?? "").localeCompare(b.effective ?? ""));
}

/** Alerts that haven't expired yet (upcoming ones count). */
export const activeAlerts = (alerts: WeatherAlert[] | null | undefined, now: number) =>
  sortAlerts((alerts ?? []).filter((a) => !a.expires || Date.parse(a.expires) > now));

export const severityLabel = (s: AlertSeverity) => (s === "warning" ? "Warning" : s === "watch" ? "Watch" : "Advisory");

/** Severity from the alert's own wording ("… warning"), else from CAP severity. */
export function alertSeverity(text: string, capSeverity?: string): AlertSeverity {
  if (/warning|emergency/i.test(text)) return "warning";
  if (/watch/i.test(text)) return "watch";
  if (/advisory|statement|outlook|alert/i.test(text)) return "advisory";
  if (/extreme|severe/i.test(capSeverity ?? "")) return "warning";
  if (/moderate/i.test(capSeverity ?? "")) return "watch";
  return "advisory";
}

const KINDS: [AlertKind, RegExp][] = [
  ["heat", /heat|hot|high temperature/i],
  ["cold", /cold|chill|frost|freeze warning|low temperature/i],
  ["snow", /snow|blizzard|winter|ice|freezing|sleet|squall/i],
  ["storm", /thunder|tornado|hurricane|tropical|storm|lightning|hail/i],
  ["flood", /flood|rain|water|surge/i],
  ["wind", /wind|gale/i],
  ["fog", /fog|visibility/i],
];

/** Kind from the title, then the description's first line. */
export function alertKind(title: string, description = ""): AlertKind {
  for (const text of [title, description.split("\n").find((l) => l.trim()) ?? ""]) {
    for (const [kind, re] of KINDS) if (re.test(text)) return kind;
  }
  return "generic";
}

// ---------- time at a place ----------

const formatters = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string, opts: Intl.DateTimeFormatOptions, locale = "en-CA") {
  const k = `${locale}|${tz}|${JSON.stringify(opts)}`;
  let f = formatters.get(k);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(locale, { ...opts, timeZone: tz });
    } catch {
      f = new Intl.DateTimeFormat(locale, opts); // unknown zone: the device's
    }
    formatters.set(k, f);
  }
  return f;
}

/** The wall time at `tz` right now, "YYYY-MM-DDTHH:MM". */
export function wallTime(now: Date, tz: string): string {
  const parts = Object.fromEntries(
    fmt(tz, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** "3:42 p.m." at the place. */
export const clockAt = (now: Date, tz: string) => fmt(tz, { hour: "numeric", minute: "2-digit" }).format(now);

/** "3:42 p.m." from a local wall time ("YYYY-MM-DDTHH:MM"). */
export function wallClock(wall: string, opts: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" }) {
  const [d, t = "00:00"] = wall.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [h, min] = t.split(":").map(Number);
  return fmt("UTC", opts).format(new Date(Date.UTC(y, m - 1, day, h, min)));
}

/** "Mon" / "Today" for a local date. */
export function dayName(date: string, today: string) {
  if (date === today) return "Today";
  const [y, m, d] = date.split("-").map(Number);
  return fmt("UTC", { weekday: "short" }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** "Mon 2:28 p.m." for an instant, shown in the place's zone. */
export const instantAt = (iso: string, tz: string) =>
  fmt(tz, { weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/** The next 24 hours from the current hour (local to the place). */
export function nextHours(hourly: HourWeather[], wallNow: string, count = 24): HourWeather[] {
  const hour = wallNow.slice(0, 13); // "YYYY-MM-DDTHH"
  const start = hourly.findIndex((h) => h.time.slice(0, 13) >= hour);
  return start < 0 ? [] : hourly.slice(start, start + count);
}

/** The daily forecast from today (local), 7 days. */
export function nextDays(daily: DayWeather[], today: string, count = 7): DayWeather[] {
  const start = daily.findIndex((d) => d.date >= today);
  return start < 0 ? [] : daily.slice(start, start + count);
}

const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

export function uvLabel(uv: number) {
  if (uv < 3) return "Low";
  if (uv < 6) return "Moderate";
  if (uv < 8) return "High";
  if (uv < 11) return "Very high";
  return "Extreme";
}

/** Rounded temperature with the degree sign; −0 shows as 0. */
export const deg = (t: number) => `${Math.round(t) || 0}°`;
