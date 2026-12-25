import {
  and,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  ne,
  notInArray,
  or,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  clientWorkouts,
  programWorkouts,
  ptClientRelationships,
  workoutAssignments,
  workoutExercises,
  workouts,
  type ClientWorkoutScope,
} from "@persistence/db";
import { SYSTEM_USER_ID } from "../repositories/exerciseRepository";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import { isBuiltInText, storedNotes } from "../workouts/shared/builtInWorkouts";

/**
 * Which workouts are one client's copy of a Library workout (PER-262). A
 * client has at most one `ongoing` copy per coach and Library workout: "Sam's
 * version". Everything that gives a client workouts goes through
 * `clientVersionPicker`, so what is added later uses it too.
 */

const OPEN = ["assigned", "started"] as const;

type Reader = Pick<DbOrTx, "select">;

/** For a coach's own workout lists: leaves out the copies made for clients. */
export const notClientCopy = (db: Reader) =>
  notInArray(
    workouts.id,
    db.select({ id: clientWorkouts.workoutId }).from(clientWorkouts),
  );

/**
 * For the list of workouts a client was given: leaves out the Library copy
 * once they have their own version, and copies already done or replaced. One
 * they still have to do always shows, and a workout never disappears: a copy
 * is only left out when the list has the same workout another way.
 */
export function notReplacedForClient(db: Reader, clientId: string) {
  const open = db
    .select({ id: workoutAssignments.workoutId })
    .from(workoutAssignments)
    .where(
      and(
        eq(workoutAssignments.clientId, clientId),
        inArray(workoutAssignments.status, [...OPEN]),
      ),
    );
  const other = alias(clientWorkouts, "other_copy");
  const otherWorkout = alias(workouts, "other_workout");
  const copy = alias(workouts, "copy");
  const listed = (more: SQL | undefined) =>
    db
      .select({ id: workoutAssignments.id })
      .from(workoutAssignments)
      .leftJoin(other, eq(other.workoutId, workoutAssignments.workoutId))
      .leftJoin(otherWorkout, eq(otherWorkout.id, other.workoutId))
      .where(
        and(
          eq(workoutAssignments.clientId, clientId),
          eq(workoutAssignments.showInLibrary, true),
          more,
        ),
      );
  const sameWorkout = and(
    eq(other.clientId, clientId),
    or(
      eq(other.libraryWorkoutId, clientWorkouts.libraryWorkoutId),
      // The Library one is deleted: only its coach and name are left to go by.
      and(
        isNull(other.libraryWorkoutId),
        isNull(clientWorkouts.libraryWorkoutId),
        eq(other.trainerId, clientWorkouts.trainerId),
        eq(otherWorkout.name, copy.name),
      ),
    ),
    ne(other.workoutId, clientWorkouts.workoutId),
  );
  return and(
    notInArray(
      workouts.id,
      db
        .select({ id: clientWorkouts.workoutId })
        .from(clientWorkouts)
        .innerJoin(copy, eq(copy.id, clientWorkouts.workoutId))
        .where(
          and(
            eq(clientWorkouts.clientId, clientId),
            ne(clientWorkouts.scope, "ongoing"),
            notInArray(clientWorkouts.workoutId, open),
            exists(
              listed(
                or(
                  eq(
                    workoutAssignments.workoutId,
                    clientWorkouts.libraryWorkoutId,
                  ),
                  and(
                    sameWorkout,
                    or(
                      eq(other.scope, "ongoing"),
                      inArray(workoutAssignments.status, [...OPEN]),
                      // Of several done ones, the newest.
                      gt(other.createdAt, clientWorkouts.createdAt),
                      and(
                        eq(other.createdAt, clientWorkouts.createdAt),
                        gt(other.workoutId, clientWorkouts.workoutId),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
    ),
    notInArray(
      workouts.id,
      db
        .select({ id: clientWorkouts.libraryWorkoutId })
        .from(clientWorkouts)
        .where(
          and(
            eq(clientWorkouts.clientId, clientId),
            eq(clientWorkouts.scope, "ongoing"),
            isNotNull(clientWorkouts.libraryWorkoutId),
            notInArray(clientWorkouts.libraryWorkoutId, open),
            exists(
              listed(
                eq(workoutAssignments.workoutId, clientWorkouts.workoutId),
              ),
            ),
          ),
        ),
    ),
  );
}

/**
 * Hold this coach and client's changes still until the transaction ends. A
 * save takes it too, so a workout added at the same moment can't miss the new
 * version. False when they aren't linked (a coach's own programme, say).
 */
export async function lockCoachClient(
  tx: DbOrTx,
  trainerId: string,
  clientId: string,
): Promise<boolean> {
  const rows = await tx
    .select({ id: ptClientRelationships.id })
    .from(ptClientRelationships)
    .where(
      and(
        eq(ptClientRelationships.trainerId, trainerId),
        eq(ptClientRelationships.clientId, clientId),
        eq(ptClientRelationships.status, "active"),
      ),
    )
    .limit(1)
    .for("no key update");
  return rows.length > 0;
}

/** What to put on a new assignment of each workout: the client's version, if any. */
export async function clientVersionPicker(
  db: Reader,
  trainerId: string,
  clientId: string,
): Promise<
  (workoutId: string) => { workoutId: string; swappedFromWorkoutId?: string }
> {
  const rows = await db
    .select({
      workoutId: clientWorkouts.workoutId,
      libraryWorkoutId: clientWorkouts.libraryWorkoutId,
    })
    .from(clientWorkouts)
    .where(
      and(
        eq(clientWorkouts.trainerId, trainerId),
        eq(clientWorkouts.clientId, clientId),
        eq(clientWorkouts.scope, "ongoing"),
      ),
    );
  const versions = new Map(rows.map((r) => [r.libraryWorkoutId, r.workoutId]));
  return (workoutId) => {
    const version = versions.get(workoutId);
    return version
      ? { workoutId: version, swappedFromWorkoutId: workoutId }
      : { workoutId };
  };
}

/** Mark a copy. A new `ongoing` one takes over from the one before. */
export async function registerClientCopy(
  tx: DbOrTx,
  copy: {
    workoutId: string;
    trainerId: string;
    clientId: string;
    libraryWorkoutId: string;
    scope: Exclude<ClientWorkoutScope, "retired">;
  },
): Promise<void> {
  if (copy.scope === "ongoing")
    await retireVersion(
      tx,
      copy.trainerId,
      copy.clientId,
      copy.libraryWorkoutId,
    );
  await tx.insert(clientWorkouts).values(copy);
}

export async function retireVersion(
  tx: DbOrTx,
  trainerId: string,
  clientId: string,
  libraryWorkoutId: string,
): Promise<void> {
  await tx
    .update(clientWorkouts)
    .set({ scope: "retired", updatedAt: new Date() })
    .where(
      and(
        eq(clientWorkouts.trainerId, trainerId),
        eq(clientWorkouts.clientId, clientId),
        or(
          eq(clientWorkouts.libraryWorkoutId, libraryWorkoutId),
          and(
            isNull(clientWorkouts.libraryWorkoutId),
            eq(clientWorkouts.workoutId, libraryWorkoutId),
          ),
        ),
        eq(clientWorkouts.scope, "ongoing"),
      ),
    );
}

/** How soon after making a copy Quick edit swaps it in. */
const QUICK_EDIT_MS = 60 * 60_000;

/**
 * Apps from before PER-262 make the copy themselves (`POST /workouts`, hidden)
 * and then swap it in. Such a swap is recognised by the copy: this coach's,
 * hidden, private, just made, named like the workout it replaces and used
 * nowhere else. Any other swap is a different Library workout, not a version.
 */
export async function registerQuickEdit(
  tx: DbOrTx,
  swap: {
    trainerId: string;
    clientId: string;
    fromWorkoutId: string;
    toWorkoutId: string;
    scope: "ongoing" | "once";
  },
): Promise<void> {
  const { trainerId, clientId, fromWorkoutId, toWorkoutId, scope } = swap;
  const rows = await tx
    .select({
      id: workouts.id,
      name: workouts.name,
      description: workouts.description,
      createdBy: workouts.createdBy,
      visibility: workouts.visibility,
      hidden: workouts.showInOwnerLibrary,
      parentWorkoutId: workouts.parentWorkoutId,
      createdAt: workouts.createdAt,
      registered: clientWorkouts.workoutId,
      copyClientId: clientWorkouts.clientId,
      libraryWorkoutId: clientWorkouts.libraryWorkoutId,
    })
    .from(workouts)
    .leftJoin(clientWorkouts, eq(clientWorkouts.workoutId, workouts.id))
    .where(inArray(workouts.id, [fromWorkoutId, toWorkoutId]));
  const from = rows.find((r) => r.id === fromWorkoutId);
  const copy = rows.find((r) => r.id === toWorkoutId);
  // Of a copy, the Library workout too: a save sent again after a lost answer
  // still has the text of that one, as it was shown.
  const libraryId =
    (from?.copyClientId === clientId && from.libraryWorkoutId) || null;
  const [library] = libraryId
    ? await tx
        .select({
          id: workouts.id,
          name: workouts.name,
          description: workouts.description,
          createdBy: workouts.createdBy,
        })
        .from(workouts)
        .where(eq(workouts.id, libraryId))
    : [];
  if (
    !from ||
    !copy ||
    copy.registered ||
    copy.createdBy !== trainerId ||
    copy.visibility !== "private" ||
    copy.hidden ||
    copy.parentWorkoutId ||
    // A built-in workout's name comes back in the coach's language.
    ![from, library].some(
      (w) => w && isBuiltInText(copy.name, w.name, w.createdBy),
    ) ||
    !copy.createdAt ||
    copy.createdAt.getTime() < Date.now() - QUICK_EDIT_MS
  )
    return;
  const [inProgramme, elsewhere] = await Promise.all([
    tx
      .select({ id: programWorkouts.id })
      .from(programWorkouts)
      .where(eq(programWorkouts.workoutId, toWorkoutId))
      .limit(1),
    tx
      .select({ id: workoutAssignments.id })
      .from(workoutAssignments)
      .where(
        and(
          eq(workoutAssignments.workoutId, toWorkoutId),
          or(
            ne(workoutAssignments.clientId, clientId),
            ne(workoutAssignments.trainerId, trainerId),
          ),
        ),
      )
      .limit(1),
  ]);
  if (inProgramme[0] || elsewhere[0]) return;
  await keepBuiltInText(tx, library ?? from, copy);
  await registerClientCopy(tx, {
    workoutId: toWorkoutId,
    trainerId,
    clientId,
    libraryWorkoutId: libraryId ?? fromWorkoutId,
    scope,
  });
}

interface CopiedText {
  id: string;
  name: string;
  description: string | null;
  createdBy: string | null;
}

/**
 * Those apps copied a built-in workout as it was shown, in the coach's
 * language. Put back the stored text of all the coach didn't change, so every
 * client can read it and it doesn't count as a difference.
 */
async function keepBuiltInText(
  tx: DbOrTx,
  from: CopiedText,
  copy: CopiedText,
): Promise<void> {
  if (from.createdBy !== SYSTEM_USER_ID) return;
  const stored = <T extends string | null>(sent: T, original: T): T =>
    isBuiltInText(sent, original, from.createdBy) ? original : sent;
  await tx
    .update(workouts)
    .set({
      name: stored(copy.name, from.name),
      description: stored(copy.description, from.description),
    })
    .where(eq(workouts.id, copy.id));
  const rows = await tx
    .select({
      id: workoutExercises.id,
      workoutId: workoutExercises.workoutId,
      exerciseId: workoutExercises.exerciseId,
      notes: workoutExercises.notes,
    })
    .from(workoutExercises)
    .where(inArray(workoutExercises.workoutId, [from.id, copy.id]))
    .orderBy(workoutExercises.sortOrder);
  const notesOf = storedNotes(
    from.createdBy,
    rows.filter((r) => r.workoutId === from.id),
  );
  for (const row of rows) {
    const notes = notesOf(row.exerciseId, row.notes);
    if (row.workoutId === copy.id && row.notes !== null && notes !== row.notes)
      await tx
        .update(workoutExercises)
        .set({ notes })
        .where(eq(workoutExercises.id, row.id));
  }
}

/** This client's workouts that are the same workout as `workoutId`, itself included. */
export async function sameWorkoutIds(
  db: Reader,
  clientId: string,
  workoutId: string,
): Promise<{ libraryWorkoutId: string; ids: string[]; once: Set<string> }> {
  const [own] = await db
    .select({ libraryWorkoutId: clientWorkouts.libraryWorkoutId })
    .from(clientWorkouts)
    .where(
      and(
        eq(clientWorkouts.workoutId, workoutId),
        eq(clientWorkouts.clientId, clientId),
      ),
    )
    .limit(1);
  const libraryWorkoutId = own?.libraryWorkoutId ?? workoutId;
  const copies = await db
    .select({ id: clientWorkouts.workoutId, scope: clientWorkouts.scope })
    .from(clientWorkouts)
    .where(
      and(
        eq(clientWorkouts.clientId, clientId),
        eq(clientWorkouts.libraryWorkoutId, libraryWorkoutId),
      ),
    );
  return {
    libraryWorkoutId,
    ids: [
      ...new Set([workoutId, libraryWorkoutId, ...copies.map((c) => c.id)]),
    ],
    once: new Set(copies.filter((c) => c.scope === "once").map((c) => c.id)),
  };
}
