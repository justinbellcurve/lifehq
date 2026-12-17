/*
 * The profile's time zone (used for reminders only; clocks on the dashboard follow the device) and
 * when to ask about changing it. Pure, tested in timezone.test.ts.
 *
 * Synced key `timezone`: { v: 1, zone, home, keptFor? }
 * - zone: what reminders use. home: the zone that counts as home ("Welcome back"), set by the first
 *   fill or by hand, never inferred from where the person has been.
 * - keptFor: the device zone someone answered "Keep" for. No device asks about that zone again until a
 *   device that was in it moves to another zone (a Mac that never leaves home doesn't count).
 */

import { sameClock, zoneCity } from "./zoneTime.ts";

export interface ZoneSettings {
  v: 1;
  zone: string;
  home: string;
  keptFor?: string;
}

export type ZonePrompt = { kind: "travelling" | "home"; to: string; from: string };

/** The first fill, from the device (no prompt, no location). */
export const firstFill = (device: string): ZoneSettings => ({ v: 1, zone: device, home: device });

/**
 * Whether to suggest switching to the device's zone: null when they match or show the same clock for
 * the next few months. `forBanner` also respects "Keep" (the Profile bubble doesn't).
 */
export function zonePrompt(s: ZoneSettings | null, device: string | null, nowMs: number, forBanner = false): ZonePrompt | null {
  if (!s || !device || device === s.zone) return null;
  if (forBanner && s.keptFor === device) return null;
  if (sameClock(device, s.zone, nowMs)) return null;
  return { kind: device === s.home ? "home" : "travelling", to: device, from: s.zone };
}

/** The question and buttons for a prompt. */
export function promptText(p: ZonePrompt) {
  const to = zoneCity(p.to);
  const from = zoneCity(p.from);
  return p.kind === "home"
    ? { text: `Welcome back. Switch to ${to} time?`, update: "Update", keep: `Keep ${from}` }
    : { text: `Looks like you're travelling. Update your time zone to ${to}?`, update: "Update", keep: `Keep ${from}` };
}

/** Update: reminders follow the device's zone now. */
export const switchTo = (s: ZoneSettings, device: string): ZoneSettings => ({ v: 1, zone: device, home: s.home });

/** Keep: no device asks about this zone until a device that was in it moves on. */
export const keepFor = (s: ZoneSettings, device: string): ZoneSettings => ({ ...s, keptFor: device });

/**
 * A device saw its zone change from `last` to `device`. Clears "Keep" only when this device was in the
 * kept zone and has left it. Returns `s` itself when nothing changes (so nothing is written).
 */
export function deviceMoved(s: ZoneSettings, last: string | null, device: string): ZoneSettings {
  if (!s.keptFor || !last || last === device || last !== s.keptFor) return s;
  return { v: 1, zone: s.zone, home: s.home };
}

/** A saved value, checked (null if it isn't one). */
export function readZoneSettings(raw: unknown): ZoneSettings | null {
  const o = raw as Partial<ZoneSettings> | null;
  if (!o || typeof o.zone !== "string" || !o.zone) return null;
  return { v: 1, zone: o.zone, home: typeof o.home === "string" && o.home ? o.home : o.zone, ...(typeof o.keptFor === "string" ? { keptFor: o.keptFor } : {}) };
}
