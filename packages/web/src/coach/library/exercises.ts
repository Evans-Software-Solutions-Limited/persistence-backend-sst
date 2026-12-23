import { t } from "@persistence/i18n";
import type { LibraryExercise, ReferenceItem } from "./types";

/**
 * Add exercises (C12g): the muscle filter and each row's "Chest · Barbell".
 * The exercise library stores muscles and equipment as ids; the reference
 * lists name them.
 */

export const MUSCLE_CHIPS = [
  "All",
  "Chest",
  "Back",
  "Legs",
  "Shoulders",
  "Arms",
  "Core",
] as const;
export type MuscleChip = (typeof MUSCLE_CHIPS)[number];

/** The chip's words. The chip itself stays English: it picks the muscles. */
const CHIP_KEY = {
  All: "webCoachTools:exercises.chipAll",
  Chest: "webCoachTools:exercises.chipChest",
  Back: "webCoachTools:exercises.chipBack",
  Legs: "webCoachTools:exercises.chipLegs",
  Shoulders: "webCoachTools:exercises.chipShoulders",
  Arms: "webCoachTools:exercises.chipArms",
  Core: "webCoachTools:exercises.chipCore",
} as const satisfies Record<MuscleChip, string>;

export const chipLabel = (chip: MuscleChip) => t(CHIP_KEY[chip]);

/** Which muscle groups each chip covers (by the reference list's names). */
const CHIP_GROUPS: Record<Exclude<MuscleChip, "All">, readonly string[]> = {
  Chest: ["chest"],
  Back: ["back", "lats", "lower back", "traps"],
  Legs: ["quadriceps", "hamstrings", "glutes", "calves", "hip flexors"],
  Shoulders: ["shoulders"],
  Arms: ["biceps", "triceps", "forearms"],
  Core: ["abs", "obliques"],
};

export function muscleIdsFor(
  chip: MuscleChip,
  groups: readonly ReferenceItem[] | undefined,
): string[] {
  if (chip === "All" || !groups) return [];
  const names = new Set(CHIP_GROUPS[chip]);
  return groups
    .filter((g) => names.has(g.name.trim().toLowerCase()))
    .map((g) => g.id);
}

/** "Chest, triceps · Bodyweight". */
export function exerciseDetail(
  ex: LibraryExercise,
  muscles: ReadonlyMap<string, string>,
  equipment: ReadonlyMap<string, string>,
): string {
  const names = (ex.primaryMuscles ?? [])
    .map((id) => muscles.get(id))
    .filter((n): n is string => !!n)
    .map((n, i) => (i === 0 ? n : n.toLowerCase()));
  const kit = (ex.equipmentRequired ?? [])
    .map((id) => equipment.get(id))
    .filter((n): n is string => !!n);
  const parts = [
    names.join(", "),
    kit[0] ?? (names.length ? t("webCoachTools:exercises.bodyweight") : ""),
  ];
  return parts.filter(Boolean).join(" · ");
}

export function nameMap(list: readonly ReferenceItem[] | undefined) {
  return new Map((list ?? []).map((r) => [r.id, r.name]));
}
