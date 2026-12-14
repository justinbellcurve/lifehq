"use client";

import { useEffect, useState } from "react";

// Open-Meteo forecast: free, no API key. https://open-meteo.com
export interface Forecast {
  current: { temperature_2m: number; apparent_temperature: number; weather_code: number; wind_speed_10m: number };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
  };
}

export interface Coords {
  latitude: number;
  longitude: number;
  timezone?: string;
}

export function describe(code: number) {
  if (code === 0) return "Clear";
  if (code <= 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code <= 48) return "Fog";
  if (code <= 57) return "Drizzle";
  if (code <= 67) return "Rain";
  if (code <= 77) return "Snow";
  if (code <= 82) return "Showers";
  if (code <= 86) return "Snow showers";
  return "Thunderstorms";
}

const forecastUrl = ({ latitude, longitude, timezone }: Coords) =>
  "https://api.open-meteo.com/v1/forecast?" +
  new URLSearchParams({
    latitude: latitude.toFixed(4),
    longitude: longitude.toFixed(4),
    current: "temperature_2m,apparent_temperature,weather_code,wind_speed_10m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: timezone || "auto",
    forecast_days: "16",
  });

/** Forecast for a place, refreshed every 15 minutes. `data` is null while loading a new place. */
export function useForecast(coords: Coords | null) {
  const url = coords ? forecastUrl(coords) : null;
  const [state, setState] = useState<{ url: string; data: Forecast | null; error: boolean } | null>(null);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    const load = () =>
      fetch(url)
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((data: Forecast) => alive && setState({ url, data, error: false }))
        .catch(() => alive && setState((s) => ({ url, data: s?.url === url ? s.data : null, error: true })));
    load();
    const id = setInterval(load, 15 * 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [url]);

  const current = state?.url === url ? state : null;
  return { data: current?.data ?? null, error: current?.error ?? false };
}
