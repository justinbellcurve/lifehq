import type { Place } from "./trips";

// Open-Meteo geocoding: free, no key. https://open-meteo.com/en/docs/geocoding-api
interface Result {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

/** City search by name (at least 2 characters). */
export async function searchCities(query: string, signal?: AbortSignal): Promise<Place[]> {
  const url =
    "https://geocoding-api.open-meteo.com/v1/search?" +
    new URLSearchParams({ name: query.trim(), count: "6", language: "en", format: "json" });
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Geocoding failed: ${res.status}`);
  const data: { results?: Result[] } = await res.json();
  return (data.results ?? []).map((r) => ({
    name: r.name,
    region: r.admin1,
    country: r.country,
    latitude: r.latitude,
    longitude: r.longitude,
    timezone: r.timezone,
  }));
}
