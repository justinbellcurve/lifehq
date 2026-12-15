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

const fold = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

type Detailed = UnsplashPhoto & {
  description?: string | null;
  location?: { name?: string | null; city?: string | null; country?: string | null };
  tags?: { title?: string | null }[];
};

/** Words that mark a city scene rather than a beach, field or close-up. */
const URBAN = /\b(city|cities|cityscape|skyline|skyscrapers?|architecture|buildings?|downtown|urban|old town)\b/i;

/**
 * The photo for a city, preferring cityscapes. Searches "<city> <country> skyline", then "… cityscape",
 * then the bare place (landscape, by relevance) and considers only the top 3. Search results carry no
 * location or tags, so those 3 are fetched in full. Scoring: described or tagged as a city scene
 * (city, skyline, architecture, buildings…) counts most, then tagged with the same country, then the
 * same city; a photo tagged in another country is skipped. Ties go to the more relevant result.
 */
export async function findCityPhoto(city: string, country: string): Promise<CityPhoto | null> {
  const place = `${city} ${country}`.trim();
  const results: UnsplashPhoto[] = [];
  for (const query of [`${place} skyline`, `${place} cityscape`, place]) {
    const params = new URLSearchParams({ query, orientation: "landscape", order_by: "relevant", per_page: "3", content_filter: "high" });
    const res = await api(`/search/photos?${params}`);
    if (!res.ok) throw new Error(`Unsplash search failed (${res.status})`);
    for (const r of ((await res.json()) as { results: UnsplashPhoto[] }).results) {
      if (results.length < 3 && !results.some((x) => x.id === r.id)) results.push(r);
    }
    if (results.length >= 3) break;
  }
  if (!results.length) return null;

  const details = await Promise.all(
    results.map(async (r) => {
      const res = await api(`/photos/${encodeURIComponent(r.id)}`).catch(() => null);
      return res?.ok ? ((await res.json()) as Detailed) : null;
    }),
  );
  const score = (d: Detailed | null, rank: number) => {
    if (!d) return -Infinity;
    const loc = d.location;
    const tagged = !!(loc?.country || loc?.name);
    const sameCountry = !!country && (fold(loc?.country ?? "") === fold(country) || fold(loc?.name ?? "").includes(fold(country)));
    if (country && tagged && loc?.country && !sameCountry) return -Infinity; // somewhere else with the same name
    const sameCity = fold(loc?.city ?? "") === fold(city) || fold(loc?.name ?? "").includes(fold(city));
    const text = [d.alt_description, d.description, ...(d.tags ?? []).map((t) => t.title)].join(" ");
    return (URBAN.test(text) ? 4 : 0) + (sameCountry ? 3 : 0) + (sameCity ? 2 : 0) - rank * 0.1;
  };
  let best: Detailed | null = null;
  let bestScore = -Infinity;
  details.forEach((d, i) => {
    const s = score(d, i);
    if (s > bestScore) [best, bestScore] = [d, s];
  });
  return toCityPhoto(best ?? results[0]);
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
