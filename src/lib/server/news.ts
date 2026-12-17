import "server-only";
import { cacheLife } from "next/cache";
import { buildStories, looksLikeFeed, parseFeed, type NewsResponse, type ParsedFeed, type SourceFeed } from "@/lib/newsModel";
import { SECTION_BY_ID, type TimeFix } from "@/lib/newsSources";
import { FeedError, safeFetch } from "./safeFetch";

/*
 * Feeds are fetched here only (never from the browser), through safeFetch (public addresses only,
 * pinned), each cached ~15 minutes on its own; a failure is cached a minute, so one broken feed is
 * neither hammered nor able to hold up the rest.
 */

type FeedResult = { ok: true; feed: ParsedFeed } | { ok: false; error: string };

/** One feed, parsed (cached per URL). Built-in feeds go to NEWS_TEST_ORIGIN in tests. */
export async function loadFeed(url: string, fix?: TimeFix): Promise<FeedResult> {
  "use cache";
  try {
    const { text } = await safeFetch(url);
    if (!looksLikeFeed(text)) throw new FeedError("That page isn't a news feed (RSS or Atom).");
    const feed = parseFeed(text, fix);
    cacheLife({ stale: 300, revalidate: 900, expire: 1800 });
    return { ok: true, feed };
  } catch (e) {
    cacheLife({ stale: 30, revalidate: 60, expire: 120 });
    return { ok: false, error: e instanceof FeedError ? e.message : "Couldn't load that feed." };
  }
}

const builtInUrl = (id: string, url: string) => {
  const t = process.env.NEWS_TEST_ORIGIN?.replace(/\/$/, "");
  return t ? `${t}/feed/${id}` : url;
};

export const MAX_SECTIONS = 60;
export const MAX_CUSTOM = 12;

/** Every chosen source at once; one slow or broken feed never blocks the others. */
export async function getNews(sectionIds: string[], custom: { id: string; url: string; name: string }[], now: number): Promise<NewsResponse> {
  const jobs = [
    ...sectionIds.slice(0, MAX_SECTIONS).flatMap((id) => {
      const hit = SECTION_BY_ID.get(id);
      if (!hit) return [];
      const { outlet, section } = hit;
      return [{ id, name: `${outlet.name} ${section.label}`, source: outlet.name, outletId: outlet.id, topic: section.topic, url: builtInUrl(id, section.url), fix: outlet.timeFix }];
    }),
    ...custom.slice(0, MAX_CUSTOM).map((c) => ({ id: c.id, name: c.name, source: c.name, outletId: c.id, topic: "custom" as const, url: c.url, fix: undefined })),
  ];
  const results = await Promise.all(jobs.map((j) => loadFeed(j.url, j.fix)));
  const feeds: SourceFeed[] = [];
  const failed: NewsResponse["failed"] = [];
  results.forEach((r, i) => {
    const j = jobs[i];
    if (r.ok) feeds.push({ sectionId: j.id, source: j.source, outletId: j.outletId, topic: j.topic, items: r.feed.items });
    else failed.push({ id: j.id, name: j.name });
  });
  return { stories: buildStories(feeds, now).slice(0, 400), failed };
}
