import "server-only";
import type { CityPhoto } from "@/lib/cityPhoto";

/*
 * Unsplash API, server side only: UNSPLASH_ACCESS_KEY never reaches the browser.
 * Photos are hotlinked from Unsplash's own URLs (never downloaded or re-hosted).
 */

const API = "https://api.unsplash.com";
const key = () => process.env.UNSPLASH_ACCESS_KEY;

export const unsplashConfigured = () => Boolean(key());

async function api(path: string) {
  return fetch(path.startsWith("https://") ? path : `${API}${path}`, {
    headers: { Authorization: `Client-ID ${key()}`, "Accept-Version": "v1" },
    cache: "no-store",
  });
}

interface UnsplashPhoto {
  id: string;
  color?: string;
  alt_description?: string | null;
  urls: { raw: string };
  links: { html: string; download_location: string };
  user: { name: string; links: { html: string } };
}

const toCityPhoto = (p: UnsplashPhoto): CityPhoto => ({
  id: p.id,
  imageUrl: p.urls.raw,
  ...(p.color && { color: p.color }),
  ...(p.alt_description && { alt: p.alt_description }),
  photographer: p.user.name,
  photographerUrl: p.user.links.html,
  photoUrl: p.links.html,
  downloadLocation: p.links.download_location,
});

/** Landscape photos for a city: "<city> <country> skyline" first, then without "skyline". */
export async function searchCity(city: string, country: string): Promise<CityPhoto[]> {
  const place = `${city} ${country}`.trim();
  for (const query of [`${place} skyline`, place]) {
    const params = new URLSearchParams({ query, orientation: "landscape", per_page: "10", content_filter: "high" });
    const res = await api(`/search/photos?${params}`);
    if (!res.ok) throw new Error(`Unsplash search failed (${res.status})`);
    const { results } = (await res.json()) as { results: UnsplashPhoto[] };
    if (results.length) return results.map(toCityPhoto);
  }
  return [];
}

/** Only Unsplash's own download endpoints, so the key is never sent anywhere else. */
export function isDownloadLocation(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && u.hostname === "api.unsplash.com" && /^\/photos\/[\w-]+\/download$/.test(u.pathname);
  } catch {
    return false;
  }
}

/** Tell Unsplash a photo was chosen (their guidelines require this when a photo is used). */
export async function trackDownload(downloadLocation: string) {
  const res = await api(downloadLocation);
  if (!res.ok) throw new Error(`Unsplash download tracking failed (${res.status})`);
}
