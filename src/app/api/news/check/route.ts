import { authConfigured, requireUser, unauthorized } from "@/lib/server/auth";
import { loadFeed } from "@/lib/server/news";

/**
 * GET /api/news/check?url=… → { name, items } for a feed someone wants to add, or 400 { error }.
 * The same safe fetch as /api/news (public addresses only, connection pinned to the checked address).
 */
export async function GET(request: Request) {
  if (authConfigured() && !(await requireUser(request))) return unauthorized();
  const url = new URL(request.url).searchParams.get("url")?.trim() ?? "";
  if (!url) return Response.json({ error: "Enter the feed's address." }, { status: 400 });
  const r = await loadFeed(url);
  if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
  if (!r.feed.items.length) return Response.json({ error: "That feed has no stories in it right now." }, { status: 400 });
  const name = r.feed.title || new URL(url).hostname.replace(/^www\./, "");
  return Response.json({ name: name.slice(0, 80), items: r.feed.items.length });
}
