import { and, asc, count, eq, gt, lt, sql } from "drizzle-orm";
import {
  exerciseSets,
  profiles,
  sessionExercises,
  togetherSentWorkouts as sent,
  workoutSessions,
  type SentWorkoutRatings,
  type TogetherExecution,
  type TogetherExerciseDefinition,
  type TogetherPlan,
} from "@persistence/db/schema";
import { DEFAULT_LANGUAGE, type Language } from "@persistence/i18n";
import { evaluateTogetherEligibility } from "../entitlement/togetherEligibility";
import { areFriends, canInteract } from "../social/socialRepository";
import { translatedNames } from "../repositories/exerciseRepository";
import { TogetherCompletionRepository } from "./completionRepository";
import { acceptsWorkoutsFrom } from "./onePhoneAccess";
import { personColumns, sharesPreviousNumbers } from "./onePhoneRepository";
import {
  noticeForRecipient,
  noticeForSender,
  pushNotice,
  type PendingNotice,
} from "./sentWorkoutNotices";
import {
  assertActorActive,
  assertTogetherPaid,
  clientTime,
  replayMutation,
  requireTogether,
  TogetherError,
  withActors,
  type TogetherTx,
} from "./shared";

type SentWorkout = typeof sent.$inferSelect;
export const SENT_WORKOUT_TTL_MS = 48 * 60 * 60 * 1000;
export const MAX_RECIPIENTS = 3;
export const MAX_WAITING_PER_PAIR = 5;
export const MAX_WAITING_PER_RECIPIENT = 20;
/** Content goes as soon as a workout stops waiting; the row keeps the status. */
export const CLEARED_CONTENT = {
  plan: null,
  exerciseDefinitions: null,
  execution: null,
  ratings: null,
} as const;

export interface SendWorkoutInput {
  recipientId: string;
  clientWorkoutId: string;
  startedAt: string;
  completedAt: string;
  plan: TogetherPlan;
  execution: TogetherExecution;
  ratings?: SentWorkoutRatings;
}
export type PublicStatus = "waiting" | "saved" | "not_saved" | "expired";

/** A workout past its time is expired even before the sweep reaches it. */
function publicStatus(row: SentWorkout, now = new Date()): PublicStatus {
  if (row.status === "declined") return "not_saved";
  if (row.status === "waiting" && row.expiresAt <= now) return "expired";
  return row.status;
}
/** Everything a sender may know about one partner's half. */
function senderStatus(row: SentWorkout) {
  const status = publicStatus(row);
  return {
    id: row.id,
    recipientId: row.recipientId,
    status,
    expiresAt: status === "waiting" ? row.expiresAt.toISOString() : null,
    resolvedAt:
      status === "waiting"
        ? null
        : (row.resolvedAt ?? row.expiresAt).toISOString(),
  };
}
const hasWork = (execution: TogetherExecution) =>
  execution.exercises.some((e) => e.sets.some((s) => s.completed));
/** Null behind a block, either way round: the status outlives the partnership. */
async function person(tx: TogetherTx, viewer: string, userId: string) {
  if (!(await canInteract(tx, viewer, userId))) return null;
  const [row] = await tx
    .select(personColumns)
    .from(profiles)
    .where(eq(profiles.id, userId));
  return row;
}
async function waitingCount(
  tx: TogetherTx,
  recipientId: string,
  senderId?: string,
) {
  const [row] = await tx
    .select({ total: count() })
    .from(sent)
    .where(
      and(
        eq(sent.recipientId, recipientId),
        eq(sent.status, "waiting"),
        gt(sent.expiresAt, new Date()),
        senderId ? eq(sent.senderId, senderId) : undefined,
      ),
    );
  return row.total;
}

export class SentWorkoutRepository {
  private readonly completion = new TogetherCompletionRepository();

  async send(actor: string, key: string, body: SendWorkoutInput) {
    requireTogether(actor !== body.recipientId, "INVALID_SCHEMA", 400);
    let notice: PendingNotice | undefined;
    const result = await withActors([actor, body.recipientId], async (tx) => {
      await assertActorActive(tx, actor);
      const [existing] = await tx
        .select()
        .from(sent)
        .where(
          and(
            eq(sent.senderId, actor),
            eq(sent.recipientId, body.recipientId),
            eq(sent.clientWorkoutId, body.clientWorkoutId),
          ),
        );
      // A resend reads back how the one row stands, under any key.
      if (existing) return senderStatus(existing);
      await assertTogetherPaid(tx, actor);
      const [recipient] = await tx
        .select({ deletedAt: profiles.deletedAt })
        .from(profiles)
        .where(eq(profiles.id, body.recipientId));
      requireTogether(
        !recipient?.deletedAt &&
          (await areFriends(tx, actor, body.recipientId)),
        "NOT_PARTNER",
        403,
      );
      return replayMutation(
        tx,
        actor,
        "sent-workouts:send",
        key,
        body,
        async () => {
          const [siblings] = await tx
            .select({ total: count() })
            .from(sent)
            .where(
              and(
                eq(sent.senderId, actor),
                eq(sent.clientWorkoutId, body.clientWorkoutId),
              ),
            );
          requireTogether(
            siblings.total < MAX_RECIPIENTS,
            "TOO_MANY_PARTNERS",
            409,
          );
          const now = new Date();
          const startedAt = clientTime(
            Date.parse(body.startedAt),
            now.getTime(),
          );
          const completedAt =
            startedAt === null
              ? null
              : clientTime(
                  Date.parse(body.completedAt),
                  now.getTime(),
                  startedAt,
                );
          requireTogether(
            startedAt !== null &&
              completedAt !== null &&
              completedAt >= startedAt &&
              new Set(body.plan.exercises.map((e) => e.planExerciseId)).size ===
                body.plan.exercises.length,
            "INVALID_SCHEMA",
            400,
          );
          requireTogether(hasWork(body.execution), "EMPTY_WORKOUT", 422);
          const exerciseDefinitions = await this.completion.definitions(
            tx,
            actor,
            body.plan,
            body.execution,
            {},
          );
          const base = {
            senderId: actor,
            recipientId: body.recipientId,
            clientWorkoutId: body.clientWorkoutId,
            workoutName: body.plan.name,
            startedAt: new Date(startedAt),
            completedAt: new Date(completedAt),
            receivedAt: now,
            expiresAt: new Date(now.getTime() + SENT_WORKOUT_TTL_MS),
          };
          // Logging off or muted: nothing reaches the recipient, and the
          // sender reads the same "not saved" as a decline (Brad, 18 Dec).
          if (!(await acceptsWorkoutsFrom(tx, body.recipientId, actor))) {
            const [refused] = await tx
              .insert(sent)
              .values({
                ...base,
                status: "declined",
                delivered: false,
                resolvedAt: now,
              })
              .returning();
            return senderStatus(refused);
          }
          requireTogether(
            (await waitingCount(tx, body.recipientId, actor)) <
              MAX_WAITING_PER_PAIR &&
              (await waitingCount(tx, body.recipientId)) <
                MAX_WAITING_PER_RECIPIENT,
            "WAITING_LIMIT",
            409,
          );
          const [row] = await tx
            .insert(sent)
            .values({
              ...base,
              plan: body.plan,
              exerciseDefinitions,
              execution: body.execution,
              ratings: body.ratings ?? {},
            })
            .returning();
          notice = await noticeForRecipient(tx, row, "received", now);
          return senderStatus(row);
        },
      );
    });
    await pushNotice(notice);
    return result;
  }

  /** The sender's only read: a status per partner for one of their workouts. */
  sentStatus(actor: string, clientWorkoutId: string) {
    return withActors([actor], async (tx) => {
      await assertActorActive(tx, actor);
      const rows = await tx
        .select()
        .from(sent)
        .where(
          and(
            eq(sent.senderId, actor),
            eq(sent.clientWorkoutId, clientWorkoutId),
          ),
        )
        .orderBy(asc(sent.receivedAt), asc(sent.id));
      const result = [];
      for (const row of rows) {
        const { recipientId, ...status } = senderStatus(row);
        result.push({
          ...status,
          recipient: await person(tx, actor, recipientId),
        });
      }
      return result;
    });
  }

  /** Waiting for me, soonest to go first. Bounded by the per-recipient cap. */
  waiting(actor: string) {
    return withActors([actor], async (tx) => {
      await assertActorActive(tx, actor);
      const rows = await tx
        .select({
          id: sent.id,
          sender: personColumns,
          workoutName: sent.workoutName,
          startedAt: sent.startedAt,
          completedAt: sent.completedAt,
          receivedAt: sent.receivedAt,
          expiresAt: sent.expiresAt,
        })
        .from(sent)
        .innerJoin(profiles, eq(profiles.id, sent.senderId))
        .where(
          and(
            eq(sent.recipientId, actor),
            eq(sent.status, "waiting"),
            gt(sent.expiresAt, new Date()),
          ),
        )
        .orderBy(asc(sent.expiresAt), asc(sent.id))
        .limit(MAX_WAITING_PER_RECIPIENT);
      return rows.map((row) => ({
        ...row,
        startedAt: row.startedAt.toISOString(),
        completedAt: row.completedAt.toISOString(),
        receivedAt: row.receivedAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
      }));
    });
  }

  /** The recipient's view. `workout` is present only while it waits. */
  read(actor: string, id: string, language: Language = DEFAULT_LANGUAGE) {
    return withActors([actor], async (tx) => {
      await assertActorActive(tx, actor);
      const row = await this.own(tx, actor, id);
      const status = publicStatus(row);
      return {
        id: row.id,
        status,
        sender: await person(tx, actor, row.senderId),
        workoutName: row.workoutName,
        startedAt: row.startedAt.toISOString(),
        completedAt: row.completedAt.toISOString(),
        receivedAt: row.receivedAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        historyId: row.historyId,
        /** The caller's own access: false shows "Subscribe to save". */
        canSave: await evaluateTogetherEligibility(tx, actor),
        workout:
          status === "waiting"
            ? {
                plan: row.plan!,
                execution: row.execution!,
                exercises: publicDefinitions(
                  row.exerciseDefinitions!,
                  await translatedNames(
                    tx,
                    Object.keys(row.exerciseDefinitions!),
                    language,
                  ),
                ),
                ratings: {
                  difficultyRanking: row.ratings?.difficultyRanking ?? null,
                  overallRpe: row.ratings?.overallRpe ?? null,
                },
              }
            : null,
        overlap: status === "waiting" ? await overlapping(tx, row) : null,
      };
    });
  }

  async accept(
    actor: string,
    id: string,
    key: string,
    body: { execution: TogetherExecution; ratings: SentWorkoutRatings },
  ) {
    return withActors([actor], async (tx) => {
      await assertActorActive(tx, actor);
      const row = await this.own(tx, actor, id);
      // Saved once: a repeat returns that save, even if access has since ended.
      if (row.status === "saved")
        return {
          id,
          status: "saved" as const,
          historyId: row.historyId,
          offerPreviousNumbers: false,
        };
      this.requireWaiting(row);
      if (!(await evaluateTogetherEligibility(tx, actor)))
        throw new TogetherError(
          "PAID_REQUIRED",
          403,
          "Subscribe to save this workout",
        );
      requireTogether(hasWork(body.execution), "EMPTY_WORKOUT", 422);
      return replayMutation(
        tx,
        actor,
        `sent-workouts:accept:${id}`,
        key,
        body,
        async () => {
          const saved = await this.completion.saveSentWorkout(tx, actor, id, {
            plan: row.plan!,
            execution: body.execution,
            definitions: row.exerciseDefinitions!,
            startedAt: row.startedAt,
            completedAt: row.completedAt,
          });
          await tx
            .update(workoutSessions)
            .set({
              difficultyRanking: body.ratings.difficultyRanking ?? null,
              overallRpe: body.ratings.overallRpe ?? null,
            })
            .where(
              and(
                eq(workoutSessions.id, saved.historyId!),
                eq(workoutSessions.userId, actor),
              ),
            );
          // Offered once per partner: the first save from them, if still off.
          const [earlier] = await tx
            .select({ id: sent.id })
            .from(sent)
            .where(
              and(
                eq(sent.recipientId, actor),
                eq(sent.senderId, row.senderId),
                eq(sent.status, "saved"),
              ),
            )
            .limit(1);
          const offerPreviousNumbers =
            !earlier &&
            (await sharesPreviousNumbers(tx, actor, row.senderId)) === null;
          await this.resolve(tx, row, "saved", saved.historyId);
          return {
            id,
            status: "saved" as const,
            historyId: saved.historyId,
            offerPreviousNumbers,
          };
        },
      );
    });
  }

  async decline(actor: string, id: string, key: string) {
    let notice: PendingNotice | undefined;
    const result = await withActors([actor], async (tx) => {
      await assertActorActive(tx, actor);
      const row = await this.own(tx, actor, id);
      if (row.status === "declined")
        return { id, status: "not_saved" as const };
      this.requireWaiting(row);
      return replayMutation(
        tx,
        actor,
        `sent-workouts:decline:${id}`,
        key,
        {},
        async () => {
          await this.resolve(tx, row, "declined");
          notice = await noticeForSender(tx, row, "not_saved");
          return { id, status: "not_saved" as const };
        },
      );
    });
    await pushNotice(notice);
    return result;
  }

  /** Only the recipient, and only one that was delivered to them. */
  private async own(tx: TogetherTx, actor: string, id: string) {
    const [row] = await tx
      .select()
      .from(sent)
      .where(
        and(
          eq(sent.id, id),
          eq(sent.recipientId, actor),
          eq(sent.delivered, true),
        ),
      )
      .for("update");
    requireTogether(row, "NOT_FOUND", 404);
    return row;
  }
  private requireWaiting(row: SentWorkout) {
    const status = publicStatus(row);
    requireTogether(status !== "expired", "WORKOUT_EXPIRED", 409);
    requireTogether(status === "waiting", "NOT_WAITING", 409);
  }
  private async resolve(
    tx: TogetherTx,
    row: SentWorkout,
    status: "saved" | "declined",
    historyId: string | null = null,
  ) {
    await tx
      .update(sent)
      .set({ ...CLEARED_CONTENT, status, historyId, resolvedAt: new Date() })
      .where(and(eq(sent.id, row.id), eq(sent.recipientId, row.recipientId)));
  }
}

/** What the review screen shows. Whose custom exercise it was stays private. */
function publicDefinitions(
  definitions: Record<string, TogetherExerciseDefinition>,
  /** Library exercises only; a sender's custom one stays as it was sent. */
  names: ReadonlyMap<string, string>,
) {
  return Object.fromEntries(
    Object.entries(definitions).map(([id, d]) => [
      id,
      {
        name: names.get(id) ?? d.name,
        category: d.category,
        primaryMuscles: d.primaryMuscles,
        thumbnailUrl: d.thumbnailUrl ?? null,
      },
    ]),
  );
}

/** The recipient's own completed workout covering any of the same time. */
async function overlapping(tx: TogetherTx, row: SentWorkout) {
  const [own] = await tx
    .select({
      historyId: workoutSessions.id,
      name: workoutSessions.name,
      startedAt: workoutSessions.startedAt,
      completedAt: workoutSessions.completedAt,
    })
    .from(workoutSessions)
    .where(
      and(
        eq(workoutSessions.userId, row.recipientId),
        eq(workoutSessions.status, "completed"),
        lt(workoutSessions.startedAt, row.completedAt),
        gt(workoutSessions.completedAt, row.startedAt),
      ),
    )
    .orderBy(asc(workoutSessions.startedAt), asc(workoutSessions.id))
    .limit(1);
  if (!own) return null;
  const [totals] = await tx
    .select({
      exerciseCount: sql<number>`count(distinct ${sessionExercises.id})::int`,
      volumeKg: sql<number>`coalesce(sum(${exerciseSets.weightKg} * ${exerciseSets.reps}) filter (where ${exerciseSets.isCompleted}), 0)::float8`,
    })
    .from(sessionExercises)
    .leftJoin(
      exerciseSets,
      eq(exerciseSets.sessionExerciseId, sessionExercises.id),
    )
    .where(eq(sessionExercises.sessionId, own.historyId));
  return {
    historyId: own.historyId,
    name: own.name,
    startedAt: own.startedAt!.toISOString(),
    completedAt: own.completedAt!.toISOString(),
    ...totals,
  };
}
