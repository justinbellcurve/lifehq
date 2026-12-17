import "server-only";
import { authConfigured, requireUser, unauthorized } from "@/lib/server/auth";

/** Shared by the /api/transit routes: sign-in (when set up) and the query. */
export async function transitRequest(request: Request): Promise<{ error: Response } | { params: URLSearchParams }> {
  if (authConfigured() && !(await requireUser(request))) return { error: unauthorized() };
  return { params: new URL(request.url).searchParams };
}

export const validStation = (v: string | null): v is string => !!v && /^[a-z]{1,12}:[A-Za-z0-9_-]{1,40}$/.test(v);
export const validDate = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export const validKey = (v: string | null): v is string => !!v && /^[A-Za-z0-9_-]{1,24}$/.test(v);
export const bad = (error: string) => Response.json({ error }, { status: 400 });

/** Logs the failure (no data or URLs) and answers 502. */
export function failed(what: string, e: unknown) {
  console.error(`Transit ${what} failed:`, e instanceof Error ? e.message : "unknown error");
  return Response.json({ error: "Couldn't load the schedule." }, { status: 502 });
}

/** Scheduled data changes once a day: a short private cache is plenty. */
export const CACHE = { "Cache-Control": "private, max-age=300" };

/** "ttc:sheppard-yonge" → "sheppard-yonge" */
export const ttcSlug = (v: string | null) => (v && /^ttc:[a-z0-9-]{1,40}$/.test(v) ? v.slice(4) : null);

/** "miway:0001" → { agency: "miway", id: "0001" }, for an agency with bus data. */
export function busId(v: string | null, agencies: Record<string, unknown>) {
  const m = v?.match(/^([a-z]{1,12}):([A-Za-z0-9_.-]{1,40})$/);
  return m && Object.hasOwn(agencies, m[1]) ? { agency: m[1], id: m[2] } : null;
}
