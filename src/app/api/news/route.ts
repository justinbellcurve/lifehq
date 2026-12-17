import { authConfigured, requireUser, unauthorized } from "@/lib/server/auth";
import { getNews, MAX_CUSTOM } from "@/lib/server/news";
import { customId } from "@/lib/newsSources";

/**
 * GET /api/news?s=cbc:top,bbc:world&u=<custom feed URL>&n=<its name> (repeat u/n) → NewsResponse
 * (signed in). Feeds are fetched on the server only; failed sources are named in `failed`.
 */
export async function GET(request: Request) {
  if (authConfigured() && !(await requireUser(request))) return unauthorized();
  const params = new URL(request.url).searchParams;
  const sections = (params.get("s") ?? "").split(",").filter(Boolean);
  const urls = params.getAll("u").slice(0, MAX_CUSTOM);
  const names = params.getAll("n");
  const custom = urls.map((url, i) => ({ id: customId(url), url, name: (names[i] ?? "").slice(0, 80) || new URL(url, "https://x").hostname }));
  if (!sections.length && !custom.length) return Response.json({ stories: [], failed: [] });
  const body = await getNews(sections, custom, Date.now());
  return Response.json(body, { headers: { "Cache-Control": "private, max-age=120" } });
}
