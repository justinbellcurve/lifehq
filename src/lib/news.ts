"use client";

import { useSyncExternalStore } from "react";
import type { NewsResponse } from "./newsModel";
import { NEWS_KEY, readNewsSettings, type NewsSettings } from "./newsSources";
import { createRemote } from "./remote";
import { updateStored, useStored } from "./store";
import { accessToken } from "./sync";

/** The synced choice of sources; changes apply to the latest stored value. */
export function useNewsSettings() {
  const [raw] = useStored<NewsSettings>(NEWS_KEY);
  const settings = readNewsSettings(raw);
  const change = (fn: (s: NewsSettings) => NewsSettings) => updateStored<NewsSettings>(NEWS_KEY, (cur) => fn(readNewsSettings(cur)));
  return { settings, change, empty: !settings.sections.length && !settings.custom.length };
}

export function newsUrl(s: NewsSettings): string | null {
  if (!s.sections.length && !s.custom.length) return null;
  const p = new URLSearchParams();
  if (s.sections.length) p.set("s", [...s.sections].sort().join(","));
  for (const c of s.custom) {
    p.append("u", c.url);
    p.append("n", c.name);
  }
  return `/api/news?${p}`;
}

const remote = createRemote<NewsResponse>({ freshMs: 10 * 60_000, retryMs: 2 * 60_000, fast: true });
/** Headlines for the chosen sources (shared by the card and the panel). */
export const useNews = (s: NewsSettings) => remote.use(newsUrl(s));

/** Check a feed someone wants to add: its name, or an error to show. */
export async function checkFeed(url: string): Promise<{ name: string; items: number } | { error: string }> {
  try {
    const token = await accessToken();
    const res = await fetch(`/api/news/check?url=${encodeURIComponent(url)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const body = (await res.json()) as { name?: string; items?: number; error?: string };
    if (!res.ok || !body.name) return { error: body.error ?? "Couldn't check that feed." };
    return { name: body.name, items: body.items ?? 0 };
  } catch {
    return { error: "Couldn't reach LifeHQ to check it. Check your connection." };
  }
}

// ---------- headlines already opened, on this device only ----------

/** Not `lifehq:` (sync uploads those): what you've read stays on this device. */
const READ = "lifehq-news-read";
const MAX_READ = 400;
const listeners = new Set<() => void>();
let cache: { raw: string | null; set: Set<string> } | null = null;

function readSet(): Set<string> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(READ);
  } catch {
    /* storage unavailable */
  }
  if (cache && cache.raw === raw) return cache.set;
  let ids: string[] = [];
  try {
    ids = raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    ids = [];
  }
  cache = { raw, set: new Set(ids) };
  return cache.set;
}
const EMPTY = new Set<string>();

export function useReadStories(): Set<string> {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      const onStorage = (e: StorageEvent) => e.key === READ && cb();
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", onStorage);
      };
    },
    readSet,
    () => EMPTY,
  );
}

export function markRead(id: string) {
  const ids = [...readSet()].filter((x) => x !== id);
  ids.push(id);
  try {
    localStorage.setItem(READ, JSON.stringify(ids.slice(-MAX_READ)));
  } catch {
    /* storage full */
  }
  listeners.forEach((l) => l());
}
