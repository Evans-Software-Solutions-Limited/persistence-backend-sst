import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  coachFormRequests,
  coachFormResponses,
  coachNotificationSettings,
  exercises,
  personalRecords,
  profiles,
  ptClientRelationships,
  subscriptionTiers,
  trainerInviteCodes,
  userSubscriptions,
  workoutPrograms,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { DEFAULT_LANGUAGE, type Language } from "@persistence/i18n";
import {
  exerciseName,
  withTranslations,
} from "../../repositories/exerciseRepository";
import { liveSubscriptionFilter } from "../../repositories/subscriptionRepository";
import type { LocalWindow } from "../../training/trainingReadModels";
import type { AnsweredCheckIn, SetupSignals } from "./practiceModel";

/**
 * PER-217 (C9a): the reads behind `GET /trainers/me/practice`. Every query is
 * scoped to the calling coach: their own relationships, their own form
 * requests, their own subscription, and records only for the clients they
 * actively coach right now. Local days use the coach's time zone in Postgres
 * (`AT TIME ZONE`), as the training reads do.
 */
export class PracticeRepository {
  /**
   * Clients this coach was actively coaching when the month began, as far as
   * the rows can tell: active since before the month (`activated_at`, else
   * `created_at`), and still active or ended during the month. There is no
   * relationship status history, so a client who ended earlier and was
   * re-invited this month counts as new, like `getRetention` assumes.
   */
  async previousActiveClients(
    trainerId: string,
    tz: string,
    monthFrom: string,
  ): Promise<number> {
    const startedDay = sql`(coalesce(${ptClientRelationships.activatedAt}, ${ptClientRelationships.createdAt}) AT TIME ZONE ${tz})::date`;
    const endedDay = sql`(${ptClientRelationships.updatedAt} AT TIME ZONE ${tz})::date`;
    const rows = await getDb()
      .select({ total: sql<number>`count(*)::int` })
      .from(ptClientRelationships)
      .leftJoin(profiles, eq(ptClientRelationships.clientId, profiles.id))
      .where(
        and(
          eq(ptClientRelationships.trainerId, trainerId),
          eq(ptClientRelationships.isAiTrainer, false),
          isNull(profiles.deletedAt),
          sql`${startedDay} < ${monthFrom}::date`,
          or(
            eq(ptClientRelationships.status, "active"),
            and(
              eq(ptClientRelationships.status, "terminated"),
              isNotNull(ptClientRelationships.endDate),
              sql`${endedDay} >= ${monthFrom}::date`,
            ),
          ),
        ),
      );
    // count(*) always answers one row.
    return rows.reduce((n, r) => n + r.total, 0);
  }

  /**
   * When this coach's coaching relationships ended, since `since` (non-AI).
   * Only an END (which stamps `end_date`) counts: a declined request is also
   * `terminated`, but nobody left.
   */
  async endedSince(trainerId: string, since: Date): Promise<Date[]> {
    const rows = await getDb()
      .select({ endedAt: ptClientRelationships.updatedAt })
      .from(ptClientRelationships)
      .where(
        and(
          eq(ptClientRelationships.trainerId, trainerId),
          eq(ptClientRelationships.isAiTrainer, false),
          eq(ptClientRelationships.status, "terminated"),
          isNotNull(ptClientRelationships.endDate),
          sql`${ptClientRelationships.updatedAt} >= ${since.toISOString()}`,
        ),
      );
    return rows.map((r) => r.endedAt).filter((d): d is Date => d !== null);
  }

  /**
   * The exercise name of every record the given clients set on a local day
   * in the window, newest first. Callers pass only the coach's active
   * clients.
   */
  async recordNames(
    clientIds: readonly string[],
    tz: string,
    window: LocalWindow,
    language: Language = DEFAULT_LANGUAGE,
  ): Promise<string[]> {
    if (clientIds.length === 0) return [];
    const localDay = sql`(${personalRecords.achievedAt} AT TIME ZONE ${tz})::date`;
    const rows = await withTranslations(
      getDb()
        .select({ name: exerciseName(language) })
        .from(personalRecords)
        .innerJoin(exercises, eq(personalRecords.exerciseId, exercises.id)),
      language,
    )
      .where(
        and(
          inArray(personalRecords.userId, [...clientIds]),
          sql`${localDay} BETWEEN ${window.from}::date AND ${window.to}::date`,
        ),
      )
      .orderBy(desc(personalRecords.achievedAt));
    return rows.map((r) => r.name);
  }

  /**
   * Answers to this coach's forms submitted on a local day in the window,
   * with when the coach reviewed each. Exit forms (`on_end`) and cancelled
   * requests are left out, as on the roster's check-in line.
   */
  async answeredCheckIns(
    trainerId: string,
    tz: string,
    window: LocalWindow,
  ): Promise<AnsweredCheckIn[]> {
    const localDay = sql`(${coachFormResponses.submittedAt} AT TIME ZONE ${tz})::date`;
    const rows = await getDb()
      .select({
        submittedAt: coachFormResponses.submittedAt,
        reviewedAt: coachFormResponses.reviewedAt,
      })
      .from(coachFormResponses)
      .innerJoin(
        coachFormRequests,
        eq(coachFormResponses.requestId, coachFormRequests.id),
      )
      .where(
        and(
          eq(coachFormRequests.trainerId, trainerId),
          ne(coachFormRequests.trigger, "on_end"),
          ne(coachFormRequests.status, "cancelled"),
          sql`${localDay} BETWEEN ${window.from}::date AND ${window.to}::date`,
        ),
      );
    return rows;
  }

  /** The coach's live plan: its name and client cap (null when uncapped). */
  async plan(
    trainerId: string,
  ): Promise<{ name: string; clientLimit: number | null } | null> {
    const rows = await getDb()
      .select({
        name: subscriptionTiers.displayName,
        clientLimit: subscriptionTiers.trainerClientLimit,
      })
      .from(userSubscriptions)
      .innerJoin(
        subscriptionTiers,
        eq(userSubscriptions.tierName, subscriptionTiers.tierName),
      )
      .where(
        and(eq(userSubscriptions.userId, trainerId), liveSubscriptionFilter()),
      )
      .orderBy(desc(userSubscriptions.createdAt))
      .limit(1);
    return rows[0] ?? null;
  }

  /**
   * The setup checklist's stored facts, all from data that already exists:
   * an invite code this coach made, a client who ever became active, a
   * programme in their library, and notification settings they've saved
   * (the settings row is only written by a save, never by a read).
   */
  async setupSignals(trainerId: string): Promise<SetupSignals> {
    const db = getDb();
    const one = { one: sql<number>`1` };
    const [code, client, programme, settings] = await Promise.all([
      db
        .select(one)
        .from(trainerInviteCodes)
        .where(eq(trainerInviteCodes.trainerId, trainerId))
        .limit(1),
      db
        .select(one)
        .from(ptClientRelationships)
        .where(
          and(
            eq(ptClientRelationships.trainerId, trainerId),
            eq(ptClientRelationships.isAiTrainer, false),
            isNotNull(ptClientRelationships.activatedAt),
          ),
        )
        .limit(1),
      db
        .select(one)
        .from(workoutPrograms)
        .where(eq(workoutPrograms.createdBy, trainerId))
        .limit(1),
      db
        .select(one)
        .from(coachNotificationSettings)
        .where(eq(coachNotificationSettings.trainerId, trainerId))
        .limit(1),
    ]);
    return {
      inviteCode: code.length > 0,
      firstClient: client.length > 0,
      programme: programme.length > 0,
      notifications: settings.length > 0,
    };
  }
}
