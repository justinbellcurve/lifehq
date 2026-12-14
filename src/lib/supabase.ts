"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

// Public values, inlined at build time. The key must be the publishable key (sb_publishable_…):
// it only grants what the row-level security policies allow. Never use a secret / service_role key here.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
// The Vercel ↔ Supabase integration may name it NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY instead.
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (key?.startsWith("sb_secret_")) {
  throw new Error("The Supabase key in NEXT_PUBLIC_ env is a secret key. Use the publishable key (sb_publishable_…).");
}

/** False when the build has no Supabase settings: LifeHQ then runs local-only, as before. */
export const cloudEnabled = Boolean(url && key);

let client: SupabaseClient | null = null;

/**
 * The browser client (one per page). The session lives in a long-lived cookie and refreshes
 * itself, so the home-screen app stays signed in.
 */
export function supabase(): SupabaseClient | null {
  if (!cloudEnabled || typeof window === "undefined") return null;
  return (client ??= createBrowserClient(url!, key!));
}
