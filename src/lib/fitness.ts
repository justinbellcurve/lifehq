"use client";

import { useEffect, useMemo, useState } from "react";
import { CHECKIN_PREFIX, readDay, type Day } from "./checkinModel";
import { toExercise, type Exercise, type RawExercise, type RecordKind } from "./exerciseMap";
import { FITNESS_KEY, PRS_KEY, readFitnessSettings, SAVED_KEY, savedIds, setDetail, setKind, setSaved, TYPES_KEY, type Detail, type FitnessSettings } from "./fitnessModel";
import { addLog, deleteLog, editLog, logList, LOGS_KEY, migratePrs, restoreLog, type LogEntry } from "./logModel";
import { GYM_KEY, markLogged, markUnlogged, migrateGym, setAnswer, setFinished, type Answer } from "./gymModel";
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
  return {
    raw,
    set: (id: string, kind: RecordKind) => updateStored(TYPES_KEY, (cur) => setKind(cur, id, kind, Date.now())),
    setDetail: (id: string, detail: Detail) => updateStored(TYPES_KEY, (cur) => setDetail(cur, id, detail, Date.now())),
  };
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Workout logs (`fitness:logs`): add, edit, delete and restore, each on the latest stored value. */
export function useLogs() {
  const [raw] = useStored<unknown>(LOGS_KEY);
  const list = useMemo(() => logList(raw), [raw]);
  const logged = useMemo(() => new Set(list.map((l) => l.ex)), [list]);
  return {
    list,
    /** Exercises with at least one log (the library's Logged filter). */
    logged,
    add: (e: Omit<LogEntry, "at" | "created">) => {
      const id = newId();
      updateStored(LOGS_KEY, (cur) => addLog(cur, id, e, Date.now()));
      return id;
    },
    edit: (id: string, patch: Partial<Omit<LogEntry, "at" | "created" | "ex">>) => updateStored(LOGS_KEY, (cur) => editLog(cur, id, patch, Date.now())),
    remove: (id: string) => updateStored(LOGS_KEY, (cur) => deleteLog(cur, id, Date.now())),
    restore: (id: string, before: LogEntry) => updateStored(LOGS_KEY, (cur) => restoreLog(cur, id, before, Date.now())),
  };
}

/**
 * Moves hand-entered PRs (`fitness:prs`) into logs once (logModel.migratePrs: deterministic, never over
 * a log or its delete marker); runs whenever either key changes and writes only when something is new.
 */
export function useLogMigration() {
  const [prs] = useStored<unknown>(PRS_KEY);
  const [logs] = useStored<unknown>(LOGS_KEY);
  useEffect(() => {
    if (prs && migratePrs(logs, prs)) updateStored(LOGS_KEY, (cur) => migratePrs(cur, prs) ?? cur);
  }, [prs, logs]);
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
    finish: (date: string) => updateStored(GYM_KEY, (cur) => setFinished(cur, date, Date.now())),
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
