"use client";

import { useState, type FormEvent } from "react";
import { signIn } from "@/lib/sync";

/**
 * Email + password sign-in. There is no sign-up: the one account is created in the Supabase
 * dashboard. name/autocomplete attributes let iOS Keychain and password managers fill it in.
 */
export function SignIn() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const message = await signIn(String(form.get("email") ?? ""), String(form.get("password") ?? ""));
    // On success the gate swaps this screen for the app.
    if (message) {
      setError(message);
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <p className="label">Your home base</p>
        <h1 className="mb-6 font-display text-4xl font-bold tracking-tight">LifeHQ</h1>

        <form className="card grid gap-4" onSubmit={onSubmit} aria-labelledby="sign-in-title">
          <h2 id="sign-in-title" className="font-display text-lg font-bold">
            Sign in
          </h2>

          <div className="grid gap-1">
            <label htmlFor="email" className="label">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              className="field"
              autoComplete="username"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              autoFocus
            />
          </div>

          <div className="grid gap-1">
            <label htmlFor="password" className="label">
              Password
            </label>
            <input id="password" name="password" type="password" className="field" autoComplete="current-password" required />
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
              {error}
            </p>
          )}

          <button type="submit" className="btn btn-primary min-h-11" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </main>
  );
}
