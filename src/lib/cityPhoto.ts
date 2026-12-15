"use client";

import { useEffect } from "react";
import { readStored, updateStored, useStored, useSyncState } from "./store";
import { accessToken } from "./sync";
import { placeLabel, type Place } from "./trips";

/*
 * Destination photos from Unsplash, one per city, saved in synced storage under "cityPhotos" so each
 * city is looked up once across all devices. The server picks the photo (/api/city-photo); the API
 * key never reaches the browser and images are hotlinked from Unsplash. Photos can't be changed.
 */

export interface CityPhoto {
  id: string;
  /** Unsplash urls.raw: sized with imgix params (see photoSrc), never re-hosted. */
  imageUrl: string;
  /** Average colour, shown while the image loads. */
  color?: string;
  alt?: string;
  photographer: string;
  photographerUrl: string;
  photoUrl: string;
  downloadLocation: string;
}

/** Bump VERSION to clear every saved photo once (e.g. after changing how photos are chosen). */
const VERSION = 3;
interface CityPhotoStore {
  version: number;
  cities: Record<string, CityPhoto>;
}

const KEY = "cityPhotos";
export const cityKey = (p: Place) => placeLabel(p).toLowerCase();

/** Unsplash asks for these on links back to them. */
export const withUtm = (url: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=lifehq&utm_medium=referral`;

/** A sized image URL (Unsplash's imgix parameters on urls.raw). */
export const photoSrc = (p: CityPhoto, width: number) => `${p.imageUrl}&w=${width}&q=70&auto=format&fit=crop`;

const current = (v: unknown): CityPhotoStore | null =>
  v && typeof v === "object" && (v as CityPhotoStore).version === VERSION ? (v as CityPhotoStore) : null;

async function authed(path: string, init?: RequestInit) {
  const token = await accessToken();
  if (!token) throw new Error("Not signed in");
  const res = await fetch(path, { ...init, headers: { ...init?.headers, Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${path} failed (${res.status})`);
  return res;
}

/** Unsplash requires its download endpoint to be hit when a photo is chosen. Best effort. */
function trackDownload(photo: CityPhoto) {
  authed("/api/city-photo/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ downloadLocation: photo.downloadLocation }),
  }).catch((e) => console.warn("Unsplash download tracking failed:", e));
}

const savedPhoto = (key: string) => current(readStored(KEY))?.cities[key];

// Lookups in flight or failed this session (so a failing city isn't retried on every render).
const inFlight = new Set<string>();
const failed = new Set<string>();

/** What to look up: a city (+ country), or a venue in a city. */
interface Lookup {
  city: string;
  country: string;
  venue?: string;
}

async function lookUp(what: Lookup, key: string) {
  // City + country (from the airport or geocoding data), never the bare city name ("San José" is in several countries).
  const params = new URLSearchParams({ city: what.city, country: what.country, ...(what.venue && { venue: what.venue }) });
  const { photo } = (await (await authed(`/api/city-photo?${params}`)).json()) as { photo: CityPhoto | null };
  if (!photo) throw new Error(`No photo for ${what.venue ?? what.city}`);
  if (savedPhoto(key)) return; // another view or device saved one meanwhile
  updateStored<CityPhotoStore>(KEY, (v) => {
    const store = current(v) ?? { version: VERSION, cities: {} };
    return { ...store, cities: { ...store.cities, [key]: photo } };
  });
  trackDownload(photo);
}

/**
 * The saved photo for each city (same order), looked up the first time it's needed, one city at a
 * time. null while loading, on failure, without a city, or when not signed in.
 */
export function useCityPhotos(places: (Place | null | undefined)[]): (CityPhoto | null)[] {
  return usePhotos(places.map((p) => (p ? { key: cityKey(p), lookup: { city: p.name, country: p.country ?? p.region ?? "" } } : null)));
}

/** Saved photos for lookups (same order), each looked up once and saved under its key. */
function usePhotos(items: ({ key: string; lookup: Lookup } | null)[]): (CityPhoto | null)[] {
  const [stored] = useStored<CityPhotoStore>(KEY);
  const { auth, ready } = useSyncState();
  const store = current(stored);
  const keys = items.map((p) => p?.key ?? null);
  const missing = items.filter((p): p is { key: string; lookup: Lookup } => !!p && !store?.cities[p.key]);
  const missingKey = missing.map((m) => m.key).join("|");

  useEffect(() => {
    // Wait for the first pull: the cloud's copy decides what's saved (and a photo another device
    // saved is used, not looked up again).
    if (!ready) return;
    // One-time reset: photos saved under an older version are cleared, then looked up again.
    const latest = readStored<CityPhotoStore>(KEY);
    if (latest && !current(latest)) updateStored<CityPhotoStore>(KEY, () => ({ version: VERSION, cities: {} }));
    if (auth !== "signed-in") return; // lookups need the signed-in API
    let cancelled = false;
    (async () => {
      for (const { key, lookup } of missing) {
        if (cancelled) return;
        if (inFlight.has(key) || failed.has(key) || savedPhoto(key)) continue;
        inFlight.add(key);
        await lookUp(lookup, key)
          .catch((e) => {
            failed.add(key);
            console.warn("City photo lookup failed:", e);
          })
          .finally(() => inFlight.delete(key));
      }
    })();
    return () => {
      cancelled = true;
    };
    // `missing` is identified by missingKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey, auth, ready]);

  return keys.map((k) => (k && store?.cities[k]) || null);
}

export const useCityPhoto = (place: Place | null | undefined) => useCityPhotos([place])[0];

/**
 * A photo of a venue (a team's arena or stadium), saved with the city photos under "venue:…".
 * The server tries "<venue> <city>" and falls back to the city's skyline.
 */
export function useVenuePhoto(venue: { name: string; city?: string; country?: string } | null | undefined): CityPhoto | null {
  const item =
    venue?.name && venue.city
      ? { key: `venue:${venue.name}|${venue.city}`.toLowerCase(), lookup: { city: venue.city, country: venue.country ?? "", venue: venue.name } }
      : null;
  return usePhotos([item])[0];
}
