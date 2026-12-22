import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, ilike, isNull, ne, or, sql } from "drizzle-orm";
import {
  getDb,
  friendships,
  profiles,
  ptClientRelationships,
} from "@persistence/db";
import {
  socialBlocks,
  socialPersonCodes,
  socialRequestDecisions,
  togetherReceipts,
  socialProfiles,
  socialReports,
  togetherTemplateShares,
} from "@persistence/db";
import {
  withActors,
  replayMutation,
  requireTogether,
  type TogetherTx,
} from "../together/shared";
import {
  canReceiveOnePhoneWorkout,
  clearOnePhonePair,
} from "../together/onePhoneAccess";
import { nextPage, pagePosition } from "./pagination";
import {
  NotificationRepository,
  type AppNotification,
} from "../repositories/notificationRepository";
import { NotificationDispatcher } from "../notifications/push/notificationDispatcher";

const pair = (a: string, b: string) =>
  or(
    and(eq(friendships.userId, a), eq(friendships.friendId, b)),
    and(eq(friendships.userId, b), eq(friendships.friendId, a)),
  );
export async function canInteract(tx: TogetherTx, a: string, b: string) {
  if (
    (
      await tx
        .select({ id: friendships.id })
        .from(friendships)
        .where(and(pair(a, b), eq(friendships.status, "blocked")))
        .limit(1)
    ).length
  )
    return false;
  return !(
    await tx
      .select()
      .from(socialBlocks)
      .where(
        or(
          and(eq(socialBlocks.actorId, a), eq(socialBlocks.subjectId, b)),
          and(eq(socialBlocks.actorId, b), eq(socialBlocks.subjectId, a)),
        ),
      )
      .limit(1)
  ).length;
}
export async function areFriends(tx: TogetherTx, a: string, b: string) {
  return (
    (await canInteract(tx, a, b)) &&
    !!(
      await tx
        .select()
        .from(friendships)
        .where(and(pair(a, b), eq(friendships.status, "accepted")))
        .limit(1)
    ).length
  );
}
async function targetExists(tx: TogetherTx, actor: string, target: string) {
  requireTogether(actor !== target, "FORBIDDEN", 403);
  requireTogether(
    !!(
      await tx
        .select({ id: profiles.id })
        .from(profiles)
        .where(and(eq(profiles.id, target), isNull(profiles.deletedAt)))
        .limit(1)
    ).length,
    "NOT_FOUND",
    404,
  );
}
async function invalidate(
  tx: TogetherTx,
  actor: string,
  target: string,
  reason: "block" | "friend_removed",
) {
  // Preserve historical safety decisions when normalizing old friendship rows.
  const legacy = await tx
    .select()
    .from(friendships)
    .where(and(pair(actor, target), eq(friendships.status, "blocked")));
  for (const row of legacy)
    await tx
      .insert(socialBlocks)
      .values({
        actorId: row.initiatedBy,
        subjectId: row.initiatedBy === row.userId ? row.friendId : row.userId,
      })
      .onConflictDoNothing();
  await tx.delete(friendships).where(pair(actor, target));
  await tx
    .update(togetherTemplateShares)
    .set({ revoked: true })
    .where(
      or(
        and(
          eq(togetherTemplateShares.senderId, actor),
          eq(togetherTemplateShares.recipientId, target),
        ),
        and(
          eq(togetherTemplateShares.senderId, target),
          eq(togetherTemplateShares.recipientId, actor),
        ),
      ),
    );
  await clearOnePhonePair(tx, actor, target, reason);
  // Lazy import keeps common social policy usable by session authorization.
  const { revokePair } = await import("../together/togetherRepository");
  await revokePair(tx, actor, target, reason);
}
const codeHash = (code: string) =>
  createHash("sha256").update(code).digest("hex");
async function currentCode(tx: TogetherTx, target: string, code: string) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(code)) return false;
  return !!(
    await tx
      .select()
      .from(socialPersonCodes)
      .where(
        and(
          eq(socialPersonCodes.userId, target),
          eq(socialPersonCodes.codeHash, codeHash(code)),
          gt(socialPersonCodes.expiresAt, new Date()),
        ),
      )
      .limit(1)
  ).length;
}
export const socialRepository = {
  getProfile(actor: string) {
    return withActors([actor], async (tx) => {
      const [row] = await tx
        .select()
        .from(socialProfiles)
        .where(eq(socialProfiles.userId, actor));
      return { discoverable: row?.discoverable ?? false };
    });
  },
  personCode(actor: string, key: string) {
    return withActors([actor], (tx) =>
      replayMutation(tx, actor, "person-code", key, {}, async () => {
        const code = randomBytes(24).toString("base64url"),
          expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        await tx
          .insert(socialPersonCodes)
          .values({ userId: actor, codeHash: codeHash(code), expiresAt })
          .onConflictDoUpdate({
            target: socialPersonCodes.userId,
            set: { codeHash: codeHash(code), expiresAt },
          });
        return { code, expiresAt: expiresAt.toISOString() };
      }),
    );
  },
  async resolvePersonCode(actor: string, code: string) {
    requireTogether(/^[A-Za-z0-9_-]{32}$/.test(code), "NOT_FOUND", 404);
    const [initial] = await getDb()
      .select()
      .from(socialPersonCodes)
      .where(eq(socialPersonCodes.codeHash, codeHash(code)))
      .limit(1);
    requireTogether(initial, "NOT_FOUND", 404);
    return withActors([actor, initial.userId], async (tx) => {
      requireTogether(
        await currentCode(tx, initial.userId, code),
        "NOT_FOUND",
        404,
      );
      requireTogether(
        await canInteract(tx, actor, initial.userId),
        "NOT_FOUND",
        404,
      );
      await targetExists(tx, actor, initial.userId);
      const [person] = await tx
        .select({
          userId: profiles.id,
          displayName: profiles.fullName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(profiles)
        .where(eq(profiles.id, initial.userId));
      return person;
    });
  },
  profile(actor: string, key: string, discoverable: boolean) {
    return withActors([actor], (tx) =>
      replayMutation(tx, actor, "profile", key, { discoverable }, async () => {
        await tx
          .insert(socialProfiles)
          .values({ userId: actor, discoverable })
          .onConflictDoUpdate({
            target: socialProfiles.userId,
            set: { discoverable },
          });
        return { discoverable };
      }),
    );
  },
  people(actor: string, q: string, limit = 20, cursor?: string) {
    return withActors([actor], async (tx) => {
      q = q.trim();
      requireTogether(q.length >= 2 && q.length <= 100, "INVALID_QUERY", 400);

      const scope = `people:${q}`;
      const after = pagePosition(actor, scope, cursor);
      const data = await tx
        .select({
          userId: profiles.id,
          displayName: profiles.fullName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(profiles)
        .innerJoin(socialProfiles, eq(socialProfiles.userId, profiles.id))
        .where(
          and(
            eq(socialProfiles.discoverable, true),
            isNull(profiles.deletedAt),
            ne(profiles.id, actor),
            gt(profiles.id, after),
            ilike(profiles.fullName, `%${q.replace(/[\\%_]/g, "\\$&")}%`),
            sql`not exists (select 1 from social_blocks b where (b.actor_id = ${actor} and b.subject_id = ${profiles.id}) or (b.subject_id = ${actor} and b.actor_id = ${profiles.id}))`,
            sql`not exists (select 1 from friendships f where f.status = 'blocked' and ((f.user_id = ${actor} and f.friend_id = ${profiles.id}) or (f.friend_id = ${actor} and f.user_id = ${profiles.id})))`,
          ),
        )
        .orderBy(profiles.id)
        .limit(limit + 1);
      return {
        data: data.slice(0, limit),
        nextCursor:
          data.length > limit
            ? nextPage(actor, scope, data[limit - 1].userId)
            : null,
      };
    });
  },
  list(
    actor: string,
    status: "pending" | "accepted",
    limit = 20,
    cursor?: string,
  ) {
    return withActors([actor], async (tx) => {
      const scope = `relationships:${status}`;
      const data = await tx
        .select()
        .from(friendships)
        .where(
          and(
            or(eq(friendships.userId, actor), eq(friendships.friendId, actor)),
            eq(friendships.status, status),
            gt(friendships.id, pagePosition(actor, scope, cursor)),
          ),
        )
        .orderBy(friendships.id)
        .limit(limit + 1);
      const visible = [];
      for (const row of data.slice(0, limit))
        if (await canInteract(tx, row.userId, row.friendId)) {
          const other = row.userId === actor ? row.friendId : row.userId;
          const [person] = await tx
            .select({
              userId: profiles.id,
              displayName: profiles.fullName,
              avatarUrl: profiles.avatarUrl,
            })
            .from(profiles)
            .where(and(eq(profiles.id, other), isNull(profiles.deletedAt)))
            .limit(1);
          if (person)
            visible.push({
              ...row,
              person,
              // One yes or no, never why (PER-253).
              ...(status === "accepted"
                ? {
                    canReceiveOnePhoneWorkout: await canReceiveOnePhoneWorkout(
                      tx,
                      other,
                      actor,
                    ),
                  }
                : {}),
            });
        }
      return {
        data: visible,
        nextCursor:
          data.length > limit
            ? nextPage(actor, scope, data[limit - 1].id)
            : null,
      };
    });
  },
  /** The people this account has blocked, newest id last (PER-60 Together settings). */
  blocked(actor: string, limit = 20, cursor?: string) {
    return withActors([actor], async (tx) => {
      const scope = "blocks";
      const rows = await tx
        .select({
          userId: profiles.id,
          displayName: profiles.fullName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(socialBlocks)
        .innerJoin(profiles, eq(profiles.id, socialBlocks.subjectId))
        .where(
          and(
            eq(socialBlocks.actorId, actor),
            gt(socialBlocks.subjectId, pagePosition(actor, scope, cursor)),
          ),
        )
        .orderBy(socialBlocks.subjectId)
        .limit(limit + 1);
      return {
        data: rows.slice(0, limit),
        nextCursor:
          rows.length > limit
            ? nextPage(actor, scope, rows[limit - 1].userId)
            : null,
      };
    });
  },
  async request(
    actor: string,
    target: string,
    key: string,
    personCode?: string,
  ) {
    let notification: AppNotification | undefined;
    const result = await withActors([actor, target], async (tx) => {
      await targetExists(tx, actor, target);
      requireTogether(await canInteract(tx, actor, target), "FORBIDDEN", 403);
      const [visible] = await tx
        .select()
        .from(socialProfiles)
        .where(eq(socialProfiles.userId, target));
      requireTogether(
        visible?.discoverable ||
          (personCode && (await currentCode(tx, target, personCode))),
        "NOT_FOUND",
        404,
      );
      return replayMutation(
        tx,
        actor,
        "request",
        key,
        {
          userId: target,
        },
        async () => {
          const [existing] = await tx
            .select()
            .from(friendships)
            .where(pair(actor, target))
            .limit(1);
          if (existing)
            return { requestId: existing.id, status: existing.status };
          const [row] = await tx
            .insert(friendships)
            .values({
              userId: [actor, target].sort()[0],
              friendId: [actor, target].sort()[1],
              initiatedBy: actor,
              status: "pending",
            })
            .returning();
          notification = await new NotificationRepository().create(
            target,
            {
              type: "friend_request",
              title: "Training partner request",
              message:
                "You have a new training partner request. Review it in Persistence.",
              // The id lets an open app show this request at once (PER-253).
              data: {
                deepLink: "/(app)/together/partners",
                requestId: row.id,
              },
              relatedEntityType: "friendship",
              relatedEntityId: row.id,
            },
            tx,
          );
          return { requestId: row.id, status: row.status };
        },
      );
    });
    // The row commits with the request. Only the first creation attempts push;
    // retries and already-existing relationships never send duplicates.
    if (notification)
      await new NotificationDispatcher().dispatchExisting(target, notification);
    return result;
  },
  async decision(
    actor: string,
    id: string,
    key: string,
    decision: "accept" | "reject",
  ) {
    let [initial] = await getDb()
      .select()
      .from(friendships)
      .where(eq(friendships.id, id));
    if (!initial) {
      const [deleted] = await getDb()
        .select()
        .from(socialRequestDecisions)
        .where(eq(socialRequestDecisions.id, id));
      if (deleted)
        initial = {
          ...deleted,
          status: "pending",
          createdAt: null,
          updatedAt: null,
        };
    }
    requireTogether(
      initial &&
        initial.initiatedBy !== actor &&
        [initial.userId, initial.friendId].includes(actor),
      "NOT_FOUND",
      404,
    );
    return withActors([initial.userId, initial.friendId], async (tx) => {
      requireTogether(
        await canInteract(tx, initial.userId, initial.friendId),
        "FORBIDDEN",
        403,
      );
      const [current] = await tx
        .select()
        .from(friendships)
        .where(eq(friendships.id, id));

      return replayMutation(
        tx,
        actor,
        `decision:${id}`,
        key,
        { decision },
        async () => {
          requireTogether(current?.status === "pending", "INVALID_STATE", 409);
          if (decision === "accept")
            await tx
              .update(friendships)
              .set({ status: "accepted", updatedAt: new Date() })
              .where(eq(friendships.id, id));
          else {
            await tx
              .insert(socialRequestDecisions)
              .values({
                id: current.id,
                userId: current.userId,
                friendId: current.friendId,
                initiatedBy: current.initiatedBy,
              })
              .onConflictDoNothing();
            await tx.delete(friendships).where(eq(friendships.id, id));
          }
          return {
            requestId: id,
            status: decision === "accept" ? "accepted" : "rejected",
          };
        },
      );
    });
  },
  remove(actor: string, target: string, key: string) {
    return withActors([actor, target], async (tx) => {
      await targetExists(tx, actor, target);
      const [relationship] = await tx
        .select({ id: friendships.id })
        .from(friendships)
        .where(
          and(
            pair(actor, target),
            or(
              eq(friendships.status, "accepted"),
              eq(friendships.status, "pending"),
            ),
          ),
        )
        .limit(1);
      const [receipt] = await tx
        .select({ key: togetherReceipts.key })
        .from(togetherReceipts)
        .where(
          and(
            eq(togetherReceipts.actorId, actor),
            eq(togetherReceipts.route, `remove:${target}`),
            eq(togetherReceipts.key, key),
          ),
        )
        .limit(1);
      requireTogether(relationship || receipt, "NOT_FOUND", 404);
      return replayMutation(
        tx,
        actor,
        `remove:${target}`,
        key,
        {},
        async () => {
          await invalidate(tx, actor, target, "friend_removed");
          return { removed: true };
        },
      );
    });
  },
  block(actor: string, target: string, key: string, blocked: boolean) {
    return withActors([actor, target], async (tx) => {
      await targetExists(tx, actor, target);
      return replayMutation(
        tx,
        actor,
        `block:${target}:${blocked}`,
        key,
        {},
        async () => {
          if (blocked) {
            await tx
              .insert(socialBlocks)
              .values({ actorId: actor, subjectId: target })
              .onConflictDoNothing();
            await invalidate(tx, actor, target, "block");
          } else {
            await tx
              .delete(friendships)
              .where(
                and(
                  pair(actor, target),
                  eq(friendships.status, "blocked"),
                  eq(friendships.initiatedBy, actor),
                ),
              );
            await tx
              .delete(socialBlocks)
              .where(
                and(
                  eq(socialBlocks.actorId, actor),
                  eq(socialBlocks.subjectId, target),
                ),
              );
          }
          return { blocked };
        },
      );
    });
  },
  report(
    actor: string,
    key: string,
    body: {
      subjectUserId: string;
      context: "together" | "coach";
      resourceId?: string;
      reason: string;
      details?: string;
    },
  ) {
    return withActors([actor, body.subjectUserId], async (tx) => {
      await targetExists(tx, actor, body.subjectUserId);
      const { canReportTogether } =
        await import("../together/togetherRepository");
      const authorized =
        body.context === "together"
          ? await canReportTogether(
              tx,
              actor,
              body.subjectUserId,
              body.resourceId,
            )
          : !!(
              await tx
                .select()
                .from(ptClientRelationships)
                .where(
                  and(
                    or(
                      and(
                        eq(ptClientRelationships.trainerId, actor),
                        eq(ptClientRelationships.clientId, body.subjectUserId),
                      ),
                      and(
                        eq(ptClientRelationships.clientId, actor),
                        eq(ptClientRelationships.trainerId, body.subjectUserId),
                      ),
                    ),
                    body.resourceId
                      ? eq(ptClientRelationships.id, body.resourceId)
                      : undefined,
                  ),
                )
                .limit(1)
            ).length;
      requireTogether(authorized, "NOT_FOUND", 404);
      return replayMutation(tx, actor, "report", key, body, async () => {
        const [row] = await tx
          .insert(socialReports)
          .values({
            actorId: actor,
            subjectId: body.subjectUserId,
            context: body.context,
            resourceId: body.resourceId,
            reason: body.reason,
            details: body.details,
          })
          .returning({ id: socialReports.id });
        return { reportId: row.id };
      });
    });
  },
  moderation(actor: string, limit = 20, cursor?: string) {
    return withActors([actor], async (tx) => {
      const scope = "moderation";
      const data = await tx
        .select()
        .from(socialReports)
        .where(gt(socialReports.id, pagePosition(actor, scope, cursor)))
        .orderBy(socialReports.id)
        .limit(limit + 1);
      return {
        data: data.slice(0, limit),
        nextCursor:
          data.length > limit
            ? nextPage(actor, scope, data[limit - 1].id)
            : null,
      };
    });
  },
};
