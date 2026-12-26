import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles, workouts } from "./schema";

/** `ongoing` = used from now on; `once` = one open workout; `retired` = replaced. */
export type ClientWorkoutScope = "ongoing" | "once" | "retired";

/**
 * Workouts that are one client's copy of a Library workout (PER-262). Never
 * delete a row without its workout: the copy would show in the coach's Library.
 * Migration: 20261225120000_client_workout_versions.sql.
 */
export const clientWorkouts = pgTable(
  "client_workouts",
  {
    workoutId: uuid("workout_id")
      .primaryKey()
      .references(() => workouts.id, { onDelete: "cascade" }),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    /** Null once the client's account is deleted. */
    clientId: uuid("client_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    /** Null once the Library workout is deleted. */
    libraryWorkoutId: uuid("library_workout_id").references(() => workouts.id, {
      onDelete: "set null",
    }),
    scope: text("scope").$type<ClientWorkoutScope>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "client_workouts_scope_check",
      sql`${t.scope} IN ('ongoing', 'once', 'retired')`,
    ),
    uniqueIndex("client_workouts_ongoing_uq")
      .on(t.trainerId, t.clientId, t.libraryWorkoutId)
      .where(sql`${t.scope} = 'ongoing'`),
    index("client_workouts_library_idx").on(t.libraryWorkoutId),
    index("client_workouts_client_idx").on(t.clientId),
  ],
);

/** One exercise of a workout's plan, as kept in `workout_revisions`. */
export interface PlannedExercise {
  exerciseId: string;
  sortOrder: number;
  supersetGroup: number | null;
  targetSets: number | null;
  targetRepsMin: number;
  targetRepsMax: number;
  targetDurationSeconds: number | null;
  restSeconds: number | null;
  notes: string | null;
  setTargets: { reps: number; repsMax?: number | null }[] | null;
}

/** A workout's exercises as they were until `replacedAt` (PER-262). */
export const workoutRevisions = pgTable(
  "workout_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    replacedAt: timestamp("replaced_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    exercises: jsonb("exercises").$type<PlannedExercise[]>().notNull(),
  },
  (t) => [index("workout_revisions_workout_idx").on(t.workoutId, t.replacedAt)],
);
