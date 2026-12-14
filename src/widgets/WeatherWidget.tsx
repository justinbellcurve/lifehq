"use client";

import { config } from "@/config";
import { describe, useForecast, type Forecast } from "@/lib/weather";
import { dayKey, useNow } from "@/lib/useNow";
import {
  datePart,
  formatDay,
  nextCityStop,
  pickTrip,
  placeLabel,
  stopToday,
  tripPhase,
  useTrips,
  type Place,
} from "@/lib/trips";

const HOME: Place = {
  name: config.home.city,
  latitude: config.home.latitude,
  longitude: config.home.longitude,
  timezone: config.home.timezone,
};

/** Home weather, or during a trip: today's stop's city, plus the next city's forecast if different. */
export function WeatherWidget() {
  const now = useNow();
  const { trips } = useTrips();
  const today = now ? dayKey(now) : null;

  const trip = today ? pickTrip(trips, today) : null;
  const onTrip = !!(trip && today && tripPhase(trip, today) === "current");
  const here = (onTrip && stopToday(trip!, today!)?.place) || null;
  const next = here ? nextCityStop(trip!, today!, here) : undefined;

  const place = here ?? HOME;
  return (
    <div className="grid gap-5">
      <CurrentWeather place={place} label={here ? placeLabel(here) : HOME.name} today={today} />
      {next?.place && <NextCity place={next.place} from={datePart(next.start)} today={today!} />}
    </div>
  );
}

function CurrentWeather({ place, label, today }: { place: Place; label: string; today: string | null }) {
  const { data, error } = useForecast(place);
  return (
    <section aria-label={`Weather in ${label}`} className="grid gap-4">
      <div>
        <span className="label">{label}</span>
        {data ? (
          <>
            <p className="font-display text-5xl font-bold tabular-nums">{Math.round(data.current.temperature_2m)}°</p>
            <p className="text-sm text-muted">
              {describe(data.current.weather_code)} · feels like {Math.round(data.current.apparent_temperature)}° · wind{" "}
              {Math.round(data.current.wind_speed_10m)} km/h
            </p>
          </>
        ) : (
          <Status error={error} />
        )}
      </div>
      {data && today && <Days data={data} from={nextDay(data, today)} />}
    </section>
  );
}

function NextCity({ place, from, today }: { place: Place; from: string; today: string }) {
  const { data, error } = useForecast(place);
  const start = from > today ? from : nextDay(data, today);
  const inRange = data?.daily.time.includes(start);
  return (
    <section aria-label={`Forecast for ${place.name}`} className="grid gap-2 border-t border-line pt-4">
      <p className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="label">Next · {place.name}</span>
        <span className="text-sm text-muted">from {formatDay(from)}</span>
      </p>
      {!data ? (
        <Status error={error} />
      ) : inRange ? (
        <Days data={data} from={start} />
      ) : (
        <p className="text-sm text-muted">The forecast covers 16 days; it&apos;ll show up closer to the date.</p>
      )}
    </section>
  );
}

/** The first forecast day after `today` (forecast days are in the place's own time zone). */
const nextDay = (data: Forecast | null, today: string) => data?.daily.time.find((t) => t > today) ?? today;

function Days({ data, from }: { data: Forecast; from: string }) {
  const start = data.daily.time.indexOf(from);
  if (start < 0) return null;
  const d = data.daily;
  return (
    <ul className="grid grid-cols-3 gap-2">
      {d.time.slice(start, start + 3).map((t, j) => {
        const i = start + j;
        return (
          <li key={t} className="grid gap-0.5 rounded-lg bg-sunk p-2 text-center">
            <span className="label">{formatDay(t, { month: undefined, day: undefined })}</span>
            <span className="text-sm">{describe(d.weather_code[i])}</span>
            <span className="font-mono text-sm tabular-nums">
              {Math.round(d.temperature_2m_max[i])}° / {Math.round(d.temperature_2m_min[i])}°
            </span>
            <span className="font-mono text-xs text-muted">{d.precipitation_probability_max[i]}% precip</span>
          </li>
        );
      })}
    </ul>
  );
}

function Status({ error }: { error: boolean }) {
  return <p className="text-sm text-muted">{error ? "Couldn't load the weather. It retries every 15 minutes." : "Loading…"}</p>;
}
