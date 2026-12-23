import { eq } from "drizzle-orm";
import {
  coachForms,
  coachFormVersions,
  coachResources,
  notifications,
  nutritionPlanAssignments,
  nutritionPlanMeals,
  nutritionPlans,
  type TranslatedEntity,
  workoutExercises,
  workoutPrograms,
  workouts,
} from "@persistence/db";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import { briefAuthor } from "./briefAuthor";
import { formTexts } from "./formTexts";

export interface Originals {
  /** The coach who wrote them. */
  authorId: string | null;
  /** Set when only one client may ever read them. */
  onlyFor?: string;
  texts: (string | null)[];
}

/** A query that can lock the rows it reads, as every Drizzle select can. */
interface Lockable<T> extends PromiseLike<T> {
  for(strength: "share", config: { noWait: true }): PromiseLike<T>;
}

/**
 * The words the worker may translate, read fresh from their own table. This is
 * the whole list of what is covered: anything not here is never sent.
 *
 * With `hold`, the rows can't be edited or deleted until the transaction ends,
 * so the trigger that removes old translations always sees the ones it saves.
 * It never waits: if someone is saving right now this throws, and the job is
 * retried. Waiting while holding other rows could deadlock and fail THEIR save.
 */
export async function loadOriginals(
  db: DbOrTx,
  entity: TranslatedEntity,
  id: string,
  { hold = false } = {},
): Promise<Originals | null> {
  const read = <T>(query: Lockable<T>): PromiseLike<T> =>
    hold ? query.for("share", { noWait: true }) : query;
  switch (entity) {
    case "workout": {
      const [w] = await read(
        db
          .select({
            authorId: workouts.createdBy,
            name: workouts.name,
            description: workouts.description,
          })
          .from(workouts)
          .where(eq(workouts.id, id)),
      );
      if (!w) return null;
      const rows = await read(
        db
          .select({ notes: workoutExercises.notes })
          .from(workoutExercises)
          .where(eq(workoutExercises.workoutId, id)),
      );
      return {
        authorId: w.authorId,
        texts: [w.name, w.description, ...rows.map((r) => r.notes)],
      };
    }
    case "workout_program": {
      const [p] = await read(
        db
          .select({
            authorId: workoutPrograms.createdBy,
            name: workoutPrograms.name,
            description: workoutPrograms.description,
          })
          .from(workoutPrograms)
          .where(eq(workoutPrograms.id, id)),
      );
      return p
        ? { authorId: p.authorId, texts: [p.name, p.description] }
        : null;
    }
    case "coach_form": {
      const [f] = await read(
        db
          .select({
            authorId: coachForms.trainerId,
            title: coachForms.title,
            description: coachForms.description,
          })
          .from(coachForms)
          .where(eq(coachForms.id, id)),
      );
      return f
        ? { authorId: f.authorId, texts: [f.title, f.description] }
        : null;
    }
    case "coach_form_version": {
      const [v] = await read(
        db
          .select({
            formId: coachFormVersions.formId,
            questions: coachFormVersions.questions,
          })
          .from(coachFormVersions)
          .where(eq(coachFormVersions.id, id)),
      );
      if (!v) return null;
      const [f] = await db
        .select({ authorId: coachForms.trainerId })
        .from(coachForms)
        .where(eq(coachForms.id, v.formId));
      return { authorId: f?.authorId ?? null, texts: formTexts(v.questions) };
    }
    case "nutrition_plan": {
      const [p] = await read(
        db
          .select({
            authorId: nutritionPlans.ownerId,
            name: nutritionPlans.name,
            notes: nutritionPlans.notes,
          })
          .from(nutritionPlans)
          .where(eq(nutritionPlans.id, id)),
      );
      if (!p) return null;
      const meals = await read(
        db
          .select({ name: nutritionPlanMeals.name })
          .from(nutritionPlanMeals)
          .where(eq(nutritionPlanMeals.planId, id)),
      );
      return {
        authorId: p.authorId,
        texts: [p.name, p.notes, ...meals.map((m) => m.name)],
      };
    }
    case "nutrition_plan_assignment": {
      const [a] = await read(
        db
          .select({
            authorId: nutritionPlanAssignments.trainerId,
            onlyFor: nutritionPlanAssignments.clientId,
            note: nutritionPlanAssignments.note,
          })
          .from(nutritionPlanAssignments)
          .where(eq(nutritionPlanAssignments.id, id)),
      );
      return a
        ? { authorId: a.authorId, onlyFor: a.onlyFor, texts: [a.note] }
        : null;
    }
    case "coach_resource": {
      const [r] = await read(
        db
          .select({
            authorId: coachResources.trainerId,
            title: coachResources.title,
          })
          .from(coachResources)
          .where(eq(coachResources.id, id)),
      );
      return r ? { authorId: r.authorId, texts: [r.title] } : null;
    }
    case "notification": {
      const [n] = await read(
        db
          .select({
            type: notifications.type,
            onlyFor: notifications.userId,
            message: notifications.message,
            data: notifications.data,
          })
          .from(notifications)
          .where(eq(notifications.id, id)),
      );
      if (n?.type !== "coach_brief") return null;
      return {
        authorId: briefAuthor(n),
        onlyFor: n.onlyFor,
        texts: [n.message],
      };
    }
    default:
      return null;
  }
}
