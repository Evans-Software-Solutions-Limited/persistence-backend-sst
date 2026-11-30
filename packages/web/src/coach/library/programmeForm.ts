import { PROGRAM_LIMITS } from "@persistence/form-limits";
import { Type } from "@sinclair/typebox";
import { schemaResolver, type ServerFieldMap } from "@/lib/form";
import type { ProgramDetail, ProgramInput } from "./types";

/**
 * The programme builder (C12c) on react-hook-form with TypeBox (PER-152).
 * Limits are the shared `PROGRAM_LIMITS` the API's programme routes use; the
 * server keeps the final say and its 422s map onto the same fields (S8).
 */

const L = PROGRAM_LIMITS;

export const NAME_MESSAGE = "Give the programme a name.";
export const NAME_LONG_MESSAGE = `Keep the name under ${L.nameMax} characters.`;
export const DESCRIPTION_MESSAGE = `Keep the description under ${L.descriptionMax.toLocaleString("en-GB")} characters.`;
export const WEEKS_MESSAGE = `Between ${L.minWeeks} and ${L.maxWeeks} weeks.`;
export const DAYS_MESSAGE = `Between ${L.minDaysPerWeek} and ${L.maxDaysPerWeek} days.`;
export const WORKOUTS_MESSAGE =
  "Add at least one workout to assign this programme.";
export const WORKOUTS_MAX_MESSAGE = `A programme holds up to ${L.maxWorkouts} workouts.`;
export const INVALID_WORKOUTS_MESSAGE =
  "One of these workouts isn't yours any more. Remove it and save.";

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
      StringMinLength: NAME_MESSAGE,
      StringMaxLength: NAME_LONG_MESSAGE,
    },
  }),
  description: Type.String({
    maxLength: L.descriptionMax,
    errorMessage: DESCRIPTION_MESSAGE,
  }),
  duration: Type.Union([Type.Literal("fixed"), Type.Literal("ongoing")]),
  weeks: Type.Integer({
    minimum: L.minWeeks,
    maximum: L.maxWeeks,
    errorMessage: WEEKS_MESSAGE,
  }),
  daysPerWeek: Type.Integer({
    minimum: L.minDaysPerWeek,
    maximum: L.maxDaysPerWeek,
    errorMessage: DAYS_MESSAGE,
  }),
  workouts: Type.Array(
    Type.Object({ key: Type.String(), workoutId: Type.String() }),
    {
      minItems: 1,
      maxItems: L.maxWorkouts,
      errorMessage: {
        ArrayMinItems: WORKOUTS_MESSAGE,
        ArrayMaxItems: WORKOUTS_MAX_MESSAGE,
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
export const PROGRAMME_SERVER_FIELDS: ServerFieldMap<ProgrammeValues> = {
  name: { field: "name", message: NAME_MESSAGE },
  description: { field: "description", message: DESCRIPTION_MESSAGE },
  durationWeeks: { field: "weeks", message: WEEKS_MESSAGE },
  daysPerWeek: { field: "daysPerWeek", message: DAYS_MESSAGE },
  workoutIds: { field: "workouts", message: WORKOUTS_MAX_MESSAGE },
};

/** The route's own refusals → a field. */
export const PROGRAMME_SERVER_CODES: Record<
  string,
  { field: keyof ProgrammeValues; message: string }
> = {
  invalid_workouts: { field: "workouts", message: INVALID_WORKOUTS_MESSAGE },
};
