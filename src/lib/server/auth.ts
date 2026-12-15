import "server-only";
import { createClient, type User } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/**
 * The signed-in user behind a request, or null. The client sends its Supabase access token as
 * `Authorization: Bearer …`; Supabase Auth checks it (signature, expiry, not signed out).
 */
export async function requireUser(request: Request): Promise<User | null> {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token || !url || !key) return null;
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.auth.getUser(token);
  return error ? null : data.user;
}

/** Supabase is set up: API routes then require sign-in. Without it (local-only dev) they're open. */
export const authConfigured = () => !!(url && key);

export const unauthorized = () => Response.json({ error: "Sign in to use this." }, { status: 401 });
