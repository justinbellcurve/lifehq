"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { readStored, updateStored, useStored, useSyncState } from "./store";
import { useNow } from "./useNow";
import { greetingName, PROFILE_KEY, readProfile, type Profile } from "./profileModel";
import { deviceMoved, firstFill, keepFor, readZoneSettings, switchTo, zonePrompt, type ZoneSettings } from "./timezoneModel";

/** The synced profile (names, notification email, phone). */
export function useProfile() {
  const [raw, save] = useStored<Profile>(PROFILE_KEY);
  return { profile: readProfile(raw), save: (p: Profile) => save(p) };
}

/** The greeting's name (preferred, else first, else null). */
export const useGreetingName = () => greetingName(useProfile().profile);

// ---------- time zone ----------

export const ZONE_KEY = "timezone";
/** This device's zone when it last looked (per device; not `lifehq:`, which sync uploads). */
const LAST_ZONE = "lifehq-device-zone";
/** A dismissed banner, per device: "<device zone>><saved zone>". */
const DISMISSED = "lifehq-tz-dismissed";

const local = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      /* storage unavailable */
    }
  },
};

export const readDeviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function subscribeZone(cb: () => void) {
  const id = setInterval(cb, 60_000);
  const onVisible = () => document.visibilityState === "visible" && cb();
  window.addEventListener("focus", cb);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    clearInterval(id);
    window.removeEventListener("focus", cb);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/** The device's current zone, from the browser (Intl): no location, no permission prompt. Null on the server. */
export const useDeviceZone = () => useSyncExternalStore(subscribeZone, readDeviceZone, () => null);

const readZone = () => readZoneSettings(readStored(ZONE_KEY));

/**
 * The profile's time zone (reminders only) and whether to suggest switching. Fills it in from the
 * device the first time, but only once sync is ready (so a new device can't overwrite a saved one),
 * and clears "Keep" when this device leaves the kept zone.
 */
export function useTimeZone() {
  const [raw, setRaw] = useStored<ZoneSettings>(ZONE_KEY);
  const settings = readZoneSettings(raw);
  const device = useDeviceZone();
  const { ready } = useSyncState();
  const now = useNow();
  const hour = now ? Math.floor(now.getTime() / 3_600_000) : null;
  // sameClock looks months ahead: worked out again only when a zone changes, or hourly.
  const prompt = useMemo(
    () => (device && settings && hour !== null ? zonePrompt(settings, device, hour * 3_600_000) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [device, settings?.zone, settings?.home, hour],
  );
  const bannerPrompt = prompt && settings?.keptFor === prompt.to ? null : prompt;

  useEffect(() => {
    if (!ready || !device) return;
    if (!readZone()) {
      setRaw(firstFill(device));
      local.set(LAST_ZONE, device);
      return;
    }
    const last = local.get(LAST_ZONE);
    if (last === device) return;
    updateStored<ZoneSettings>(ZONE_KEY, (cur) => {
      const s = readZoneSettings(cur);
      const next = s && deviceMoved(s, last, device);
      return next && next !== s ? next : cur;
    });
    local.set(LAST_ZONE, device);
    // setRaw is a new function each render; the effect only needs to run when these change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, device, !!settings]);

  return {
    settings,
    device,
    save: (s: ZoneSettings) => setRaw(s),
    /** For the Profile bubble: stays while the zones differ. */
    prompt,
    /** For the banner: also respects "Keep". */
    bannerPrompt,
    update: () => {
      const s = readZone();
      if (s && device) setRaw(switchTo(s, device));
    },
    keep: () => {
      const s = readZone();
      if (s && device) setRaw(keepFor(s, device));
    },
  };
}

/** Whether someone has used this device since `since` changed (a desktop left open at home hasn't). */
function useInteractedSince(since: string | null) {
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    if (!since || seen === since) return;
    const mark = () => setSeen(since);
    window.addEventListener("pointerdown", mark, { once: true, capture: true });
    window.addEventListener("keydown", mark, { once: true, capture: true });
    return () => {
      window.removeEventListener("pointerdown", mark, { capture: true });
      window.removeEventListener("keydown", mark, { capture: true });
    };
  }, [since, seen]);
  return !!since && seen === since;
}

/**
 * The dashboard banner: the zone prompt, minus "Keep" (all devices) and this device's X, shown only
 * after someone has used this device since its zone was seen.
 */
export function useZoneBanner() {
  const tz = useTimeZone();
  const interacted = useInteractedSince(tz.device);
  const [dismissed, setDismissed] = useState<string | null>(() => (typeof window === "undefined" ? null : local.get(DISMISSED)));
  const banner = interacted ? tz.bannerPrompt : null;
  const id = banner ? `${banner.to}>${banner.from}` : null;
  return {
    banner: banner && dismissed !== id ? banner : null,
    update: tz.update,
    keep: tz.keep,
    dismiss: () => {
      if (!id) return;
      local.set(DISMISSED, id);
      setDismissed(id);
    },
  };
}
