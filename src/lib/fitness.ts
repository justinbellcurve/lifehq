"use client";

import { useEffect, useMemo, useState } from "react";
import { CHECKIN_PREFIX, readDay, type Day } from "./checkinModel";
import { toExercise, type Exercise, type RawExercise, type RecordKind } from "./exerciseMap";
import {
  addEntry,
  deleteEntry,
  editEntry,
  entries,
  exercisesWithPrs,
  FITNESS_KEY,
  PRS_KEY,
  readFitnessSettings,
  restoreEntry,
  SAVED_KEY,
  savedIds,
  setKind,
  setSaved,
  TYPES_KEY,
  type FitnessSettings,
  type PrEntry,
} from "./fitnessModel";
import { GYM_KEY, markLogged, markUnlogged, migrateGym, setAnswer, type Answer } from "./gymModel";
import { readStored, updateStored, useStored, useStoredPrefix } from "./store";

// ---------- the exercise library (public domain data, loaded only when needed) ----------

let loading: Promise<Exercise[]> | null = null;
export function loadExercises(): Promise<Exercise[]> {
  loading ??= import("@/data/exercises.json")
    .then((m) => (m.default.exercises as RawExercise[]).map(toExercise))
    .catch((e) => {
      loading = null; // try again next time
      throw e;
    });
  return loading;
}

/** Every exercise once loaded (null before), plus a lookup by id. */
export function useExercises() {
  const [list, setList] = useState<Exercise[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    loadExercises()
      .then((l) => live && setList(l))
      .catch((e) => {
        console.warn("Exercise library failed to load:", e);
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);
  const byId = useMemo(() => new Map((list ?? []).map((e) => [e.id, e])), [list]);
  return { list, byId, failed };
}

// ---------- synced settings, saved, record types, records ----------

export function useFitnessSettings() {
  const [raw] = useStored<FitnessSettings>(FITNESS_KEY);
  const settings = readFitnessSettings(raw);
  const change = (patch: Partial<Omit<FitnessSettings, "v">>) => updateStored<FitnessSettings>(FITNESS_KEY, (cur) => ({ ...readFitnessSettings(cur), ...patch }));
  return { settings, change };
}

export function useSaved() {
  const [raw] = useStored<unknown>(SAVED_KEY);
  const ids = useMemo(() => savedIds(raw), [raw]);
  return { ids, set: (id: string, on: boolean) => updateStored(SAVED_KEY, (cur) => setSaved(cur, id, on, Date.now())) };
}

export function useRecordKinds() {
  const [raw] = useStored<unknown>(TYPES_KEY);
  return { raw, set: (id: string, kind: RecordKind) => updateStored(TYPES_KEY, (cur) => setKind(cur, id, kind, Date.now())) };
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function usePrs() {
  const [raw] = useStored<unknown>(PRS_KEY);
  const list = useMemo(() => entries(raw), [raw]);
  const withPrs = useMemo(() => exercisesWithPrs(raw), [raw]);
  return {
    list,
    withPrs,
    add: (e: Omit<PrEntry, "at" | "created">) => {
      const id = newId();
      updateStored(PRS_KEY, (cur) => addEntry(cur, id, e, Date.now()));
      return id;
    },
    edit: (id: string, patch: Partial<Omit<PrEntry, "at" | "created" | "ex">>) => updateStored(PRS_KEY, (cur) => editEntry(cur, id, patch, Date.now())),
    remove: (id: string) => updateStored(PRS_KEY, (cur) => deleteEntry(cur, id, Date.now())),
    restore: (id: string, before: PrEntry) => updateStored(PRS_KEY, (cur) => restoreEntry(cur, id, before, Date.now())),
  };
}

// ---------- gym days ----------

export function useGym() {
  const [raw] = useStored<unknown>(GYM_KEY);
  return {
    raw,
    /** By hand (undefined clears). */
    set: (date: string, answer: Answer | undefined) => updateStored(GYM_KEY, (cur) => setAnswer(cur, date, answer, Date.now())),
    logged: (date: string) => updateStored(GYM_KEY, (cur) => markLogged(cur, date, Date.now())),
    unlogged: (date: string) => updateStored(GYM_KEY, (cur) => markUnlogged(cur, date, Date.now())),
  };
}

/**
 * Moves old check-in gym answers into `fitness:gym` (gymModel.migrateGym): deterministic and never over
 * a day Fitness has, so it runs whenever check-ins change (a later pull brings more) and writes only
 * when something is new. Mounted at the dashboard level, so it runs with the widget hidden too.
 */
export function useGymMigration() {
  const raw = useStoredPrefix<unknown>(CHECKIN_PREFIX);
  useEffect(() => {
    const days: Record<string, Day> = {};
    for (const [k, v] of Object.entries(raw)) {
      const date = k.slice(CHECKIN_PREFIX.length);
      const d = readDay(v, date);
      if (d?.evening?.gym) days[date] = d;
    }
    if (!Object.keys(days).length) return;
    if (migrateGym(readStored(GYM_KEY), days)) updateStored(GYM_KEY, (c) => migrateGym(c, days) ?? c);
  }, [raw]);
}
