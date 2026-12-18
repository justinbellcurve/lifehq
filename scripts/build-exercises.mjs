#!/usr/bin/env node
/*
 * Builds src/data/exercises.json, the Fitness widget's exercise library, from Free Exercise DB
 * (https://github.com/yuhonas/free-exercise-db), whose exercise data is public domain (The Unlicense).
 * Its images are left out on purpose: the project says not to assume they're public domain (its
 * issue #13), so the widget draws its own body map instead.
 *
 * Trimmed to what LifeHQ shows: id, name, level, category, force, equipment, muscles, steps. The
 * muscle and equipment groups are worked out in the app (src/lib/exerciseMap.ts, tested), not here.
 *
 * Run: node scripts/build-exercises.mjs   (pinned to a release; bump VERSION to update)
 */
import { writeFileSync } from "node:fs";

const VERSION = "v1.1.0";
const SRC = `https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@${VERSION}/dist/exercises.json`;
const OUT = new URL("../src/data/exercises.json", import.meta.url);

const res = await fetch(SRC);
if (!res.ok) throw new Error(`${SRC}: ${res.status}`);
const raw = await res.json();
if (!Array.isArray(raw) || raw.length < 500) throw new Error(`Unexpected data: ${Array.isArray(raw) ? raw.length : typeof raw} exercises`);

const clean = (s) => String(s).replace(/\s+/g, " ").trim();
const seen = new Set();
const exercises = [];
for (const e of raw) {
  if (!e?.id || !e?.name || seen.has(e.id)) continue;
  seen.add(e.id);
  exercises.push({
    id: e.id,
    name: clean(e.name),
    level: e.level ?? "beginner",
    category: e.category ?? "strength",
    ...(e.force ? { force: e.force } : {}),
    ...(e.equipment ? { equipment: e.equipment } : {}),
    primary: (e.primaryMuscles ?? []).map(clean),
    secondary: (e.secondaryMuscles ?? []).map(clean),
    steps: (e.instructions ?? []).map(clean).filter(Boolean),
  });
}
exercises.sort((a, b) => a.name.localeCompare(b.name));

const out = {
  source: "Free Exercise DB, https://github.com/yuhonas/free-exercise-db",
  licence: "The Unlicense (public domain), exercise data only; images not included",
  version: VERSION,
  exercises,
};
writeFileSync(OUT, JSON.stringify(out) + "\n");
console.log(`Wrote ${exercises.length} exercises (${VERSION}) to src/data/exercises.json`);
