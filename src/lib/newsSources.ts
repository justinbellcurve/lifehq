/*
 * The built-in news outlets and their RSS feeds, by section. One outlet = one entry below. Pure (no
 * imports), shared by the server and the client.
 *
 * Checked Dec 2026: every feed here loaded and had items from the last few hours. Feeds are only
 * fetched once someone ticks them. LifeHQ is personal and non-commercial; each outlet's terms need a
 * review before it's shared with anyone else (see CLAUDE.md). Headlines are shown exactly as the
 * feed has them, credited and linked; articles are never fetched.
 */

export const TOPICS = ["top", "canada", "toronto", "world", "business", "tech", "sports", "entertainment", "custom"] as const;
export type Topic = (typeof TOPICS)[number];
export const TOPIC_LABELS: Record<Topic, string> = {
  top: "Top stories",
  canada: "Canada",
  toronto: "Toronto",
  world: "World",
  business: "Business",
  tech: "Tech",
  sports: "Sports",
  entertainment: "Entertainment",
  custom: "Your feeds",
};

export interface NewsSection {
  /** "<outlet>:<section>", stable: saved in settings. */
  id: string;
  label: string;
  topic: Topic;
  url: string;
}

/**
 * How to read an outlet's times. "utc-mislabelled": the feed writes UTC times with a local offset
 * (CTV, Dec 2026: "23:03:11 -0400" meaning 23:03 UTC), so the offset is ignored.
 */
export type TimeFix = "utc-mislabelled";

export interface NewsOutlet {
  id: string;
  name: string;
  region: "Canada" | "International";
  sections: NewsSection[];
  timeFix?: TimeFix;
}

const s = (outlet: string, id: string, label: string, topic: Topic, url: string): NewsSection => ({ id: `${outlet}:${id}`, label, topic, url });
const cbc = (id: string, label: string, topic: Topic, feed: string) => s("cbc", id, label, topic, `https://www.cbc.ca/webfeed/rss/rss-${feed}`);
const global = (id: string, label: string, topic: Topic, path: string) => s("global", id, label, topic, `https://globalnews.ca/${path}feed/`);
const globe = (id: string, label: string, topic: Topic, path: string) =>
  s("globe", id, label, topic, `https://www.theglobeandmail.com/arc/outboundfeeds/rss/category/${path}/`);
const star = (id: string, label: string, topic: Topic, c: string) =>
  s("star", id, label, topic, `https://www.thestar.com/search/?f=rss&t=article&c=${c}*&l=50&s=start_time&sd=desc`);
const bbc = (id: string, label: string, topic: Topic, path: string) => s("bbc", id, label, topic, `https://feeds.bbci.co.uk/${path}/rss.xml`);
const guardian = (id: string, label: string, topic: Topic, path: string) => s("guardian", id, label, topic, `https://www.theguardian.com/${path}/rss`);
const nyt = (id: string, label: string, topic: Topic, name: string) => s("nyt", id, label, topic, `https://rss.nytimes.com/services/xml/rss/nyt/${name}.xml`);
const npr = (id: string, label: string, topic: Topic, n: number) => s("npr", id, label, topic, `https://feeds.npr.org/${n}/rss.xml`);

export const NEWS_OUTLETS: NewsOutlet[] = [
  {
    id: "cbc",
    name: "CBC News",
    region: "Canada",
    sections: [
      cbc("top", "Top stories", "top", "topstories"),
      cbc("canada", "Canada", "canada", "canada"),
      cbc("toronto", "Toronto", "toronto", "canada-toronto"),
      cbc("world", "World", "world", "world"),
      cbc("business", "Business", "business", "business"),
      cbc("tech", "Technology", "tech", "technology"),
      cbc("sports", "Sports", "sports", "sports"),
      cbc("arts", "Arts", "entertainment", "arts"),
    ],
  },
  {
    id: "global",
    name: "Global News",
    region: "Canada",
    sections: [
      global("top", "Top stories", "top", ""),
      global("canada", "Canada", "canada", "canada/"),
      global("toronto", "Toronto", "toronto", "toronto/"),
      global("world", "World", "world", "world/"),
      global("money", "Money", "business", "money/"),
      global("tech", "Tech", "tech", "tech/"),
      global("sports", "Sports", "sports", "sports/"),
      global("entertainment", "Entertainment", "entertainment", "entertainment/"),
    ],
  },
  {
    id: "globe",
    name: "The Globe and Mail",
    region: "Canada",
    sections: [
      globe("canada", "Canada", "canada", "canada"),
      globe("politics", "Politics", "canada", "politics"),
      globe("world", "World", "world", "world"),
      globe("business", "Business", "business", "business"),
      globe("tech", "Technology", "tech", "business/technology"),
      globe("sports", "Sports", "sports", "sports"),
    ],
  },
  {
    id: "star",
    name: "Toronto Star",
    region: "Canada",
    sections: [
      star("news", "News", "top", "news"),
      star("canada", "Canada", "canada", "news/canada"),
      star("gta", "GTA", "toronto", "news/gta"),
      star("world", "World", "world", "news/world"),
      star("business", "Business", "business", "business"),
      star("sports", "Sports", "sports", "sports"),
      star("entertainment", "Entertainment", "entertainment", "entertainment"),
    ],
  },
  {
    id: "ctv",
    name: "CTV News",
    region: "Canada",
    timeFix: "utc-mislabelled",
    sections: [s("ctv", "top", "Top stories", "top", "https://www.ctvnews.ca/arc/outboundfeeds/rss/?outputType=xml")],
  },
  { id: "sportsnet", name: "Sportsnet", region: "Canada", sections: [s("sportsnet", "top", "Sports", "sports", "https://www.sportsnet.ca/feed/")] },
  {
    id: "bbc",
    name: "BBC News",
    region: "International",
    sections: [
      bbc("top", "Top stories", "top", "news"),
      bbc("world", "World", "world", "news/world"),
      bbc("uscanada", "US & Canada", "canada", "news/world/us_and_canada"),
      bbc("business", "Business", "business", "news/business"),
      bbc("tech", "Technology", "tech", "news/technology"),
      bbc("entertainment", "Entertainment & Arts", "entertainment", "news/entertainment_and_arts"),
      bbc("sport", "Sport", "sports", "sport"),
    ],
  },
  {
    id: "guardian",
    name: "The Guardian",
    region: "International",
    sections: [
      guardian("international", "International", "top", "international"),
      guardian("world", "World", "world", "world"),
      guardian("canada", "Canada", "canada", "world/canada"),
      guardian("business", "Business", "business", "business"),
      guardian("tech", "Technology", "tech", "technology"),
      guardian("sport", "Sport", "sports", "sport"),
      guardian("culture", "Culture", "entertainment", "culture"),
    ],
  },
  {
    id: "nyt",
    name: "The New York Times",
    region: "International",
    sections: [
      nyt("home", "Home page", "top", "HomePage"),
      nyt("world", "World", "world", "World"),
      nyt("business", "Business", "business", "Business"),
      nyt("tech", "Technology", "tech", "Technology"),
      nyt("arts", "Arts", "entertainment", "Arts"),
    ],
  },
  {
    id: "npr",
    name: "NPR",
    region: "International",
    sections: [
      npr("top", "News", "top", 1001),
      npr("world", "World", "world", 1004),
      npr("business", "Business", "business", 1006),
      npr("tech", "Technology", "tech", 1019),
      npr("arts", "Arts & Life", "entertainment", 1008),
    ],
  },
  { id: "aljazeera", name: "Al Jazeera English", region: "International", sections: [s("aljazeera", "top", "All news", "world", "https://www.aljazeera.com/xml/rss/all.xml")] },
  {
    id: "dw",
    name: "DW",
    region: "International",
    sections: [s("dw", "world", "World", "world", "https://rss.dw.com/rdf/rss-en-world"), s("dw", "business", "Business", "business", "https://rss.dw.com/rdf/rss-en-bus")],
  },
  { id: "france24", name: "France 24", region: "International", sections: [s("france24", "top", "Top stories", "world", "https://www.france24.com/en/rss")] },
  { id: "verge", name: "The Verge", region: "International", sections: [s("verge", "top", "All stories", "tech", "https://www.theverge.com/rss/index.xml")] },
  { id: "ars", name: "Ars Technica", region: "International", sections: [s("ars", "top", "All stories", "tech", "https://feeds.arstechnica.com/arstechnica/index")] },
];

export const SECTION_BY_ID = new Map(NEWS_OUTLETS.flatMap((o) => o.sections.map((sec) => [sec.id, { outlet: o, section: sec }] as const)));

// ---------- settings (synced key `news`) ----------

export interface CustomFeed {
  /** "custom:<short hash of the URL>". */
  id: string;
  url: string;
  name: string;
}

export interface NewsSettings {
  v: 1;
  /** Ticked built-in sections, in the order ticked. */
  sections: string[];
  custom: CustomFeed[];
}

export const NEWS_KEY = "news";

export function readNewsSettings(raw: unknown): NewsSettings {
  const o = (raw ?? {}) as Partial<NewsSettings>;
  const sections = Array.isArray(o.sections) ? [...new Set(o.sections.filter((id) => typeof id === "string" && SECTION_BY_ID.has(id)))] : [];
  const custom = Array.isArray(o.custom)
    ? o.custom.filter((c): c is CustomFeed => !!c && typeof c.url === "string" && typeof c.id === "string" && typeof c.name === "string")
    : [];
  return { v: 1, sections, custom };
}

export const toggleSection = (s: NewsSettings, id: string, on: boolean): NewsSettings => ({
  ...s,
  sections: on ? (s.sections.includes(id) ? s.sections : [...s.sections, id]) : s.sections.filter((x) => x !== id),
});

/** A short, stable id for a custom feed URL. */
export function customId(url: string): string {
  let h = 5381;
  for (let i = 0; i < url.length; i++) h = ((h * 33) ^ url.charCodeAt(i)) >>> 0;
  return `custom:${h.toString(36)}`;
}

export const addCustom = (s: NewsSettings, url: string, name: string): NewsSettings =>
  s.custom.some((c) => c.url === url) ? s : { ...s, custom: [...s.custom, { id: customId(url), url, name }] };
export const removeCustom = (s: NewsSettings, id: string): NewsSettings => ({ ...s, custom: s.custom.filter((c) => c.id !== id) });

/** The topics chosen (for the chips), in TOPICS order. */
export function chosenTopics(s: NewsSettings): Topic[] {
  const set = new Set<Topic>(s.sections.map((id) => SECTION_BY_ID.get(id)!.section.topic));
  if (s.custom.length) set.add("custom");
  return TOPICS.filter((t) => set.has(t));
}
