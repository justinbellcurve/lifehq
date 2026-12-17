"use client";

import { useMemo, useState } from "react";
import {
  CHECKIN_PREFIX,
  closeOut,
  dayStatus,
  readDay,
  setPriorities,
  tick,
  type Day,
  type EveningInput,
} from "@/lib/checkinModel";
import { updateStored, useStoredPrefix } from "@/lib/store";
import { dayKey } from "@/lib/useNow";
import { dayOfWall } from "@/lib/zoneTime";

/** The LifeHQ day on this device (its own zone: 8 a.m. in Madrid saves Madrid's date). */
export const deviceDay = (now: Date) => dayOfWall({ date: dayKey(now), hour: now.getHours(), minute: now.getMinutes() });

const keyOf = (date: string) => `${CHECKIN_PREFIX}${date}`;
const newId = () => Math.random().toString(36).slice(2, 10);
const stamp = () => new Date().toISOString();

/** Every saved day (old check-ins included), by date, plus the edits. Edits apply to the latest stored value. */
export function useCheckins() {
  const raw = useStoredPrefix<unknown>(CHECKIN_PREFIX);
  const days = useMemo(() => {
    const out: Record<string, Day> = {};
    for (const [k, v] of Object.entries(raw)) {
      const date = k.slice(CHECKIN_PREFIX.length);
      const d = readDay(v, date);
      if (d) out[date] = d;
    }
    return out;
  }, [raw]);
  const statuses = useMemo(() => Object.fromEntries(Object.entries(days).map(([d, day]) => [d, dayStatus(day)])), [days]);
  return {
    days,
    statuses,
    setPriorities: (date: string, texts: string[]) => updateStored(keyOf(date), (cur) => setPriorities(cur, texts, stamp(), newId)),
    tick: (date: string, id: string, done: boolean) => updateStored(keyOf(date), (cur) => tick(cur, id, done, stamp())),
    closeOut: (date: string, input: EveningInput) => updateStored(keyOf(date), (cur) => closeOut(cur, input, stamp())),
  };
}

// ---------- unsaved entries, kept on this device only ----------

/** Not `lifehq:` (sync uploads those): drafts never leave the device. */
const DRAFT = "lifehq-checkin-draft:";

export interface Draft {
  morning?: string[];
  evening?: EveningInput;
}

function readDraft(date: string): Draft {
  try {
    return JSON.parse(localStorage.getItem(DRAFT + date) ?? "{}") as Draft;
  } catch {
    return {};
  }
}

function writeDraft<K extends keyof Draft>(date: string, part: K, value: Draft[K] | undefined) {
  try {
    const all = readDraft(date);
    if (value === undefined) delete all[part];
    else all[part] = value;
    if (Object.keys(all).length) localStorage.setItem(DRAFT + date, JSON.stringify(all));
    else localStorage.removeItem(DRAFT + date);
  } catch {
    /* storage unavailable */
  }
}

/** One part of a day's unsaved entries: kept if the page is closed, cleared once saved. */
export function useDraft<K extends keyof Draft>(date: string, part: K) {
  const [state, setState] = useState<{ date: string; value: Draft[K] | undefined }>(() => ({
    date,
    value: typeof window === "undefined" ? undefined : readDraft(date)[part],
  }));
  // Another day (3 a.m., or "Finish yesterday"): load its draft.
  if (state.date !== date) setState({ date, value: typeof window === "undefined" ? undefined : readDraft(date)[part] });
  const value = state.date === date ? state.value : undefined;
  // Written straight away (not in an effect), so a save that closes the panel still clears it.
  const set = (v: Draft[K] | undefined) => {
    writeDraft(date, part, v);
    setState({ date, value: v });
  };
  return [value, set] as const;
}
