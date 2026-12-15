"use client";

import { useEffect } from "react";
import { readStored, updateStored, useStored, useSyncState } from "./store";
import { accessToken } from "./sync";
import { placeLabel, type Place } from "./trips";

/*
 * Destination photos from Unsplash, one per city, saved in synced storage under "cityPhotos"
 * so each city is looked up once across all devices. The API key stays on the server
 * (/api/city-photo); the browser only ever sees photo URLs, which are hotlinked from Unsplash.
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

interface CityPhotoEntry {
  photo: CityPhoto;
  /** The search results, so Shuffle doesn't need another search. */
  options: CityPhoto[];
}

type CityPhotos = Record<string, CityPhotoEntry>;

const KEY = "cityPhotos";
export const cityKey = (p: Place) => placeLabel(p).toLowerCase();

/** Unsplash asks for these on links back to them. */
export const withUtm = (url: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=lifehq&utm_medium=referral`;

/** A sized image URL (Unsplash's imgix parameters on urls.raw). */
export const photoSrc = (p: CityPhoto, width: number) => `${p.imageUrl}&w=${width}&q=70&auto=format&fit=crop`;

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

function choose(key: string, entry: CityPhotoEntry) {
  updateStored<CityPhotos>(KEY, (all) => ({ ...all, [key]: entry }));
  trackDownload(entry.photo);
}

const readEntry = (key: string) => readStored<CityPhotos>(KEY)?.[key];

// Lookups in flight or failed this session (so a failing city isn't retried on every render).
const inFlight = new Set<string>();
const failed = new Set<string>();

async function lookUp(place: Place, key: string) {
  const params = new URLSearchParams({ city: place.name, country: place.country ?? "" });
  const { photos } = (await (await authed(`/api/city-photo?${params}`)).json()) as { photos: CityPhoto[] };
  if (!photos.length) throw new Error(`No photos for ${place.name}`);
  if (readEntry(key)) return; // another view or device saved one meanwhile
  choose(key, { photo: photos[0], options: photos.slice(0, 10) });
}

/**
 * The saved photo for a city, looked up the first time it's needed. null while loading, on
 * failure, without a city, or when not signed in (the card then keeps its flight-arc art).
 */
export function useCityPhoto(place: Place | null | undefined) {
  const [photos] = useStored<CityPhotos>(KEY);
  const { auth, ready } = useSyncState();
  const key = place ? cityKey(place) : null;
  const entry = key ? photos?.[key] : undefined;

  useEffect(() => {
    // Wait for the first pull so a photo another device already chose is used, not looked up again.
    if (!place || !key || entry || auth !== "signed-in" || !ready) return;
    if (inFlight.has(key) || failed.has(key) || readEntry(key)) return;
    inFlight.add(key);
    lookUp(place, key)
      .catch((e) => {
        failed.add(key);
        console.warn("City photo lookup failed:", e);
      })
      .finally(() => inFlight.delete(key));
    // place is identified by key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, entry, auth, ready]);

  const others = entry ? entry.options.filter((o) => o.id !== entry.photo.id) : [];
  return {
    photo: entry?.photo ?? null,
    /** Another of the saved search results, chosen at random and saved. */
    shuffle: others.length && key ? () => choose(key, { ...entry!, photo: others[Math.floor(Math.random() * others.length)] }) : null,
  };
}
