// News: parsing, times, duplicates, filters and which addresses feeds may use. Made-up feeds. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkFeedUrl, isPublicAddress } from "./netAddress.ts";
import { buildStories, cutAtWord, displayImage, filterStories, parseFeed, parseFeedTime, sameStory, stripHtml, timeAgo, type SourceFeed } from "./newsModel.ts";
import { addCustom, chosenTopics, customId, NEWS_OUTLETS, readNewsSettings, SECTION_BY_ID, toggleSection } from "./newsSources.ts";

const RSS = `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Example Daily &amp; Co</title>
<item><title><![CDATA[Council approves new bike lanes on Example Street]]></title><link>https://news.example.com/a?utm_source=rss</link>
<description><![CDATA[<p>The vote was <b>7&ndash;2</b>.</p><img src="https://img.example.com/x.jpg"><script>alert(1)</script>]]></description>
<pubDate>Thu, 17 Dec 2026 14:00:00 -0500</pubDate><media:content url="https://img.example.com/a.jpg" medium="image"/></item>
<item><title>Rock &amp; roll &#8220;quotes&#8221; stay   as they are</title><link>javascript:alert(1)</link></item>
<item><title>No link here</title></item>
</channel></rss>`;
const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Example Atom</title>
<entry><title type="html">Storm closes schools &lt;em&gt;across&lt;/em&gt; the region</title><link rel="alternate" href="https://atom.example.org/storm"/>
<summary>Short summary.</summary><updated>2026-12-17T18:30:00Z</updated></entry></feed>`;
const RDF = `<rdf:RDF><channel><title>Example RDF</title></channel><item><title>RDF headline</title><link>https://rdf.example.net/1</link><dc:date>2026-12-17T10:00:00Z</dc:date></item></rdf:RDF>`;

describe("parsing", () => {
  it("RSS: headline exactly as the feed has it, link, summary without HTML, time, the feed's own image", () => {
    const f = parseFeed(RSS);
    assert.equal(f.title, "Example Daily & Co");
    assert.equal(f.items.length, 1, "items without an http(s) link are skipped");
    const it0 = f.items[0];
    assert.equal(it0.title, "Council approves new bike lanes on Example Street");
    assert.equal(it0.summary, "The vote was 7–2.");
    assert.equal(it0.time, Date.parse("2026-12-17T19:00:00Z"));
    assert.equal(it0.image, "https://img.example.com/a.jpg", "media:content comes before an <img> in the summary");
  });
  it("Atom and RDF", () => {
    const a = parseFeed(ATOM).items[0];
    assert.equal(a.title, "Storm closes schools across the region");
    assert.equal(a.link, "https://atom.example.org/storm");
    assert.equal(parseFeed(RDF).items[0].time, Date.parse("2026-12-17T10:00:00Z"));
  });
  it("an empty feed has no items", () => {
    assert.deepEqual(parseFeed(`<rss><channel><title>Quiet</title></channel></rss>`), { title: "Quiet", items: [] });
  });
  it("summaries: HTML removed, cut at a word with …", () => {
    assert.equal(stripHtml("&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;"), "Hi & bye");
    const long = "word ".repeat(80).trim();
    const cut = cutAtWord(long, 50);
    assert.ok(cut.endsWith("word…") && cut.length <= 51, cut);
    assert.equal(cutAtWord("short", 50), "short");
  });
});

describe("images (from the feed only)", () => {
  const img = (inner: string) => parseFeed(`<rss><channel><item><title>T</title><link>https://x.example/1</link>${inner}</item></channel></rss>`).items[0].image;
  it("each source, in order", () => {
    assert.equal(img(`<media:thumbnail url="https://i.example/t.jpg"/>`), "https://i.example/t.jpg");
    assert.equal(img(`<media:thumbnail url="https://i.example/t.jpg"/><media:content url="https://i.example/c.jpg" medium="image"/>`), "https://i.example/c.jpg");
    assert.equal(img(`<enclosure url="https://i.example/e.png" type="image/png" length="1"/>`), "https://i.example/e.png");
    assert.equal(img(`<enclosure url="https://i.example/a.mp3" type="audio/mpeg"/>`), undefined, "not an image");
  });
  it("CBC: the first <img> in the summary HTML", () => {
    assert.equal(img(`<description><![CDATA[<img src='https://i.example/cbc.jpg' alt='x' width='460' title='y' height='259' />  <p>Text</p>]]></description>`), "https://i.example/cbc.jpg");
    assert.equal(img(`<description>&lt;img src="https://i.example/esc.jpg"&gt; Text</description>`), "https://i.example/esc.jpg", "escaped HTML");
  });
  it("skips tracking pixels, upgrades http, none when there is none", () => {
    assert.equal(img(`<description><![CDATA[<img src="https://t.example/p.gif" width="1" height="1"><img src="https://i.example/real.jpg">]]></description>`), "https://i.example/real.jpg");
    assert.equal(img(`<media:content url="http://i.example/c.jpg" medium="image"/>`), "http://i.example/c.jpg");
    assert.equal(displayImage("http://i.example/c.jpg", "https:"), "https://i.example/c.jpg", "upgraded on an https page");
    assert.equal(displayImage("http://i.example/c.jpg", "http:"), "http://i.example/c.jpg");
    assert.equal(img(`<description>Just text</description>`), undefined);
    assert.equal(img(`<description><![CDATA[<img src="javascript:alert(1)">]]></description>`), undefined);
  });
});

describe("times", () => {
  it("CTV: UTC written with -04:00 is read as UTC", () => {
    assert.equal(parseFeedTime("Thu, 17 Dec 2026 23:03:11 -0400", "utc-mislabelled"), Date.parse("2026-12-17T23:03:11Z"));
    assert.equal(parseFeedTime("Thu, 17 Dec 2026 23:03:11 -0400"), Date.parse("2026-12-18T03:03:11Z"), "without the fix: 4 h in the future");
    assert.equal(parseFeedTime("2026-12-17T23:03:11-04:00", "utc-mislabelled"), Date.parse("2026-12-17T23:03:11Z"));
  });
  it("a one-off future time falls back to now; others keep theirs", () => {
    const now = Date.parse("2026-12-17T23:10:00Z");
    const feed: SourceFeed = {
      sectionId: "x:top", source: "Example Daily", outletId: "x", topic: "top",
      items: [
        { title: "From the future", link: "https://x.example/1", time: now + 5 * 3_600_000 },
        { title: "An hour old", link: "https://x.example/2", time: now - 3_600_000 },
      ],
    };
    const s = buildStories([feed], now);
    assert.equal(s.find((x) => x.title === "From the future")!.time, now);
    assert.equal(s.find((x) => x.title === "An hour old")!.time, now - 3_600_000);
    assert.equal(timeAgo(now - 3_600_000, now), "1 h ago");
    assert.equal(timeAgo(now, now), "just now");
  });
});

describe("duplicates", () => {
  const now = Date.parse("2026-12-17T20:00:00Z");
  const f = (outletId: string, source: string, topic: "top" | "world", items: [string, string, number][]): SourceFeed => ({
    sectionId: `${outletId}:${topic}`, source, outletId, topic, items: items.map(([title, link, h]) => ({ title, link, time: now - h * 3_600_000 })),
  });
  it("the same story from several outlets shows once, with also in", () => {
    const s = buildStories(
      [
        f("a", "Example Daily", "top", [["Prime minister announces new housing plan for cities", "https://a.example/1", 3]]),
        f("b", "Sample News", "world", [["PM announces new housing plan for cities, prime minister says", "https://b.example/9", 1]]),
        f("c", "Other Times", "top", [["Local team wins championship final", "https://c.example/2", 2]]),
      ],
      now,
    );
    assert.equal(s.length, 2);
    const lead = s.find((x) => x.also.length)!;
    assert.equal(lead.source, "Example Daily", "the first to publish leads");
    assert.deepEqual(lead.also, [{ source: "Sample News", link: "https://b.example/9" }]);
    assert.deepEqual(lead.topics.sort(), ["top", "world"]);
  });
  it("the same link in two sections of one outlet shows once, in both topics", () => {
    const s = buildStories([f("a", "Example Daily", "top", [["One story", "https://a.example/1?utm_medium=x", 1]]), f("a", "Example Daily", "world", [["One story", "https://a.example/1", 1]])], now);
    assert.equal(s.length, 1);
    assert.deepEqual(s[0].topics, ["top", "world"]);
  });
  it("different stories with a few words in common stay apart", () => {
    assert.equal(sameStory({ title: "Toronto council approves budget for 2027", time: now }, { title: "Toronto council rejects transit plan for 2027", time: now }), false);
    assert.equal(sameStory({ title: "Storm warning issued for Example County today", time: now }, { title: "Storm warning issued for Example County today", time: now - 72 * 3_600_000 }), false, "days apart");
  });
  it("filters by topic, outlet and search", () => {
    const s = buildStories([f("a", "Example Daily", "top", [["Bridge reopens downtown", "https://a.example/1", 1]]), f("b", "Sample News", "world", [["Elections abroad tighten", "https://b.example/2", 2]])], now);
    assert.equal(filterStories(s, { topic: "world" }).length, 1);
    assert.equal(filterStories(s, { outletId: "a" })[0].title, "Bridge reopens downtown");
    assert.equal(filterStories(s, { query: "BRIDGE" }).length, 1);
    assert.equal(filterStories(s, { query: "sample elections" }).length, 1);
  });
  it("very long headlines are kept whole (the card clamps them)", () => {
    const long = "A very long headline ".repeat(20).trim();
    assert.equal(parseFeed(`<rss><channel><item><title>${long}</title><link>https://l.example/1</link></item></channel></rss>`).items[0].title, long);
  });
});

describe("addresses", () => {
  it("public addresses only", () => {
    for (const ip of ["8.8.8.8", "151.101.1.69", "2606:4700::1111", "::ffff:8.8.8.8"]) assert.equal(isPublicAddress(ip), true, ip);
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fe80::1", "fd00::1", "fc00::5", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2001:db8::1", "not-an-ip"]) {
      assert.equal(isPublicAddress(ip), false, ip);
    }
  });
  it("feed URLs: http(s), usual ports, no credentials, no private hosts", () => {
    assert.ok("url" in checkFeedUrl("https://news.example.com/feed.xml"));
    for (const [u, msg] of [
      ["ftp://example.com/feed", /http and https/],
      ["file:///etc/passwd", /http and https/],
      ["not a url", /web address/],
      ["http://localhost/feed", /private network/],
      ["http://127.0.0.1/feed", /private network/],
      ["http://[::1]/feed", /private network/],
      ["http://169.254.169.254/latest/meta-data", /private network/],
      ["http://user:pass@example.com/feed", /user name/],
      ["http://example.com:8080/feed", /usual web ports/],
    ] as const) {
      const r = checkFeedUrl(u);
      assert.ok("error" in r && msg.test(r.error), `${u}: ${"error" in r ? r.error : "allowed"}`);
    }
  });
});

describe("settings", () => {
  it("every section id is unique and every outlet has a section", () => {
    const ids = NEWS_OUTLETS.flatMap((o) => o.sections.map((s) => s.id));
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(NEWS_OUTLETS.every((o) => o.sections.length && o.sections.every((s) => s.url.startsWith("https://"))));
    assert.equal(SECTION_BY_ID.get("ctv:top")?.outlet.timeFix, "utc-mislabelled");
  });
  it("tick, untick, custom feeds and the topic chips", () => {
    let s = readNewsSettings(null);
    s = toggleSection(s, "cbc:world", true);
    s = toggleSection(s, "bbc:tech", true);
    s = toggleSection(s, "cbc:world", false);
    s = addCustom(s, "https://feeds.example.org/rss", "Example Blog");
    s = addCustom(s, "https://feeds.example.org/rss", "Example Blog");
    assert.deepEqual(s.sections, ["bbc:tech"]);
    assert.equal(s.custom.length, 1);
    assert.equal(s.custom[0].id, customId("https://feeds.example.org/rss"));
    assert.deepEqual(chosenTopics(s), ["tech", "custom"]);
    assert.deepEqual(readNewsSettings({ sections: ["nope:x", "bbc:tech"] }).sections, ["bbc:tech"]);
  });
});
