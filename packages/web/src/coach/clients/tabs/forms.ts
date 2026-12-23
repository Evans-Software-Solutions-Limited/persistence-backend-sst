import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver, trimmed, type ServerFieldMap } from "@/lib/form";
import { displayLocale } from "@/lib/locale";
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
  {
    name: "weightKg",
    labelKey: "webCoach:say.weight",
    checkKey: "webCoach:body.check.weight",
    unit: "kg",
    min: 20,
    max: 400,
  },
  {
    name: "bodyFatPercentage",
    labelKey: "webCoach:body.field.bodyFat",
    checkKey: "webCoach:body.check.bodyFat",
    unit: "%",
    min: 1,
    max: 75,
  },
  {
    name: "waistCm",
    labelKey: "webCoach:body.field.waist",
    checkKey: "webCoach:body.check.waist",
    unit: "cm",
    min: 30,
    max: 250,
  },
  {
    name: "chestCm",
    labelKey: "webCoach:body.field.chest",
    checkKey: "webCoach:body.check.chest",
    unit: "cm",
    min: 30,
    max: 250,
  },
  {
    name: "hipsCm",
    labelKey: "webCoach:body.field.hips",
    checkKey: "webCoach:body.check.hips",
    unit: "cm",
    min: 30,
    max: 250,
  },
  {
    name: "leftArmCm",
    labelKey: "webCoach:body.field.leftArm",
    checkKey: "webCoach:body.check.leftArm",
    unit: "cm",
    min: 10,
    max: 100,
  },
  {
    name: "rightArmCm",
    labelKey: "webCoach:body.field.rightArm",
    checkKey: "webCoach:body.check.rightArm",
    unit: "cm",
    min: 10,
    max: 100,
  },
  {
    name: "leftThighCm",
    labelKey: "webCoach:body.field.leftThigh",
    checkKey: "webCoach:body.check.leftThigh",
    unit: "cm",
    min: 20,
    max: 150,
  },
  {
    name: "rightThighCm",
    labelKey: "webCoach:body.field.rightThigh",
    checkKey: "webCoach:body.check.rightThigh",
    unit: "cm",
    min: 20,
    max: 150,
  },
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
      errors[f.name] = t("webCoach:body.enterRange", {
        field: t(f.labelKey),
        min: f.min,
        max: f.max,
        unit: f.unit,
      });
  }
  if (!any)
    errors[only[0]!] =
      only.length === 1
        ? t("webCoach:body.enterWeight")
        : t("webCoach:body.enterOne");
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

export const measurementServerFields =
  (): ServerFieldMap<MeasurementFormValues> =>
    Object.fromEntries(
      MEASUREMENT_FIELDS.map((f) => [
        f.name,
        { field: f.name, message: t(f.checkKey) },
      ]),
    );

// ─── Habits: Add habit (C3.5c) ───────────────────────────────────────────────

export interface HabitFormValues {
  category: string;
  target: string;
}

const habitSchema = Type.Object({
  category: Type.String({
    minLength: 1,
    errorMessage: () => t("webCoach:habits.pick"),
  }),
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
        target: t("webCoach:habits.enterRange", {
          min: choice.min.toLocaleString(displayLocale("en-GB")),
          max: choice.max.toLocaleString(displayLocale("en-GB")),
          unit: t(choice.unitKey),
        }),
      };
    return {};
  },
});

/** The target to save; only for values `habitResolver` has passed. */
export function typedTarget(v: HabitFormValues): number {
  return parse(v.target)!;
}

export const habitServerFields = (): ServerFieldMap<HabitFormValues> => ({
  targetValue: { field: "target", message: t("webCoach:habits.checkTarget") },
});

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
    errorMessage: { StringMinLength: () => t("webCoach:notes.writeFirst") },
  }),
});

export const noteResolver = schemaResolver<NoteFormValues>(noteSchema, {
  prepare: trimmed,
  refine: (v: NoteFormValues) =>
    v.mode === "brief" && v.text.length > BRIEF_MAX
      ? { text: t("webCoach:notes.briefTooLong") }
      : v.mode === "private" && v.text.length > NOTE_MAX
        ? { text: t("webCoach:notes.noteTooLong") }
        : {},
});

export const noteServerFields = (): ServerFieldMap<NoteFormValues> => ({
  content: { field: "text", message: t("webCoach:notes.checkNote") },
  message: { field: "text", message: t("webCoach:notes.checkBrief") },
});
