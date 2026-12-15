import { requireUser, unauthorized } from "@/lib/server/auth";
import { isDownloadLocation, trackDownload, unsplashConfigured } from "@/lib/server/unsplash";

/** POST { downloadLocation } → 204. Triggers Unsplash's download event for a chosen photo. */
export async function POST(request: Request) {
  if (!(await requireUser(request))) return unauthorized();
  if (!unsplashConfigured()) return Response.json({ error: "Photos aren't set up." }, { status: 503 });

  const body = (await request.json().catch(() => null)) as { downloadLocation?: unknown } | null;
  if (!isDownloadLocation(body?.downloadLocation)) {
    return Response.json({ error: "Not an Unsplash download link." }, { status: 400 });
  }
  try {
    await trackDownload(body.downloadLocation);
    return new Response(null, { status: 204 });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Couldn't reach Unsplash." }, { status: 502 });
  }
}
