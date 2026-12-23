import { PROGRAM_LIMITS } from "@persistence/form-limits";
import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver, type ServerFieldMap } from "@/lib/form";
import { displayLocale } from "@/lib/locale";
import type { ProgramDetail, ProgramInput } from "./types";

/**
 * The programme builder (C12c) on react-hook-form with TypeBox (PER-152).
 * Limits are the shared `PROGRAM_LIMITS` the API's programme routes use; the
 * server keeps the final say and its 422s map onto the same fields (S8).
 */

const L = PROGRAM_LIMITS;

// Called when a message is shown, so it is in the language in use then.
export const nameMessage = () =>
  t("webCoachTools:programmeBuilder.nameRequired");
export const nameLongMessage = () =>
  t("webCoachTools:programmeBuilder.nameLong", { max: L.nameMax });
export const descriptionMessage = () =>
  t("webCoachTools:programmeBuilder.descriptionLong", {
    max: L.descriptionMax.toLocaleString(displayLocale("en-GB")),
  });
export const weeksMessage = () =>
  t("webCoachTools:programmeBuilder.weeksRange", {
    min: L.minWeeks,
    max: L.maxWeeks,
  });
export const daysMessage = () =>
  t("webCoachTools:programmeBuilder.daysRange", {
    min: L.minDaysPerWeek,
    max: L.maxDaysPerWeek,
  });
export const workoutsMessage = () =>
  t("webCoachTools:programmeBuilder.workoutsRequired");
export const workoutsMaxMessage = () =>
  t("webCoachTools:programmeBuilder.workoutsMax", { max: L.maxWorkouts });
export const invalidWorkoutsMessage = () =>
  t("webCoachTools:programmeBuilder.invalidWorkouts");

export interface ProgrammeEntry {
  /** Stable key for the list (the same workout can appear twice). */
  key: string;
  workoutId: string;
}

export interface ProgrammeValues {
  name: string;
  description: string;
  duration: "fixed" | "ongoing";
  weeks: number;
  daysPerWeek: number;
  workouts: ProgrammeEntry[];
}

export const programmeSchema = Type.Object({
  name: Type.String({
    minLength: 1,
    maxLength: L.nameMax,
    errorMessage: {
      StringMinLength: nameMessage,
      StringMaxLength: nameLongMessage,
    },
  }),
  description: Type.String({
    maxLength: L.descriptionMax,
    errorMessage: descriptionMessage,
  }),
  duration: Type.Union([Type.Literal("fixed"), Type.Literal("ongoing")]),
  weeks: Type.Integer({
    minimum: L.minWeeks,
    maximum: L.maxWeeks,
    errorMessage: weeksMessage,
  }),
  daysPerWeek: Type.Integer({
    minimum: L.minDaysPerWeek,
    maximum: L.maxDaysPerWeek,
    errorMessage: daysMessage,
  }),
  workouts: Type.Array(
    Type.Object({ key: Type.String(), workoutId: Type.String() }),
    {
      minItems: 1,
      maxItems: L.maxWorkouts,
      errorMessage: {
        ArrayMinItems: workoutsMessage,
        ArrayMaxItems: workoutsMaxMessage,
      },
    },
  ),
});

/** Trimmed text, as the server stores it; weeks unchecked when ongoing. */
export function prepareProgramme(v: ProgrammeValues): ProgrammeValues {
  return {
    ...v,
    name: v.name.trim(),
    description: v.description.trim(),
    weeks: v.duration === "ongoing" ? L.minWeeks : v.weeks,
  };
}

export const programmeResolver = schemaResolver<ProgrammeValues>(
  programmeSchema,
  { prepare: prepareProgramme },
);

let keySeq = 0;
export const entryKey = () => `pw-${Date.now().toString(36)}-${keySeq++}`;

export function emptyProgramme(): ProgrammeValues {
  return {
    name: "",
    description: "",
    duration: "fixed",
    weeks: 8,
    daysPerWeek: 3,
    workouts: [],
  };
}

export function programmeValues(d: ProgramDetail): ProgrammeValues {
  return {
    name: d.name,
    description: d.description ?? "",
    duration: d.durationWeeks === null ? "ongoing" : "fixed",
    weeks: d.durationWeeks ?? 8,
    daysPerWeek: d.daysPerWeek,
    workouts: [...d.workouts]
      .sort((a, b) => a.position - b.position)
      .map((w) => ({ key: w.id, workoutId: w.workoutId })),
  };
}

export function toProgramInput(v: ProgrammeValues): ProgramInput {
  const p = prepareProgramme(v);
  return {
    name: p.name,
    description: p.description || null,
    durationWeeks: p.duration === "ongoing" ? null : p.weeks,
    daysPerWeek: p.daysPerWeek,
    workoutIds: p.workouts.map((w) => w.workoutId),
  };
}

/** Same programme as saved? (Cancel asks before dropping changes, S13.) */
export function sameProgramme(a: ProgrammeValues, b: ProgrammeValues) {
  return (
    JSON.stringify(toProgramInput(a)) === JSON.stringify(toProgramInput(b))
  );
}

/** Move one workout in the order (drag, or the arrow keys). */
export function moveEntry<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list;
  const target = Math.max(0, Math.min(list.length - 1, to));
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item!);
  return next;
}

/** Elysia's 422 schema check (`validation[].path`) → the builder's fields. */
export const programmeServerFields = (): ServerFieldMap<ProgrammeValues> => ({
  name: { field: "name", message: nameMessage() },
  description: { field: "description", message: descriptionMessage() },
  durationWeeks: { field: "weeks", message: weeksMessage() },
  daysPerWeek: { field: "daysPerWeek", message: daysMessage() },
  workoutIds: { field: "workouts", message: workoutsMaxMessage() },
});

/** The route's own refusals → a field. */
export const programmeServerCodes = (): Record<
  string,
  { field: keyof ProgrammeValues; message: string }
> => ({
  invalid_workouts: { field: "workouts", message: invalidWorkoutsMessage() },
});
