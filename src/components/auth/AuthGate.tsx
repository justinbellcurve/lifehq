"use client";

import type { ReactNode } from "react";
import { useSyncState } from "@/lib/store";
import { SignIn } from "./SignIn";

/**
 * Shows the app when signed in (or when the build has no Supabase settings), else the sign-in
 * screen. A device that was signed in before renders the app straight away from its cache.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { auth } = useSyncState();
  if (auth === "signed-in" || auth === "local") return children;
  if (auth === "signed-out") return <SignIn />;
  return <main className="min-h-dvh" aria-busy="true" />;
}
