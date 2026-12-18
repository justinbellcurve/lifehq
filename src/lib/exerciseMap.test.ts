// Free Exercise DB → our muscle groups, equipment and record types; the library's filters and the
// exercise of the day. Run: npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  dailyGroup,
  dailyPick,
  EQUIPMENT_MAP,
  equipmentLabel,
  equipmentOf,
  filterExercises,
  mainMuscle,
  MUSCLE_GROUPS,
  MUSCLE_MAP,
  recordKindOf,
  toExercise,
  type RawExercise,
} from "./exerciseMap.ts";

const raw = (o: Partial<RawExercise> & { id: string }): RawExercise => ({
  name: o.id.replace(/_/g, " "),
  level: "beginner",
  category: "strength",
  primary: [],
  secondary: [],
  steps: ["Step one.", "Step two."],
  ...o,
});

const press = toExercise(raw({ id: "Flat_Bench_Press", equipment: "barbell", force: "push", primary: ["chest"], secondary: ["shoulders", "triceps"] }));
const curl = toExercise(raw({ id: "Cable_Curl", equipment: "cable", force: "pull", primary: ["biceps"], secondary: ["forearms"] }));
const plank = toExercise(raw({ id: "Plank", equipment: "body only", force: "static", primary: ["abdominals"] }));
const pushUp = toExercise(raw({ id: "Push_Up", equipment: "body only", force: "push", primary: ["chest"], secondary: ["triceps", "shoulders"] }));
const row = toExercise(raw({ id: "Seated_Row", equipment: "machine", force: "pull", primary: ["middle back", "lats"], secondary: ["biceps"] }));
const run = toExercise(raw({ id: "Easy_Jog", category: "cardio", equipment: "other", primary: ["quadriceps"], secondary: ["hamstrings", "calves"] }));
const snatch = toExercise(raw({ id: "Power_Lift", level: "expert", category: "olympic weightlifting", equipment: "barbell", primary: ["hamstrings"] }));
const stretch = toExercise(raw({ id: "Hip_Opener", category: "stretching", equipment: "foam roll", primary: ["adductors"] }));
const all = [press, curl, plank, pushUp, row, run, snatch, stretch];

describe("muscle groups", () => {
  it("maps the source's names into the simple groups", () => {
    assert.deepEqual(row.primary, ["Back"]); // middle back and lats, once
    assert.deepEqual(press.secondary, ["Shoulders", "Triceps"]);
    assert.deepEqual(plank.primary, ["Core"]);
    assert.equal(MUSCLE_MAP.traps, "Back");
    assert.equal(MUSCLE_MAP["lower back"], "Core");
    assert.equal(MUSCLE_MAP.abductors, "Glutes");
    assert.equal(MUSCLE_MAP.adductors, "Quads");
    assert.equal(MUSCLE_MAP.neck, "Shoulders");
  });
  it("leaves a part out of secondary when it's already primary, and drops unknown names", () => {
    const e = toExercise(raw({ id: "X", primary: ["lats"], secondary: ["traps", "biceps", "wings"] }));
    assert.deepEqual(e.secondary, ["Biceps"]);
  });
  it("tags whole-body categories and 3+ primary parts as Full body", () => {
    assert.ok(run.groups.includes("Full body"));
    assert.ok(snatch.groups.includes("Full body"));
    assert.ok(!press.groups.includes("Full body"));
    const big = toExercise(raw({ id: "Big", primary: ["quadriceps", "glutes", "lower back"] }));
    assert.ok(big.groups.includes("Full body"));
  });
  it("covers every muscle and equipment name in the bundled data", () => {
    const data = JSON.parse(readFileSync(new URL("../data/exercises.json", import.meta.url), "utf8")) as { exercises: RawExercise[]; licence: string };
    assert.match(data.licence, /Unlicense/);
    assert.ok(data.exercises.length > 800);
    for (const e of data.exercises) {
      for (const m of [...e.primary, ...e.secondary]) assert.ok(MUSCLE_MAP[m], `unmapped muscle ${m}`);
      if (e.equipment) assert.ok(e.equipment in EQUIPMENT_MAP, `unmapped equipment ${e.equipment}`);
      assert.ok(!("images" in e), "images are left out");
    }
    // Every group has exercises.
    const list = data.exercises.map(toExercise);
    for (const g of MUSCLE_GROUPS) assert.ok(list.some((e) => e.groups.includes(g)), `no exercises for ${g}`);
  });
});

describe("equipment", () => {
  it("maps dumbbells, barbells and kettlebells to Free weights", () => {
    for (const k of ["dumbbell", "barbell", "kettlebells", "e-z curl bar"]) assert.deepEqual(equipmentOf(k, "Curl"), ["Free weights"]);
    assert.deepEqual(equipmentOf("machine", "Leg press"), ["Machine"]);
    assert.deepEqual(equipmentOf("bands", "Pull apart"), ["Bands"]);
    assert.deepEqual(equipmentOf("body only", "Squat"), ["No equipment"]);
  });
  it("adds Bench from the name, and a bodyweight bench exercise isn't No equipment", () => {
    assert.deepEqual(press.equipment, ["Free weights", "Bench"]);
    assert.deepEqual(equipmentOf("dumbbell", "Incline Dumbbell Press"), ["Free weights", "Bench"]);
    assert.deepEqual(equipmentOf("body only", "Bench Dips"), ["Bench"]);
  });
  it("shows the source's own word when there's no chip for it", () => {
    assert.deepEqual(stretch.equipment, []);
    assert.equal(equipmentLabel(stretch), "Foam roll");
    assert.equal(equipmentLabel(press), "Free weights, Bench");
    assert.equal(mainMuscle(press), "Chest");
  });
});

describe("record type from the data", () => {
  it("times cardio, stretches and holds; counts reps with no equipment; else weight", () => {
    assert.equal(plank.kind, "time");
    assert.equal(run.kind, "time");
    assert.equal(stretch.kind, "time");
    assert.equal(pushUp.kind, "reps");
    assert.equal(press.kind, "weight");
    assert.equal(recordKindOf("strength", "pull", undefined), "reps");
  });
});

describe("library filters", () => {
  it("combines muscle and equipment", () => {
    assert.deepEqual(filterExercises(all, { group: "Chest" }).map((e) => e.id), ["Flat_Bench_Press", "Push_Up"]);
    assert.deepEqual(filterExercises(all, { group: "Chest", equipment: "No equipment" }).map((e) => e.id), ["Push_Up"]);
    assert.deepEqual(filterExercises(all, { group: "Chest", equipment: "Cable" }), []);
    assert.deepEqual(filterExercises(all, { equipment: "Bench" }).map((e) => e.id), ["Flat_Bench_Press"]);
  });
  it("matches primary muscles only, not secondary", () => {
    assert.ok(!filterExercises(all, { group: "Triceps" }).some((e) => e.id === "Flat_Bench_Press"));
  });
  it("searches every word, accents and case ignored", () => {
    assert.deepEqual(filterExercises(all, { query: "bench PRESS" }).map((e) => e.id), ["Flat_Bench_Press"]);
    assert.deepEqual(filterExercises(all, { query: "préss flat" }).map((e) => e.id), ["Flat_Bench_Press"]);
    assert.deepEqual(filterExercises(all, { query: "press curl" }), []);
  });
  it("narrows to saved and to exercises with PRs, together with the rest", () => {
    const saved = new Set(["Plank", "Cable_Curl"]);
    const mine = new Set(["Cable_Curl", "Push_Up"]);
    assert.deepEqual(filterExercises(all, { saved }).map((e) => e.id), ["Cable_Curl", "Plank"]);
    assert.deepEqual(filterExercises(all, { saved, mine }).map((e) => e.id), ["Cable_Curl"]);
    assert.deepEqual(filterExercises(all, { mine, group: "Chest" }).map((e) => e.id), ["Push_Up"]);
  });
});

describe("exercise of the day", () => {
  const data = JSON.parse(readFileSync(new URL("../data/exercises.json", import.meta.url), "utf8")) as { exercises: RawExercise[] };
  const list = data.exercises.map(toExercise);
  it("is the same all day and changes the next", () => {
    const a = dailyPick(list, "2026-12-17");
    assert.equal(dailyPick(list, "2026-12-17")?.id, a?.id);
    assert.notEqual(dailyPick(list, "2026-12-18")?.id, a?.id);
  });
  it("rotates through all 12 muscle groups over 12 days", () => {
    const groups = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const date = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
      const g = dailyGroup(date);
      groups.add(g);
      const pick = dailyPick(list, date)!;
      assert.ok(pick.groups.includes(g), `${date}: ${pick.name} isn't ${g}`);
      assert.notEqual(pick.level, "expert");
    }
    assert.equal(groups.size, 12);
  });
  it("skips a group with nothing to pick, and is null with no exercises", () => {
    const date = "2026-12-17";
    const pick = dailyPick([press], date);
    assert.equal(pick?.id, "Flat_Bench_Press");
    assert.equal(dailyPick([], date), null);
  });
});
