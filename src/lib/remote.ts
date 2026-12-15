"use client";

import { useEffect, useSyncExternalStore } from "react";
import { accessToken } from "./sync";

/*
 * A small shared cache for LifeHQ's own GET routes: one request per URL however many components
 * show it, kept fresh while visible (checked every minute and when the tab comes back), with a
 * quicker retry after a failure. The last good data is kept through later failures.
 */

interface Entry<T> {
  data: T | null;
  error: boolean;
  at: number;
}

export interface Remote<T> {
  /** `url` null = nothing to load. `freshMs` overrides the default for this use (e.g. live scores). */
  use(url: string | null, opts?: { freshMs?: number; enabled?: boolean }): { data: T | null; error: boolean; loading: boolean };
  /** Forget a URL (the next use loads it again). */
  invalidate(url: string): void;
}

export function createRemote<T>({ freshMs, retryMs = 60_000 }: { freshMs: number; retryMs?: number }): Remote<T> {
  const cache = new Map<string, Entry<T>>();
  const inFlight = new Set<string>();
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };

  async function load(url: string) {
    if (inFlight.has(url)) return;
    inFlight.add(url);
    try {
      const token = await accessToken();
      const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new Error(`${res.status}`);
      cache.set(url, { data: (await res.json()) as T, error: false, at: Date.now() });
    } catch {
      cache.set(url, { data: cache.get(url)?.data ?? null, error: true, at: Date.now() });
    } finally {
      inFlight.delete(url);
      emit();
    }
  }

  return {
    use(url, opts) {
      const enabled = opts?.enabled ?? true;
      const fresh = opts?.freshMs ?? freshMs;
      const entry = useSyncExternalStore(
        subscribe,
        () => (url ? cache.get(url) : undefined),
        () => undefined,
      );
      useEffect(() => {
        if (!url || !enabled) return;
        const check = () => {
          if (document.visibilityState !== "visible") return;
          const e = cache.get(url);
          if (!e || Date.now() - e.at > (e.error ? Math.min(retryMs, fresh) : fresh)) load(url);
        };
        check();
        const id = setInterval(check, Math.min(60_000, fresh));
        document.addEventListener("visibilitychange", check);
        return () => {
          clearInterval(id);
          document.removeEventListener("visibilitychange", check);
        };
      }, [url, enabled, fresh]);
      return { data: entry?.data ?? null, error: !!entry?.error && !entry.data, loading: !!url && !entry };
    },
    invalidate(url) {
      cache.delete(url);
      emit();
    },
  };
}
