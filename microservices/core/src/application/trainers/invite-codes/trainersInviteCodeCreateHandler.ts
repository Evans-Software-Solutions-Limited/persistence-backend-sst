import Elysia from "elysia";
import { and, eq, isNull, sql } from "drizzle-orm";
import { trainerInviteCodes, profiles } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";
import { assertTrainerCanInvite } from "../seats/trainerSeats";

/**
 * POST /trainers/me/invite-codes — generate a short invite code for a client
 * to join without email lookup. Trainer-role-gated. The code expires in 24h
 * and is single-use. Only one active code per trainer at a time.
 */

function generateCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I/O/0/1 for clarity
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export const trainersInviteCodeCreateHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .post("/trainers/me/invite-codes", async (ctx) => {
    const { sub: userId } = getUser(ctx);
    const db = getDb();

    // Trainer gate
    const profileRows = await db
      .select({ role: profiles.role })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1);
    const role = profileRows[0]?.role;
    if (
      role !== "personal_trainer" &&
      role !== "physiotherapist" &&
      role !== "admin"
    ) {
      ctx.set.status = 403;
      return { code: "forbidden", message: "Forbidden" };
    }

    // Expire any stale active codes for this trainer first
    await db
      .update(trainerInviteCodes)
      .set({ status: "expired" })
      .where(
        and(
          eq(trainerInviteCodes.trainerId, userId),
          eq(trainerInviteCodes.status, "active"),
          // PER-108: personal codes (one invited client each) are not the
          // coach's general code.
          isNull(trainerInviteCodes.clientProfileId),
          sql`${trainerInviteCodes.expiresAt} <= NOW()`,
        ),
      );

    // Check if there's already an active (unexpired) code
    const existing = await db
      .select({
        id: trainerInviteCodes.id,
        code: trainerInviteCodes.code,
        expiresAt: trainerInviteCodes.expiresAt,
      })
      .from(trainerInviteCodes)
      .where(
        and(
          eq(trainerInviteCodes.trainerId, userId),
          eq(trainerInviteCodes.status, "active"),
          // PER-108: personal codes (one invited client each) are not the
          // coach's general code.
          isNull(trainerInviteCodes.clientProfileId),
          sql`${trainerInviteCodes.expiresAt} > NOW()`,
        ),
      )
      .limit(1);

    if (existing[0]) {
      // Return the existing active code rather than creating a new one.
      // Deliberately BEFORE the client-slot cap gate: re-fetching an
      // already-issued code isn't a new invite (the redeem-time backstop
      // still enforces the cap), so an at-cap trainer must not be paywalled
      // out of displaying a code they already hold.
      return {
        data: {
          id: existing[0].id,
          code: existing[0].code,
          expiresAt: existing[0].expiresAt.toISOString(),
          isExisting: true,
        },
      };
    }

    // Client-slot cap: only NEW code generation is gated. A trainer at (or
    // over) their committed-seat cap cannot mint a fresh invite. The trainer
    // is the actor → EntitlementError maps to 402 with the upgrade verdict
    // (handled globally by coreErrorHandler).
    await assertTrainerCanInvite(userId, db);

    // Generate a new code (retry on collision with the unique index)
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    let attempts = 0;
    while (attempts < 5) {
      const newCode = generateCode();
      try {
        const inserted = await db
          .insert(trainerInviteCodes)
          .values({
            trainerId: userId,
            code: newCode,
            status: "active",
            expiresAt,
          })
          .returning({
            id: trainerInviteCodes.id,
            code: trainerInviteCodes.code,
            expiresAt: trainerInviteCodes.expiresAt,
          });

        ctx.set.status = 201;
        return {
          data: {
            id: inserted[0].id,
            code: inserted[0].code,
            expiresAt: inserted[0].expiresAt.toISOString(),
            isExisting: false,
          },
        };
      } catch (err) {
        // Only handle unique-constraint violations (PG 23505); rethrow
        // everything else. Matching on SQLSTATE is more robust than sniffing
        // the message text.
        const isUniqueViolation =
          typeof err === "object" &&
          err !== null &&
          "code" in err &&
          (err as { code?: unknown }).code === "23505";
        if (!isUniqueViolation) throw err;

        const constraint =
          typeof err === "object" && err !== null && "constraint_name" in err
            ? (err as { constraint_name?: unknown }).constraint_name
            : undefined;

        // A concurrent request already created this trainer's active code
        // (trainer_id partial-unique violation). Re-fetch and return it
        // rather than fighting the invariant.
        if (constraint === "trainer_invite_codes_trainer_active_uq") {
          const concurrent = await db
            .select({
              id: trainerInviteCodes.id,
              code: trainerInviteCodes.code,
              expiresAt: trainerInviteCodes.expiresAt,
            })
            .from(trainerInviteCodes)
            .where(
              and(
                eq(trainerInviteCodes.trainerId, userId),
                eq(trainerInviteCodes.status, "active"),
                isNull(trainerInviteCodes.clientProfileId),
                sql`${trainerInviteCodes.expiresAt} > NOW()`,
              ),
            )
            .limit(1);
          if (concurrent[0]) {
            return {
              data: {
                id: concurrent[0].id,
                code: concurrent[0].code,
                expiresAt: concurrent[0].expiresAt.toISOString(),
                isExisting: true,
              },
            };
          }
        }

        // Otherwise it's a code-value collision — regenerate and retry.
        attempts++;
        continue;
      }
    }

    ctx.set.status = 500;
    return { message: "Failed to generate a unique invite code" };
  });
