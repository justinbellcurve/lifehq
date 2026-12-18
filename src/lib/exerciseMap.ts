/*
 * Free Exercise DB's muscle and equipment names → the Fitness widget's simple groups, and what kind
 * of record an exercise logs. Pure, no imports (tested in exerciseMap.test.ts). The data itself is
 * src/data/exercises.json (public domain, built by scripts/build-exercises.mjs).
 */

export const MUSCLE_GROUPS = [
  "Chest",
  "Back",
  "Shoulders",
  "Biceps",
  "Triceps",
  "Forearms",
  "Core",
  "Glutes",
  "Quads",
  "Hamstrings",
  "Calves",
  "Full body",
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];
/** The groups a body map can draw (Full body is a tag, not a place). */
export type BodyPart = Exclude<MuscleGroup, "Full body">;

export const EQUIPMENT = ["Machine", "Cable", "Free weights", "Bench", "Bands", "No equipment"] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export type RecordKind = "weight" | "reps" | "time";
export const RECORD_KINDS: RecordKind[] = ["weight", "reps", "time"];
export const RECORD_KIND_LABELS: Record<RecordKind, string> = { weight: "Weight and reps", reps: "Reps only", time: "Time" };

export type Level = "beginner" | "intermediate" | "expert";
export const LEVEL_LABELS: Record<Level, string> = { beginner: "Beginner", intermediate: "Intermediate", expert: "Expert" };

/** Every muscle name the source uses (Dec 2026, v1.1.0). An unknown one is ignored. */
export const MUSCLE_MAP: Record<string, BodyPart> = {
  chest: "Chest",
  lats: "Back",
  "middle back": "Back",
  traps: "Back",
  shoulders: "Shoulders",
  neck: "Shoulders",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  abdominals: "Core",
  "lower back": "Core",
  glutes: "Glutes",
  abductors: "Glutes",
  quadriceps: "Quads",
  adductors: "Quads",
  hamstrings: "Hamstrings",
  calves: "Calves",
};

/** The source's equipment → ours. Foam roll, exercise ball and "other" have no chip of their own. */
export const EQUIPMENT_MAP: Record<string, Equipment | null> = {
  machine: "Machine",
  cable: "Cable",
  dumbbell: "Free weights",
  barbell: "Free weights",
  kettlebells: "Free weights",
  "e-z curl bar": "Free weights",
  "medicine ball": "Free weights",
  bands: "Bands",
  "body only": "No equipment",
  "foam roll": null,
  "exercise ball": null,
  other: null,
};

/** Categories that work the whole body whatever muscles are listed. */
const FULL_BODY_CATEGORIES = new Set(["cardio", "plyometrics", "olympic weightlifting", "strongman"]);
/** The source has no bench: a name with one of these words uses a bench. */
const BENCH_WORDS = /\b(bench|incline|decline)\b/i;

/** One exercise as stored in src/data/exercises.json. */
export interface RawExercise {
  id: string;
  name: string;
  level: string;
  category: string;
  force?: string;
  equipment?: string;
  primary: string[];
  secondary: string[];
  steps: string[];
}

export interface Exercise {
  id: string;
  name: string;
  level: Level;
  category: string;
  /** The source's own equipment name ("dumbbell"), for the detail line. */
  equipmentName: string | null;
  /** Primary body parts, in the source's order (the first is the "main muscle"). */
  primary: BodyPart[];
  /** Secondary body parts not already primary. */
  secondary: BodyPart[];
  /** What the muscle filter matches: the primary parts, plus "Full body" when it applies. */
  groups: MuscleGroup[];
  equipment: Equipment[];
  /** The record type its data suggests (people can change it per exercise). */
  kind: RecordKind;
  steps: string[];
}

const uniq = <T,>(xs: T[]) => [...new Set(xs)];

/** Muscle names → body parts, unknown names dropped, each part once. */
export const bodyParts = (muscles: string[]): BodyPart[] => uniq(muscles.map((m) => MUSCLE_MAP[m.toLowerCase()]).filter((p): p is BodyPart => !!p));

/** The muscle filter's groups: primary parts, plus Full body for whole-body categories or 3+ primary parts. */
export function muscleGroups(category: string, primary: BodyPart[]): MuscleGroup[] {
  const full = FULL_BODY_CATEGORIES.has(category) || primary.length >= 3;
  return full ? [...primary, "Full body"] : primary;
}

/** Equipment chips: the source's equipment mapped, plus Bench when the name says so. */
export function equipmentOf(equipment: string | undefined, name: string): Equipment[] {
  const out: Equipment[] = [];
  const mapped = equipment ? EQUIPMENT_MAP[equipment.toLowerCase()] : undefined;
  if (mapped) out.push(mapped);
  if (BENCH_WORDS.test(name)) {
    out.push("Bench");
    // A bench exercise with nothing else listed isn't "No equipment".
    if (mapped === "No equipment") out.splice(out.indexOf("No equipment"), 1);
  }
  return out;
}

/** Timed for cardio, stretches and holds (planks); reps only with no equipment; else weight and reps. */
export function recordKindOf(category: string, force: string | undefined, equipment: string | undefined): RecordKind {
  if (category === "cardio" || category === "stretching" || force === "static") return "time";
  if (!equipment || equipment === "body only") return "reps";
  return "weight";
}

const LEVELS: Level[] = ["beginner", "intermediate", "expert"];

export function toExercise(r: RawExercise): Exercise {
  const primary = bodyParts(r.primary);
  const secondary = bodyParts(r.secondary).filter((p) => !primary.includes(p));
  return {
    id: r.id,
    name: r.name,
    level: LEVELS.includes(r.level as Level) ? (r.level as Level) : "beginner",
    category: r.category,
    equipmentName: r.equipment ?? null,
    primary,
    secondary,
    groups: muscleGroups(r.category, primary),
    equipment: equipmentOf(r.equipment, r.name),
    kind: recordKindOf(r.category, r.force, r.equipment),
    steps: r.steps,
  };
}

/** The main muscle for a list row ("Full body" when it has no listed part). */
export const mainMuscle = (e: Exercise): string => e.primary[0] ?? (e.groups.includes("Full body") ? "Full body" : "Other");

/** The equipment for a list row: our group, else the source's own word ("Foam roll"). */
export function equipmentLabel(e: Exercise): string {
  if (e.equipment.length) return e.equipment.join(", ");
  return e.equipmentName ? e.equipmentName[0].toUpperCase() + e.equipmentName.slice(1) : "No equipment";
}

// ---------- the library's filters ----------

export interface ExerciseFilter {
  group?: MuscleGroup | null;
  equipment?: Equipment | null;
  query?: string;
  /** Only these ids (Saved, My PRs); both given = in both. */
  saved?: ReadonlySet<string> | null;
  mine?: ReadonlySet<string> | null;
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Filters combine (AND); search matches every word of the query in the name, accents and case ignored. */
export function filterExercises(list: Exercise[], f: ExerciseFilter): Exercise[] {
  const words = fold(f.query ?? "").split(/[^a-z0-9]+/).filter(Boolean);
  return list.filter((e) => {
    if (f.group && !e.groups.includes(f.group)) return false;
    if (f.equipment && !e.equipment.includes(f.equipment)) return false;
    if (f.saved && !f.saved.has(e.id)) return false;
    if (f.mine && !f.mine.has(e.id)) return false;
    if (words.length) {
      const name = fold(e.name);
      if (!words.every((w) => name.includes(w))) return false;
    }
    return true;
  });
}

// ---------- exercise of the day ----------

const DAY_MS = 86_400_000;
/** Days since 1970-01-01 for a "YYYY-MM-DD" date. */
const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
/** A small stable hash (FNV-1a), so a day's pick never changes on reload. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/**
 * One exercise for the date: the muscle group rotates day by day through all 12, and within the group
 * a stable pick among beginner and intermediate strength exercises. A group with none is skipped.
 */
export function dailyPick(list: Exercise[], date: string): Exercise | null {
  const n = dayNumber(date);
  for (let step = 0; step < MUSCLE_GROUPS.length; step++) {
    const group = MUSCLE_GROUPS[(((n + step) % MUSCLE_GROUPS.length) + MUSCLE_GROUPS.length) % MUSCLE_GROUPS.length];
    const pool = list.filter((e) => e.groups.includes(group) && e.level !== "expert" && (group === "Full body" || e.category === "strength"));
    if (pool.length) return [...pool].sort((a, b) => a.id.localeCompare(b.id))[hash(`${date}|${group}`) % pool.length];
  }
  return null;
}

/** Which group a date's pick is from (same rotation as dailyPick, ignoring empty groups). */
export const dailyGroup = (date: string): MuscleGroup => MUSCLE_GROUPS[((dayNumber(date) % MUSCLE_GROUPS.length) + MUSCLE_GROUPS.length) % MUSCLE_GROUPS.length];
