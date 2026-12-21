"use client";

import { useSyncExternalStore } from "react";
import { COLLAPSED_KEY, readChoices, setChoice, type CollapseChoices } from "@/lib/collapse";

// The chevron choices, per device (localStorage, not `lifehq:`: sync uploads those), shared by every tile.
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: CollapseChoices } = { raw: null, value: {} };

function read(): CollapseChoices {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(COLLAPSED_KEY);
  } catch {
    /* storage unavailable */
  }
  if (raw !== cache.raw) {
    let parsed: unknown = null;
    try {
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      /* ignore a broken value */
    }
    cache = { raw, value: readChoices(parsed) };
  }
  return cache.value;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  // Another tab on this device.
  const onStorage = (e: StorageEvent) => e.key === COLLAPSED_KEY && cb();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

const EMPTY: CollapseChoices = {};

/** This device's chevron choices, and a way to record one. */
export function useCollapseChoices() {
  const choices = useSyncExternalStore(subscribe, read, () => EMPTY);
  const choose = (id: string, collapsed: boolean, day: string) => {
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(setChoice(read(), id, collapsed, day)));
    } catch {
      /* storage unavailable: nothing to keep */
    }
    listeners.forEach((l) => l());
  };
  return [choices, choose] as const;
}

const NARROW = "(max-width: 767.98px)";
/** Below md (768 px): phones, where widgets can collapse. False while server rendering. */
export function useIsNarrow() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(NARROW);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}
