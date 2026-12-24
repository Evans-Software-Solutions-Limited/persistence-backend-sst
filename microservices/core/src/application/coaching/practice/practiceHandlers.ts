import Elysia, { t } from "elysia";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import { exerciseLanguage, langQuery } from "../../exercises/shared/langQuery";
import {
  TrainerRepository,
  daysAgo,
} from "../../repositories/trainerRepository";
import { getDb } from "@persistence/db/client";
import { clientsSharing } from "../../relationships/sharingAreas";
import { countActiveTrainerClients } from "../../entitlement/assertEntitlement";
import { TrainingReadRepository } from "../../training/trainingReadRepository";
import { recapWindows } from "../../training/trainingReadModels";
import { practiceModel } from "./practiceModel";
import { PracticeRepository } from "./practiceRepository";

/** Retention looks back this far, as the Coach You overview does. */
const RETENTION_DAYS = 90;

/**
 * PER-217 (C9a) — `GET /trainers/me/practice`: the coach's "Your practice"
 * numbers for this local month (the coach's time zone), with last month's
 * active-client count to compare. Read-only and additive; the iPhone Coach
 * You (PER-216) can share it.
 *
 * Coach-only (403 otherwise; the coach workspace guard also asks for a coach
 * plan first). Everything is the caller's own: their relationships, their
 * form requests, their plan, and records only for the clients they actively
 * coach now. Adherence is not here: it is per area on Today's strip.
 */
export const practiceHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .get(
    "/trainers/me/practice",
    async (ctx) => {
      const trainerId = getUser(ctx).sub;
      const trainers = new TrainerRepository();
      if (!(await trainers.isTrainer(trainerId))) {
        ctx.set.status = 403;
        return { code: "forbidden", message: "Forbidden" };
      }

      const now = new Date();
      const { timezone } = await new TrainingReadRepository().profileBasics(
        trainerId,
      );
      const window = recapWindows("month", now, timezone);
      const repo = new PracticeRepository();
      const retentionSince = daysAgo(now, RETENTION_DAYS);

      const [
        identity,
        active,
        previous,
        retentionPct,
        ended,
        checkIns,
        plan,
        seatsUsed,
        setup,
      ] = await Promise.all([
        trainers.getTrainerIdentity(trainerId),
        trainers.getActiveClients(trainerId),
        repo.previousActiveClients(trainerId, timezone, window.current.from),
        trainers.getRetention(trainerId, retentionSince),
        repo.endedSince(trainerId, retentionSince),
        repo.answeredCheckIns(trainerId, timezone, window.current),
        repo.plan(trainerId),
        // The seat cap's own count, so Seats never disagrees with it.
        countActiveTrainerClients(getDb(), trainerId),
        repo.setupSignals(trainerId),
      ]);
      // PER-212: records only from clients sharing Workouts and records.
      const recordNames = await repo.recordNames(
        await clientsSharing(
          getDb(),
          trainerId,
          active.map((c) => c.clientId),
          "workouts",
        ),
        timezone,
        window.current,
        exerciseLanguage(ctx.query.lang),
      );

      return {
        data: practiceModel({
          window,
          timezone,
          trainer: { name: identity.name, coachSince: identity.coachSince },
          activeClients: active.length,
          seatsUsed,
          previousActiveClients: previous,
          retentionPct,
          endedInRetentionWindow: ended,
          recordNames,
          checkIns,
          plan,
          setup,
          asOf: now.toISOString(),
        }),
      };
    },
    { query: t.Object({ lang: langQuery }) },
  );
