/*
 * News from RSS / Atom / RDF feeds: parsing, the stories shown, near-duplicates and filters. Pure (no
 * imports but types), shared by the server and client, tested in news.test.ts.
 *
 * Kept from each item: the headline (exactly as the feed has it, entities decoded), a short summary
 * (HTML removed, cut at a word), the link, the time, the source, and an image only when the feed
 * itself names one (hotlinked). Articles are never fetched.
 */

import type { TimeFix, Topic } from "./newsSources.ts";

export interface FeedItem {
  title: string;
  link: string;
  summary?: string;
  /** ms, or null when the feed has no usable time. */
  time: number | null;
  image?: string;
}

export interface ParsedFeed {
  title: string;
  items: FeedItem[];
}

export interface Story {
  id: string;
  title: string;
  link: string;
  summary?: string;
  time: number | null;
  image?: string;
  /** The outlet's name, e.g. "CBC News". */
  source: string;
  outletId: string;
  topics: Topic[];
  /** The same story from other outlets. */
  also: { source: string; link: string }[];
}

export interface NewsResponse {
  stories: Story[];
  /** Sources that couldn't be loaded this time (named, so the card can say which). */
  failed: { id: string; name: string }[];
}

export const SUMMARY_MAX = 220;

// ---------- text ----------

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“",
  hellip: "…", mdash: "—", ndash: "–", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", ecirc: "ê", ocirc: "ô",
  uuml: "ü", ouml: "ö", auml: "ä", iacute: "í", aacute: "á", oacute: "ó", uacute: "ú", ntilde: "ñ", copy: "©", reg: "®",
  trade: "™", deg: "°", middot: "·", bull: "•", euro: "€", pound: "£",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

const unwrapCdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** HTML → plain text: tags (and scripts/styles) removed, entities decoded, whitespace collapsed. */
export function stripHtml(s: string): string {
  let t = decodeEntities(unwrapCdata(s)); // summaries are often escaped HTML
  t = t.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<\/?(a|b|i|em|strong|span|u|s|small|sup|sub|abbr|cite|code|mark|q|time|font)\b[^>]*>/gi, "").replace(/<[^>]*>/g, " ");
  return squash(decodeEntities(t));
}

/** Cut at a word boundary, with "…" (unchanged when short enough). */
export function cutAtWord(s: string, max = SUMMARY_MAX): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.6 ? cut.slice(0, at) : s.slice(0, max)).replace(/[\s,;:.–—-]+$/, "")}…`;
}

// ---------- parsing ----------

function tag(block: string, names: string[]): string | null {
  for (const n of names) {
    const m = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i").exec(block);
    if (m) return m[1];
  }
  return null;
}
const attr = (el: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, "i").exec(el)?.[2] ?? null;
const httpUrl = (u: string | null | undefined) => {
  const v = u ? decodeEntities(unwrapCdata(u)).trim() : "";
  return /^https?:\/\//i.test(v) ? v : null;
};

/** A feed's time, with the outlet's correction (CTV: UTC written with a local offset). */
export function parseFeedTime(raw: string | null, fix?: TimeFix): number | null {
  if (!raw) return null;
  let s = squash(decodeEntities(unwrapCdata(raw)));
  if (fix === "utc-mislabelled") {
    s = /^\d{4}-\d{2}-\d{2}T/.test(s) ? s.replace(/(Z|[+-]\d{2}:?\d{2})$/i, "") + "Z" : s.replace(/\s*([+-]\d{4}|GMT|UTC|[A-Z]{3,4})$/i, "") + " GMT";
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

const imageUrl = httpUrl;

/** The image URL to show on a page: on https, http is upgraded (it would be blocked as mixed content). */
export const displayImage = (url: string, pageProtocol: string) => (pageProtocol === "https:" ? url.replace(/^http:/i, "https:") : url);
const isPixel = (el: string, url: string) =>
  attr(el, "width") === "1" || attr(el, "height") === "1" || /(pixel|beacon|spacer|tracking)[^/]*\.(gif|png)|\/(pixel|beacon)\b/i.test(url);

/**
 * The item's image, from the feed only (the article is never fetched): media:content (an image),
 * media:thumbnail, an image enclosure, then the first <img> in the summary HTML (CBC puts it there),
 * read before the HTML is stripped. Tracking pixels are skipped.
 */
export function itemImage(block: string, rawSummary: string | null = null): string | undefined {
  const media = [...block.matchAll(/<media:(content|thumbnail)\b[^>]*>/gi)];
  for (const kind of ["content", "thumbnail"]) {
    for (const m of media) {
      if (m[1].toLowerCase() !== kind) continue;
      const url = imageUrl(attr(m[0], "url"));
      const type = attr(m[0], "type") ?? "";
      const medium = attr(m[0], "medium") ?? "";
      const isImage = kind === "thumbnail" || medium === "image" || type.startsWith("image/") || /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(url ?? "");
      if (url && isImage && !isPixel(m[0], url)) return url;
    }
  }
  for (const m of block.matchAll(/<enclosure\b[^>]*>/gi)) {
    const url = imageUrl(attr(m[0], "url"));
    if (url && (attr(m[0], "type") ?? "").startsWith("image/") && !isPixel(m[0], url)) return url;
  }
  if (rawSummary) {
    const html = decodeEntities(unwrapCdata(rawSummary));
    for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
      const url = imageUrl(attr(m[0], "src"));
      if (url && !isPixel(m[0], url)) return url;
    }
  }
  return undefined;
}

function itemLink(block: string): string | null {
  const rss = httpUrl(tag(block, ["link"]));
  if (rss) return rss;
  // Atom: <link rel="alternate" href="…"/> (or a link without rel)
  for (const m of block.matchAll(/<link\b[^>]*>/gi)) {
    const rel = attr(m[0], "rel");
    if (!rel || rel === "alternate") {
      const href = httpUrl(attr(m[0], "href"));
      if (href) return href;
    }
  }
  const guid = /<guid\b([^>]*)>([\s\S]*?)<\/guid>/i.exec(block);
  return guid && !/isPermaLink\s*=\s*["']false/i.test(guid[1]) ? httpUrl(guid[2]) : null;
}

/** Whether the text looks like an RSS, Atom or RDF feed at all. */
export const looksLikeFeed = (xml: string) => /<(rss|feed|rdf:RDF)\b/i.test(xml.slice(0, 4000));

/** Parse an RSS 2.0, Atom or RDF feed. Items without a headline or an http(s) link are skipped. */
export function parseFeed(xml: string, fix?: TimeFix): ParsedFeed {
  const text = xml.replace(/<!--[\s\S]*?-->/g, "");
  const firstItem = text.search(/<(item|entry)\b/i);
  const head = firstItem >= 0 ? text.slice(0, firstItem) : text;
  const title = squash(stripHtml(tag(head, ["title"]) ?? ""));
  const items: FeedItem[] = [];
  for (const m of text.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const block = m[2];
    const t = tag(block, ["title"]);
    const link = itemLink(block);
    const headline = t ? squash(stripHtml(t)) : "";
    if (!headline || !link) continue;
    const rawSummary = tag(block, ["description", "summary", "content"]);
    const summary = rawSummary ? cutAtWord(stripHtml(rawSummary)) : "";
    const image = itemImage(block, rawSummary);
    items.push({
      title: headline,
      link,
      ...(summary ? { summary } : {}),
      time: parseFeedTime(tag(block, ["pubDate", "published", "updated", "dc:date"]), fix),
      ...(image ? { image } : {}),
    });
  }
  return { title, items };
}

// ---------- stories ----------

export interface SourceFeed {
  sectionId: string;
  source: string;
  outletId: string;
  topic: Topic;
  items: FeedItem[];
}

/** A time more than 10 minutes ahead is a feed's mistake: show it as now (a fallback; CTV is corrected first). */
const FUTURE_SLACK = 10 * 60_000;

/** A link without tracking bits, for matching the same story in two sections. */
export function normalLink(link: string): string {
  try {
    const u = new URL(link);
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|cmp|ref|src|at_)/i.test(k)) u.searchParams.delete(k);
    return `${u.host.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}${u.search}`.toLowerCase();
  } catch {
    return link;
  }
}

const STOP = new Set("the a an and or of to in on for at by with from as is are was were be been it its this that after over into says say said new will has have had not but than more amid about up out off".split(" "));
/** The words that make a headline: lower case, accents and punctuation dropped, small words left out. */
export function headlineWords(title: string): Set<string> {
  return new Set(
    title
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[’']s\b/g, "")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

/** Whether two headlines are the same story: most words shared, published within two days. */
export function sameStory(a: { title: string; time: number | null }, b: { title: string; time: number | null }): boolean {
  if (a.time !== null && b.time !== null && Math.abs(a.time - b.time) > 48 * 3_600_000) return false;
  const x = headlineWords(a.title);
  const y = headlineWords(b.title);
  if (x.size < 4 || y.size < 4) return a.title.trim().toLowerCase() === b.title.trim().toLowerCase();
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / Math.min(x.size, y.size) >= 0.75 && both / Math.max(x.size, y.size) >= 0.5;
}

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/**
 * All sources' items → stories, newest first: the same link in several sections once (topics
 * combined), the same story from several outlets once, with "also in" the others (the first to
 * publish leads).
 */
export function buildStories(feeds: SourceFeed[], now: number): Story[] {
  const byLink = new Map<string, Story>();
  for (const f of feeds) {
    for (const it of f.items) {
      const key = normalLink(it.link);
      const time = it.time !== null && it.time > now + FUTURE_SLACK ? now : it.time;
      const had = byLink.get(key);
      if (had) {
        if (!had.topics.includes(f.topic)) had.topics.push(f.topic);
        continue;
      }
      byLink.set(key, {
        id: hash(key),
        title: it.title,
        link: it.link,
        ...(it.summary ? { summary: it.summary } : {}),
        time,
        ...(it.image ? { image: it.image } : {}),
        source: f.source,
        outletId: f.outletId,
        topics: [f.topic],
        also: [],
      });
    }
  }
  // Oldest first, so the first to publish leads its group.
  const all = [...byLink.values()].sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
  const groups: Story[] = [];
  for (const s of all) {
    const lead = groups.find((g) => g.outletId !== s.outletId && !g.also.some((x) => x.source === s.source) && sameStory(g, s));
    if (lead) {
      lead.also.push({ source: s.source, link: s.link });
      for (const t of s.topics) if (!lead.topics.includes(t)) lead.topics.push(t);
      if (!lead.image && s.image) lead.image = s.image;
      if (s.time !== null && (lead.time === null || s.time > lead.time)) lead.time = s.time; // sorted by its latest coverage
    } else groups.push(s);
  }
  return groups.sort((a, b) => (b.time ?? -Infinity) - (a.time ?? -Infinity));
}

export interface StoryFilter {
  topic?: Topic | null;
  outletId?: string | null;
  query?: string;
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function filterStories(stories: Story[], f: StoryFilter): Story[] {
  const words = fold(f.query ?? "").split(/\s+/).filter(Boolean);
  return stories.filter((s) => {
    if (f.topic && !s.topics.includes(f.topic)) return false;
    if (f.outletId && s.outletId !== f.outletId) return false;
    if (words.length) {
      const hay = fold(`${s.title} ${s.summary ?? ""} ${s.source} ${s.also.map((a) => a.source).join(" ")}`);
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

/** "just now", "5 min ago", "2 h ago", "yesterday", "3 d ago", or a date. */
export function timeAgo(time: number | null, now: number): string {
  if (time === null) return "";
  const min = Math.max(0, Math.round((now - time) / 60_000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} d ago`;
  return new Date(time).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}
