import { and, eq, isNull, sql } from "drizzle-orm";
import {
  coachEvents,
  coachFormRequests,
  coachFormResponses,
  coachForms,
  coachFormVersions,
  coachResources,
  notifications,
  nutritionPlanAssignments,
  nutritionPlanMeals,
  nutritionPlans,
  profiles,
  ptClientRelationships,
  type TranslatedEntity,
  workoutExercises,
  workoutPrograms,
  workouts,
  workoutSessions,
} from "@persistence/db";
import { sharingForRelationship } from "../relationships/sharingAreas";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import { briefAuthor } from "./briefAuthor";
import { formTexts, typedAnswers } from "./formTexts";

export interface Originals {
  /** The coach who wrote them, or the client for `byClient`. */
  authorId: string | null;
  /** A client's words, for the one coach in `onlyFor`. */
  byClient?: true;
  /** Set when only one person may ever read them. */
  onlyFor?: string;
  texts: (string | null)[];
}

/** A query that can lock the rows it reads, as every Drizzle select can. */
interface Lockable<T> extends PromiseLike<T> {
  for(strength: "share", config: { noWait: true }): PromiseLike<T>;
}

/**
 * A coach's notification keeps a copy of the workout's note. Once the client
 * deletes the workout or changes the note, the leftover copy isn't translated.
 * Nor is the note on a workout their coach logged: that is the coach's own.
 */
export const noteStillStands = and(
  eq(coachEvents.kind, "workout_completed"),
  eq(workoutSessions.userId, coachEvents.clientId),
  isNull(workoutSessions.loggedByUserId),
  sql`${workoutSessions.userNotes} = ${coachEvents.payload} ->> 'note'`,
);

/** This coach is coaching this client now, and the client's account stays. */
const coachingNow = and(
  eq(ptClientRelationships.status, "active"),
  eq(ptClientRelationships.isAiTrainer, false),
  isNull(profiles.deletedAt),
);

/**
 * The words the worker may translate, read fresh from their own table. This is
 * the whole list of what is covered: anything not here is never sent.
 *
 * With `hold`, the rows can't be edited or deleted until the transaction ends,
 * so the trigger that removes old translations always sees the ones it saves.
 * For a client's words that includes the coaching itself, which every change to
 * what they share locks first: so none can be saved after a withdrawal.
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
    // As `visibleRequests` for an active coach (coaching/forms). A former
    // coach can still read an exit form, but only the original.
    case "coach_form_response": {
      const [r] = await read(
        db
          .select({
            clientId: coachFormRequests.clientId,
            trainerId: coachFormRequests.trainerId,
            versionId: coachFormRequests.formVersionId,
            answers: coachFormResponses.answers,
          })
          .from(coachFormResponses)
          .innerJoin(
            coachFormRequests,
            eq(coachFormRequests.id, coachFormResponses.requestId),
          )
          .innerJoin(
            ptClientRelationships,
            and(
              eq(ptClientRelationships.trainerId, coachFormRequests.trainerId),
              eq(ptClientRelationships.clientId, coachFormRequests.clientId),
            ),
          )
          .innerJoin(profiles, eq(profiles.id, coachFormRequests.clientId))
          .where(
            and(
              eq(coachFormResponses.id, id),
              coachingNow,
              sql`(${coachFormRequests.trigger} = 'on_end' or (${coachFormRequests.relationshipId} = ${ptClientRelationships.id} and ${coachFormRequests.sentAt} >= coalesce(${ptClientRelationships.activatedAt}, '-infinity')))`,
            ),
          ),
      );
      if (!r) return null;
      const [v] = await db
        .select({ questions: coachFormVersions.questions })
        .from(coachFormVersions)
        .where(eq(coachFormVersions.id, r.versionId));
      return {
        authorId: r.clientId,
        byClient: true,
        onlyFor: r.trainerId,
        texts: Object.values(typedAnswers(v?.questions, r.answers)),
      };
    }
    case "coach_event": {
      const [e] = await read(
        db
          .select({
            clientId: ptClientRelationships.clientId,
            trainerId: coachEvents.trainerId,
            relationshipId: ptClientRelationships.id,
            note: workoutSessions.userNotes,
          })
          .from(coachEvents)
          .innerJoin(
            ptClientRelationships,
            eq(ptClientRelationships.id, coachEvents.relationshipId),
          )
          .innerJoin(profiles, eq(profiles.id, ptClientRelationships.clientId))
          .innerJoin(
            workoutSessions,
            eq(workoutSessions.id, coachEvents.entityId),
          )
          .where(and(eq(coachEvents.id, id), coachingNow, noteStillStands)),
      );
      if (!e) return null;
      // A second query, after the lock: the first could have started just
      // before the client's change was saved.
      const { workouts: shared } = await sharingForRelationship(
        db,
        e.relationshipId,
      );
      return shared
        ? {
            authorId: e.clientId,
            byClient: true,
            onlyFor: e.trainerId,
            texts: [e.note],
          }
        : null;
    }
    default:
      return null;
  }
}
