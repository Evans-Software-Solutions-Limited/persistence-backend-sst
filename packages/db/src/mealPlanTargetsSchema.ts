import { numeric, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { nutritionPlanAssignments, profiles } from "./schema";

// ─── Per-plan targets (PER-205, canvas C3.2a) ────────────────────────────────
// Migration: 20261207120000_meal_plan_assignment_targets.sql. The calorie and
// macro targets a coach sets for one plan they sent to one client ("Targets
// for this plan"). Keyed by the assignment, so the same library plan can
// carry different targets for different clients, and removing the plan from
// the client (or ending coaching) drops them with the assignment. A plan
// with no row is measured against the client's own target.
export const nutritionPlanAssignmentTargets = pgTable(
  "nutrition_plan_assignment_targets",
  {
    assignmentId: uuid("assignment_id")
      .primaryKey()
      .references(() => nutritionPlanAssignments.id, { onDelete: "cascade" }),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    dailyKcal: numeric("daily_kcal").notNull(),
    proteinG: numeric("protein_g").notNull(),
    carbsG: numeric("carbs_g").notNull(),
    fatG: numeric("fat_g").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

export type NutritionPlanAssignmentTarget =
  typeof nutritionPlanAssignmentTargets.$inferSelect;
