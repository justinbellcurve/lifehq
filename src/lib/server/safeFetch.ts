import "server-only";
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import zlib from "node:zlib";
import { checkFeedUrl, isPublicAddress } from "../netAddress.ts";

/*
 * Fetches a feed someone may have typed in, without letting it reach this server's own network.
 * Every request and every redirect: the URL is checked (http/https, usual ports), its host is
 * resolved, every address it resolves to must be public, and the connection is made to that checked
 * address (the socket's lookup is pinned to it), so a DNS answer that changes between the check and
 * the connection can't redirect it. Capped in time and size; the article behind a feed is never fetched.
 *
 * NEWS_TEST_ORIGIN (tests only, e.g. http://127.0.0.1:3301) lets exactly that origin through.
 */

export class FeedError extends Error {}

const PRIVATE = "That address is on a private network. Only public feeds can be added.";
const testOrigin = () => process.env.NEWS_TEST_ORIGIN?.replace(/\/$/, "") || null;

function checked(input: string): URL {
  const t = testOrigin();
  if (t) {
    try {
      const u = new URL(input);
      if (u.origin === t) return u;
    } catch {
      /* fall through to the normal check */
    }
  }
  const r = checkFeedUrl(input);
  if ("error" in r) throw new FeedError(r.error);
  return r.url;
}

interface Pinned {
  address: string;
  family: 4 | 6;
}

async function resolvePublic(url: URL): Promise<Pinned> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const exempt = testOrigin() === url.origin;
  const v = isIP(host);
  if (v) {
    if (!exempt && !isPublicAddress(host)) throw new FeedError(PRIVATE);
    return { address: host, family: v as 4 | 6 };
  }
  let all: { address: string; family: number }[];
  try {
    all = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new FeedError("That site couldn't be found.");
  }
  if (!all.length) throw new FeedError("That site couldn't be found.");
  // Any private answer fails the whole name: no picking the public one and hoping.
  if (!exempt && all.some((a) => !isPublicAddress(a.address))) throw new FeedError(PRIVATE);
  return { address: all[0].address, family: all[0].family === 6 ? 6 : 4 };
}

interface Reply {
  status: number;
  location: string | null;
  contentType: string;
  body: Buffer;
}

function requestOnce(url: URL, pinned: Pinned, signal: AbortSignal, maxBytes: number): Promise<Reply> {
  const mod = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request(
      url,
      {
        method: "GET",
        signal,
        agent: false, // a fresh socket each time, so it can't reuse one made to another address
        headers: {
          "User-Agent": "LifeHQ/1.0 (personal news reader)",
          Accept: "application/rss+xml, application/atom+xml, application/rdf+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5",
          "Accept-Encoding": "gzip, deflate, br",
        },
        // Connect to the address that was checked, whatever DNS says now. TLS still checks the name.
        lookup: ((_host: string, opts: { all?: boolean }, cb: (...a: unknown[]) => void) =>
          opts?.all ? cb(null, [{ address: pinned.address, family: pinned.family }]) : cb(null, pinned.address, pinned.family)) as never,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === "string" ? res.headers.location : null;
        const contentType = String(res.headers["content-type"] ?? "");
        if (status >= 300 && status < 400) {
          res.resume();
          return resolve({ status, location, contentType, body: Buffer.alloc(0) });
        }
        const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
        const stream =
          enc === "gzip" || enc === "x-gzip" ? res.pipe(zlib.createGunzip()) : enc === "deflate" ? res.pipe(zlib.createInflate()) : enc === "br" ? res.pipe(zlib.createBrotliDecompress()) : res;
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (c: Buffer) => {
          size += c.length;
          if (size > maxBytes) {
            req.destroy(new FeedError("That feed is too large."));
            return;
          }
          chunks.push(c);
        });
        stream.on("end", () => resolve({ status, location, contentType, body: Buffer.concat(chunks) }));
        stream.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function decodeText(body: Buffer, contentType: string): string {
  const head = body.subarray(0, 200).toString("latin1");
  const label = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? /encoding=["']([\w-]+)["']/i.exec(head)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(label).decode(body);
  } catch {
    return body.toString("utf8");
  }
}

/** GET a feed: { text, url } (the final URL after redirects), or a FeedError with a message to show. */
export async function safeFetch(input: string, { timeoutMs = 6000, maxBytes = 2_000_000, maxRedirects = 3 } = {}): Promise<{ text: string; url: string }> {
  const signal = AbortSignal.timeout(timeoutMs);
  let url = checked(input);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const pinned = await resolvePublic(url);
    let r: Reply;
    try {
      r = await requestOnce(url, pinned, signal, maxBytes);
    } catch (e) {
      if (e instanceof FeedError) throw e;
      throw new FeedError(signal.aborted ? "That site took too long to answer." : "Couldn't reach that site.");
    }
    if (r.status >= 300 && r.status < 400 && r.location) {
      url = checked(new URL(r.location, url).href); // the next hop is checked and pinned again
      continue;
    }
    if (r.status !== 200) throw new FeedError(`That site answered ${r.status}${r.status === 404 ? " (not found)" : ""}.`);
    return { text: decodeText(r.body, r.contentType), url: url.href };
  }
  throw new FeedError("That address redirects too many times.");
}
