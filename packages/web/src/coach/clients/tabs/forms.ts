import { Type } from "@sinclair/typebox";
import { schemaResolver, trimmed, type ServerFieldMap } from "@/lib/form";
import { HABIT_CHOICES } from "./lib";
import type { MeasurementInput } from "./types";
import { parseTypedNumber } from "@/lib/typedNumber";

/**
 * PER-218: the Body, Habits and Notes forms (react-hook-form + TypeBox, like
 * every coach form). Numbers are typed as text and checked here; the API
 * keeps the final say and its 422s land on the fields.
 */

// ─── Body: Log weight / Add measurement (C3.5a) ──────────────────────────────

/** The measurement fields, in the form's order, with sane limits. */
export const MEASUREMENT_FIELDS = [
  { name: "weightKg", label: "Weight", unit: "kg", min: 20, max: 400 },
  { name: "bodyFatPercentage", label: "Body fat", unit: "%", min: 1, max: 75 },
  { name: "waistCm", label: "Waist", unit: "cm", min: 30, max: 250 },
  { name: "chestCm", label: "Chest", unit: "cm", min: 30, max: 250 },
  { name: "hipsCm", label: "Hips", unit: "cm", min: 30, max: 250 },
  { name: "leftArmCm", label: "Left arm", unit: "cm", min: 10, max: 100 },
  { name: "rightArmCm", label: "Right arm", unit: "cm", min: 10, max: 100 },
  { name: "leftThighCm", label: "Left thigh", unit: "cm", min: 20, max: 150 },
  { name: "rightThighCm", label: "Right thigh", unit: "cm", min: 20, max: 150 },
] as const;

export type MeasurementField = (typeof MEASUREMENT_FIELDS)[number]["name"];

export type MeasurementFormValues = Record<MeasurementField, string>;

export const EMPTY_MEASUREMENT: MeasurementFormValues = Object.fromEntries(
  MEASUREMENT_FIELDS.map((f) => [f.name, ""]),
) as MeasurementFormValues;

/** Blank → null; text that isn't a number → NaN, which the checks refuse. */
const parse = (v: string) =>
  v.trim() === "" ? null : (parseTypedNumber(v) ?? Number.NaN);

function checkMeasurement(
  values: MeasurementFormValues,
  only: readonly MeasurementField[],
): Partial<Record<string, string>> {
  const errors: Partial<Record<string, string>> = {};
  let any = false;
  for (const f of MEASUREMENT_FIELDS) {
    if (!only.includes(f.name)) continue;
    const n = parse(values[f.name] ?? "");
    if (n == null) continue;
    any = true;
    if (!Number.isFinite(n) || n < f.min || n > f.max)
      errors[f.name] = `${f.label}: enter ${f.min}–${f.max} ${f.unit}.`;
  }
  if (!any)
    errors[only[0]!] =
      only.length === 1 ? "Enter a weight." : "Enter at least one measurement.";
  return errors;
}

const measurementSchema = Type.Object(
  Object.fromEntries(
    MEASUREMENT_FIELDS.map((f) => [f.name, Type.String()]),
  ) as Record<MeasurementField, ReturnType<typeof Type.String>>,
);

const ALL_FIELDS = MEASUREMENT_FIELDS.map((f) => f.name);

/** "Add measurement": any of the fields, at least one. */
export const measurementResolver = schemaResolver<MeasurementFormValues>(
  measurementSchema,
  {
    prepare: trimmed,
    refine: (v: MeasurementFormValues) => checkMeasurement(v, ALL_FIELDS),
  },
);

/** "Log weight for Sam": the weight alone. */
export const weightResolver = schemaResolver<MeasurementFormValues>(
  measurementSchema,
  {
    prepare: trimmed,
    refine: (v: MeasurementFormValues) => checkMeasurement(v, ["weightKg"]),
  },
);

/** The API body from the filled fields. */
export function measurementInput(v: MeasurementFormValues): MeasurementInput {
  const out: MeasurementInput = {};
  for (const f of MEASUREMENT_FIELDS) {
    const n = parse(v[f.name] ?? "");
    if (n != null) out[f.name] = n;
  }
  return out;
}

export const MEASUREMENT_SERVER_FIELDS: ServerFieldMap<MeasurementFormValues> =
  Object.fromEntries(
    MEASUREMENT_FIELDS.map((f) => [
      f.name,
      { field: f.name, message: `Check the ${f.label.toLowerCase()}.` },
    ]),
  );

// ─── Habits: Add habit (C3.5c) ───────────────────────────────────────────────

export interface HabitFormValues {
  category: string;
  target: string;
}

const habitSchema = Type.Object({
  category: Type.String({ minLength: 1, errorMessage: "Pick a habit." }),
  target: Type.String(),
});

export const habitResolver = schemaResolver<HabitFormValues>(habitSchema, {
  prepare: trimmed,
  refine: (v: HabitFormValues) => {
    const choice = HABIT_CHOICES.find((c) => c.category === v.category);
    if (!choice) return {};
    const n = parse(v.target);
    if (n == null || !Number.isFinite(n) || n < choice.min || n > choice.max)
      return {
        target: `Enter ${choice.min.toLocaleString("en-GB")}–${choice.max.toLocaleString("en-GB")} ${choice.unit}.`,
      };
    return {};
  },
});

/** The target to save; only for values `habitResolver` has passed. */
export function typedTarget(v: HabitFormValues): number {
  return parse(v.target)!;
}

export const HABIT_SERVER_FIELDS: ServerFieldMap<HabitFormValues> = {
  targetValue: { field: "target", message: "Check the target." },
};

// ─── Notes: New note (C3.8a) ─────────────────────────────────────────────────

/** The API caps a brief at 500 characters (`CLIENT_BRIEF_MAX_LENGTH`). */
export const BRIEF_MAX = 500;
/** A private note's length the form allows. */
export const NOTE_MAX = 4000;

export type NoteMode = "private" | "brief";

export interface NoteFormValues {
  mode: NoteMode;
  text: string;
}

const noteSchema = Type.Object({
  mode: Type.Union([Type.Literal("private"), Type.Literal("brief")]),
  text: Type.String({
    minLength: 1,
    errorMessage: { StringMinLength: "Write something first." },
  }),
});

export const noteResolver = schemaResolver<NoteFormValues>(noteSchema, {
  prepare: trimmed,
  refine: (v: NoteFormValues) =>
    v.mode === "brief" && v.text.length > BRIEF_MAX
      ? { text: "Keep a brief under 500 characters." }
      : v.mode === "private" && v.text.length > NOTE_MAX
        ? { text: "Keep a note under 4,000 characters." }
        : {},
});

export const NOTE_SERVER_FIELDS: ServerFieldMap<NoteFormValues> = {
  content: { field: "text", message: "Check the note." },
  message: { field: "text", message: "Check the brief." },
};
