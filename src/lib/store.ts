"use client";

import { useSyncExternalStore } from "react";
import { getServerSyncState, getSyncState, readRaw, subscribeKey, subscribeSync, update, write } from "./sync";

/*
 * Key-value store for widget data. Widgets only ever call useStored().
 * Values are cached in localStorage and, when signed in, synced to Supabase (see sync.ts).
 */

const cache = new Map<string, { raw: string | null; value: unknown }>();

function read<T>(key: string): T | null {
  const raw = readRaw(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value as T | null;
  let value: unknown = null;
  try {
    value = raw ? JSON.parse(raw) : null;
  } catch {
    value = null;
  }
  cache.set(key, { raw, value });
  return value as T | null;
}

/** Read and write one stored value. `null` until loaded or when empty. */
export function useStored<T>(key: string): [T | null, (v: T | null) => void] {
  const value = useSyncExternalStore(
    (cb) => subscribeKey(key, cb),
    () => read<T>(key),
    () => null,
  );
  return [value, (v) => write(key, v)];
}

/** The latest stored value, outside React (e.g. in an async callback). */
export const readStored = <T,>(key: string) => read<T>(key);

/** Update a stored value from its latest version (safe when several updates race). */
export const updateStored = update;

/** Sign-in and sync status (for the gate, the header indicator and the menu). */
export function useSyncState() {
  return useSyncExternalStore(subscribeSync, getSyncState, getServerSyncState);
}
