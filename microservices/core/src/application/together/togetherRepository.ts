import { createHmac } from "node:crypto";
import { and, eq, inArray, gt, asc, isNull, or, sql } from "drizzle-orm";
import { getDb } from "@persistence/db/client";
import { DEFAULT_LANGUAGE, type Language } from "@persistence/i18n";
import {
  togetherSessions as sessions,
  togetherParticipants as participants,
  togetherInvites as invites,
  togetherJoinRequests as requests,
  togetherCommands as commands,
  togetherEvents as events,
  togetherJobs as jobs,
  togetherTickets as tickets,
  togetherConnections as connections,
  exercises,
  profiles,
  workoutSessions,
  type TogetherPlan,
  type TogetherExecution,
  type TogetherExerciseDefinition,
} from "@persistence/db";
import {
  withActors,
  requireTogether,
  clientIsoTime,
  assertTogetherPaid,
  assertActorActive,
  replayMutation,
  enforceRateLimit,
  requestHash,
  type TogetherTx,
  TogetherError,
  newSessionCode,
} from "./shared";
import { canInteract, areFriends } from "../social/socialRepository";
import type { TogetherCommand } from "./types";
import { evaluateTogetherEligibility } from "../entitlement/togetherEligibility";
import { pagePosition, nextPage } from "../social/pagination";
import {
  togetherDefinition,
  togetherDefinitionColumns,
} from "./exerciseRecording";
import {
  ExerciseRepository,
  translatedNames,
} from "../repositories/exerciseRepository";
import { placesRepository } from "../places/placesRepository";
import { readPreviousValues } from "./previousValues";
export const hashTogether = requestHash;
function secretToken(actor: string, route: string, key: string) {
  const secret = process.env.TOGETHER_TOKEN_SECRET;
  requireTogether(secret && secret.length >= 32, "UNAVAILABLE", 503);
  return createHmac("sha256", secret)
    .update(JSON.stringify([actor, route, key]))
    .digest("base64url");
}
const MAX_PARTICIPANTS = 4;
type JoinRequest = typeof requests.$inferSelect;
type Session = typeof sessions.$inferSelect;
type Participant = typeof participants.$inferSelect;
/** Every completed set of `old` is completed in `next`, by set id (PER-250). */
const carried = (old: TogetherExecution, next: TogetherExecution) => {
  const sets = new Set(
    next.exercises.flatMap((e) =>
      e.sets.filter((set) => set.completed).map((set) => set.setId),
    ),
  );
  return old.exercises.every((e) =>
    e.sets.every((set) => !set.completed || sets.has(set.setId)),
  );
};
const memberWhere = (id: string, uid: string) =>
  and(eq(participants.sessionId, id), eq(participants.userId, uid));
export async function canReportTogether(
  tx: TogetherTx,
  actor: string,
  subject: string,
  id?: string,
) {
  if (!id) return false;
  const members = await tx
    .select()
    .from(participants)
    .where(eq(participants.sessionId, id));
  return (
    members.some((p) => p.userId === actor) &&
    members.some((p) => p.userId === subject)
  );
}
export async function revokePair(
  tx: TogetherTx,
  a: string,
  b: string,
  reason: "block" | "friend_removed",
) {
  {
    const hosted = await tx
      .select()
      .from(sessions)
      .where(inArray(sessions.hostId, [a, b]))
      .orderBy(asc(sessions.id))
      .for("update");
    for (const session of hosted) {
      const removed = session.hostId === a ? b : a;
      const offers = await tx
        .select()
        .from(invites)
        .where(
          and(
            eq(invites.sessionId, session.id),
            ...(reason === "friend_removed"
              ? [eq(invites.audience, "friends")]
              : []),
            eq(invites.consumed, false),
          ),
        );
      for (const offer of offers)
        if (!offer.revokedFor.includes(removed))
          await tx
            .update(invites)
            .set({ revokedFor: [...offer.revokedFor, removed] })
            .where(eq(invites.id, offer.id));
      await tx
        .update(requests)
        .set({ status: "rejected" })
        .where(
          and(
            eq(requests.sessionId, session.id),
            eq(requests.userId, removed),
            eq(requests.status, "pending"),
            ...(reason === "block" || session.audience === "friends"
              ? []
              : [
                  inArray(
                    requests.inviteId,
                    offers.map((i) => i.id),
                  ),
                ]),
          ),
        );
    }
    if (reason === "friend_removed") return;
  }
  const memberships = await tx
    .select()
    .from(participants)
    .where(
      and(
        inArray(participants.userId, [a, b]),
        eq(participants.removedFromRoster, false),
      ),
    );
  const ids = [
    ...new Set(
      memberships
        .filter((p) =>
          memberships.some(
            (q) => q.sessionId === p.sessionId && q.userId !== p.userId,
          ),
        )
        .map((p) => p.sessionId),
    ),
  ].sort();
  for (const id of ids) {
    await tx.select().from(sessions).where(eq(sessions.id, id)).for("update");
    if (reason === "block") {
      await tx
        .update(sessions)
        .set({ collaborationRevoked: true })
        .where(eq(sessions.id, id));
      await tx
        .update(participants)
        .set({
          allowPartnerLogging: false,
          delegationGeneration: sql`${participants.delegationGeneration}+1`,
        })
        .where(eq(participants.sessionId, id));
      await tx
        .update(connections)
        .set({ revoked: true })
        .where(eq(connections.sessionId, id));
    }
    await tx
      .update(invites)
      .set({ revoked: true })
      .where(and(eq(invites.sessionId, id), eq(invites.consumed, false)));
    await tx
      .update(requests)
      .set({ status: "rejected" })
      .where(
        and(
          eq(requests.sessionId, id),
          eq(requests.status, "pending"),
          inArray(requests.userId, [a, b]),
        ),
      );
  }
}
export class TogetherRepository {
  async processJob(id: string, userId: string) {
    const { processTogetherJob } = await import("./recording");
    return processTogetherJob(id, userId);
  }
  private async transaction<T>(
    actor: string,
    id: string,
    action: (tx: TogetherTx, s: Session, ps: Participant[]) => Promise<T>,
    extra: string[] = [],
  ): Promise<T> {
    const db = getDb();
    const known = await db
      .select({ userId: participants.userId })
      .from(participants)
      .where(eq(participants.sessionId, id));
    const result = await withActors(
      [actor, ...known.map((p) => p.userId), ...extra],
      async (tx) => {
        await assertActorActive(tx, actor);
        const [s] = await tx
          .select()
          .from(sessions)
          .where(eq(sessions.id, id))
          .for("update");
        requireTogether(s, "NOT_FOUND", 404);
        const ps = await tx
          .select()
          .from(participants)
          .where(eq(participants.sessionId, id));
        // Observe loss of shared access before a mutation savepoint. A denied
        // mutation must not roll back the durable revocation it just observed.
        await this.live(tx, s, ps);
        try {
          return {
            ok: true as const,
            value: await tx.transaction((inner) => action(inner, s, ps)),
          };
        } catch (error) {
          return { ok: false as const, error };
        }
      },
    );
    if (!result.ok) throw result.error;
    return result.value;
  }
  private member(ps: Participant[], actor: string) {
    const p = ps.find((p) => p.userId === actor);
    requireTogether(p, "NOT_FOUND", 404);
    return p;
  }
  /**
   * Whether the session is still open to join by its audience alone (PER-60).
   * The listing deadline an older app sends ("for 15 minutes") once ended the
   * whole session; now it ends only the listing, so it must also close the
   * audience route in, or someone holding the session ID could still join.
   * Only the request is gated: the host approving one is a deliberate choice.
   */
  private listed(s: Session) {
    return !s.listedUntil || s.listedUntil > new Date();
  }
  private async live(tx: TogetherTx, s: Session, ps: Participant[]) {
    if (s.collaborationRevoked) return false;
    let valid =
      !!s.hostId &&
      s.state === "active" &&
      !ps.some((p) => p.leftAt && !p.removedFromRoster) &&
      s.expiresAt > new Date();
    if (valid)
      for (const p of ps.filter((p) => !p.removedFromRoster)) {
        if (!(await evaluateTogetherEligibility(tx, p.userId))) {
          valid = false;
          break;
        }
        for (const q of ps.filter((p) => !p.removedFromRoster))
          if (
            p.userId !== q.userId &&
            !(await canInteract(tx, p.userId, q.userId))
          ) {
            valid = false;
            break;
          }
      }
    if (!valid) {
      s.collaborationRevoked = true;
      await tx
        .update(sessions)
        .set({ collaborationRevoked: true })
        .where(eq(sessions.id, s.id));
      await tx
        .update(participants)
        .set({
          allowPartnerLogging: false,
          delegationGeneration: sql`${participants.delegationGeneration}+1`,
        })
        .where(eq(participants.sessionId, s.id));
      await tx
        .update(connections)
        .set({ revoked: true })
        .where(eq(connections.sessionId, s.id));
      await tx
        .update(invites)
        .set({ revoked: true })
        .where(eq(invites.sessionId, s.id));
      for (const p of ps) {
        p.allowPartnerLogging = false;
        p.delegationGeneration++;
      }
    }
    return valid;
  }
  private async snapshotIn(
    tx: TogetherTx,
    s: Session,
    ps: Participant[],
    actor: string,
    language: Language = DEFAULT_LANGUAGE,
  ) {
    const own = this.member(ps, actor);
    const live = await this.live(tx, s, ps);
    const shared = live && !own.leftAt;
    const people = await tx
      .select({
        userId: profiles.id,
        displayName: profiles.fullName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(profiles)
      .where(
        inArray(
          profiles.id,
          (shared ? ps : [own]).map((p) => p.userId),
        ),
      );
    // Library exercises only: a partner's custom one stays as it was shared.
    const names = await translatedNames(
      tx,
      (shared ? ps : [own]).flatMap((p) => Object.keys(p.exerciseDefinitions)),
      language,
    );
    return {
      sessionId: s.id,
      state: s.state,
      sharingActive: shared,
      continuation: !shared && own.status === "active" ? "solo" : null,
      hostId: s.hostId,
      /** Only the host shares the code (PER-60). */
      code: s.hostId === actor ? (s.code ?? null) : null,
      /** Who can join, for the host's settings after a restart (PER-60). */
      audience: s.hostId === actor ? s.audience : null,
      /** When the session ends, sent back as the host's listing deadline (PER-60). */
      endsAt: s.hostId === actor ? s.expiresAt.toISOString() : null,
      revision: s.revision,
      planVersion: s.planVersion,
      plan: shared ? s.plan : (own.frozenPlan ?? s.plan),
      participants: (shared ? ps.filter((p) => !p.leftAt) : [own]).map((p) => ({
        userId: p.userId,
        displayName:
          people.find((person) => person.userId === p.userId)?.displayName ??
          null,
        avatarUrl:
          people.find((person) => person.userId === p.userId)?.avatarUrl ??
          null,
        status: p.status,
        progress: p.execution.exercises.map((e) => ({
          planExerciseId: e.planExerciseId,
          completedSets: e.sets.filter((set) => set.completed).length,
          skipped: e.skipped,
        })),
        ownRevision: p.ownRevision,
        delegationGeneration: p.delegationGeneration,
        allowPartnerLogging: p.allowPartnerLogging,
        execution:
          p.userId === actor ||
          (shared &&
            own.status === "active" &&
            this.effectiveNumbersRecipients(s, ps, p).includes(actor))
            ? p.execution
            : null,
        numbersAvailable:
          p.userId === actor ||
          (shared &&
            own.status === "active" &&
            this.effectiveNumbersRecipients(s, ps, p).includes(actor)),
        previousValuesAvailable:
          p.userId === actor ||
          (shared &&
            own.status === "active" &&
            p.status === "active" &&
            p.previousRecipientIds.includes(actor)),
        ...(p.userId === actor
          ? {
              numbersConsent: {
                version: p.numbersConsentVersion,
                recipientIds: this.effectiveNumbersRecipients(s, ps, p),
              },
              previousConsent: {
                version: p.previousConsentVersion,
                recipientIds: this.effectivePreviousRecipients(s, ps, p),
              },
            }
          : {}),
        exerciseCatalog: Object.fromEntries(
          Object.entries(p.exerciseDefinitions).map(([id, definition]) => [
            id,
            {
              name: names.get(id) ?? definition.name,
              category: definition.category,
              primaryMuscles: definition.primaryMuscles,
            },
          ]),
        ),
        ...(p.userId === actor ? { historyId: p.historyId } : {}),
      })),
      completion: {
        status: own.status,
        historyId: own.historyId,
        ownRevision: own.ownRevision,
        recoveryMayBePending: !shared,
      },
    };
  }
  /**
   * Checks and snapshots the definitions of exercises a session carries.
   * Every viewer must be able to see each exercise in their own library,
   * except one created by `sharedBy`: the member whose plan (the host) or
   * own execution (a substitute) carries it. Its definition is shared with
   * the session's other admitted members (PER-60), only by copying it into
   * their participant rows; it never changes who can see the exercise
   * outside the session.
   */
  private async definitions(
    tx: TogetherTx,
    ids: string[],
    viewers: string[],
    existing: Record<string, TogetherExerciseDefinition> = {},
    sharedBy?: string | null,
  ) {
    const unique = [...new Set(ids)];
    const result = { ...existing };
    for (const id of unique) {
      const [source] = await tx
        .select(togetherDefinitionColumns)
        .from(exercises)
        .where(eq(exercises.id, id))
        .for("key share");
      requireTogether(source, "INVALID_SCHEMA", 400);
      const shared = !!sharedBy && source.createdBy === sharedBy;
      for (const viewer of shared ? [] : viewers) {
        const [visible] = await tx
          .select({ id: exercises.id })
          .from(exercises)
          .where(
            and(
              eq(exercises.id, id),
              new ExerciseRepository().buildVisibilityCondition(viewer),
            ),
          );
        requireTogether(visible, "INVALID_SCHEMA", 400);
      }
      result[id] ??= togetherDefinition(source);
    }
    return result;
  }
  /** Only the host authors a plan, so only the host's own exercises in it are shared. */
  private async planValid(
    tx: TogetherTx,
    plan: TogetherPlan,
    viewers: string[],
    host?: string | null,
  ) {
    requireTogether(
      new Set(plan.exercises.map((e) => e.planExerciseId)).size ===
        plan.exercises.length,
      "INVALID_SCHEMA",
      400,
    );
    return this.definitions(
      tx,
      plan.exercises.map((e) => e.exerciseId),
      viewers,
      {},
      host,
    );
  }
  private executionValid(plan: TogetherPlan, execution: TogetherExecution) {
    requireTogether(
      new Set(execution.exercises.map((e) => e.planExerciseId)).size ===
        execution.exercises.length,
      "INVALID_SCHEMA",
      400,
    );
    for (const e of execution.exercises) {
      requireTogether(
        plan.exercises.some((p) => p.planExerciseId === e.planExerciseId) &&
          new Set(e.sets.map((s) => s.setId)).size === e.sets.length,
        "INVALID_SCHEMA",
        400,
      );
      // Empty rows (never completed) are shared too; only a logged set locks
      // the exercise against substitution (PER-60).
      e.everAcknowledged = e.sets.some((set) => set.completed);
    }
  }
  /** Memberships that still hold this account's one unfinished seat. */
  private async unfinished(tx: TogetherTx, uid: string) {
    const rows = await tx
      .select({ member: participants, session: sessions })
      .from(participants)
      .innerJoin(sessions, eq(sessions.id, participants.sessionId))
      .where(
        and(
          eq(participants.userId, uid),
          inArray(participants.status, ["active", "finalizing"]),
        ),
      );
    const now = new Date();
    // Out of the shared session: it closed or expired, collaboration was
    // revoked for good (live() never restores it), or this member left it
    // (stopped sharing, left or was removed: `leftAt`/`removedFromRoster`).
    // What remains is private continuation only they can reach. A member
    // who pressed Finish (`finalizing`) is done in any session, live or not:
    // only their recording is outstanding, and free() records it in-request.
    return rows.map(({ member, session }) => ({
      member,
      ended:
        member.status === "finalizing" ||
        session.state === "closed" ||
        session.expiresAt <= now ||
        session.collaborationRevoked ||
        !!member.leftAt ||
        member.removedFromRoster,
    }));
  }
  /**
   * Finish a membership left `active` in a session that has closed or expired
   * exactly as Finish does: completed sets go to `finalizing` with a recording
   * job, an empty one is `finished_empty`. Once nobody is left active in the
   * session it is closed, as Finish does.
   */
  private async finishEnded(
    tx: TogetherTx,
    member: Participant,
    recorded = true,
  ) {
    const [s] = await tx
      .select()
      .from(sessions)
      .where(eq(sessions.id, member.sessionId))
      .for("update");
    if (recorded) await this.finalizeParticipant(tx, s, member);
    else await this.releaseUnrecorded(tx, s, member);
    const open = await tx
      .select({ userId: participants.userId })
      .from(participants)
      .where(
        and(
          eq(participants.sessionId, s.id),
          eq(participants.status, "active"),
        ),
      );
    if (!open.length && s.state !== "closed")
      await tx
        .update(sessions)
        .set({ state: "closed" })
        .where(eq(sessions.id, s.id));
  }
  /**
   * PER-250: the same workout restarted in a new session that carries every
   * set. Its old membership is settled as `finished_empty` (finished, nothing
   * recorded), as discard does, so the new session's Finish records those
   * sets once. Only this member's own row changes.
   */
  private async releaseUnrecorded(
    tx: TogetherTx,
    s: Session,
    member: Participant,
  ) {
    member.status = "finished_empty";
    member.frozenPlan ??= s.plan;
    member.allowPartnerLogging = false;
    member.delegationGeneration++;
    await tx
      .update(participants)
      .set({
        status: member.status,
        frozenPlan: member.frozenPlan,
        allowPartnerLogging: false,
        delegationGeneration: member.delegationGeneration,
      })
      .where(memberWhere(s.id, member.userId));
    if (!member.removedFromRoster)
      await this.emit(tx, s, {
        type: "participant_finished",
        userId: member.userId,
        status: member.status,
      });
  }
  /** Records a finalizing workout inside `tx` (lazy, as processJob is). */
  private async recordIn(tx: TogetherTx, id: string, uid: string) {
    const { recordTogetherJob } = await import("./recording");
    await recordTogetherJob(tx, id, uid);
  }
  /**
   * One live Together session per account. Only a membership still `active`
   * in a live shared session refuses, with ACTIVE_SESSION_EXISTS; a finished
   * one (`finalizing`) waiting on the recording worker does not.
   *
   * PER-248: closing a session, stopping sharing, leaving the roster or
   * expiry leave the athlete's own workout `active` on purpose, so they can
   * carry on privately and Finish later. With `take`, called immediately
   * before the new membership is written and after every other check, that
   * leftover is over: it is finished exactly as Finish does
   * (`finalizeParticipant`) and its completed sets recorded to history, all in
   * this same transaction. A refused request therefore never ends a private
   * workout, and a later failure rolls the finish back with it. A recording
   * that fails refuses with RESULT_PENDING, leaving the leftover as it was.
   * This also releases accounts stuck before the fix, with no migration.
   *
   * PER-250: `replaces` names the session a new start replaces with the same
   * workout, and the execution it starts with. That one leftover, when it is
   * this account's ended `active` membership and every completed set it holds
   * is carried into the new execution (by set id), is settled without
   * recording, so the sets are recorded once. Anything less is recorded as
   * above: a duplicate entry is better than a lost set.
   */
  private async free(
    tx: TogetherTx,
    uid: string,
    take = true,
    replaces?: { sessionId?: string; execution: TogetherExecution },
  ) {
    const rows = await this.unfinished(tx, uid);
    requireTogether(
      rows.every((r) => r.ended),
      "ACTIVE_SESSION_EXISTS",
      409,
    );
    if (!take) return;
    for (const { member } of rows) {
      if (member.status === "active")
        await this.finishEnded(
          tx,
          member,
          !(
            replaces?.sessionId === member.sessionId &&
            carried(member.execution, replaces.execution)
          ),
        );
      if (member.status !== "finalizing") continue;
      try {
        await tx.transaction((inner) =>
          this.recordIn(inner, member.sessionId, uid),
        );
      } catch {
        throw new TogetherError("RESULT_PENDING", 409, "Result pending");
      }
    }
  }
  private async emit(tx: TogetherTx, s: Session, event: unknown) {
    s.revision++;
    await tx
      .update(sessions)
      .set({ revision: s.revision })
      .where(eq(sessions.id, s.id));
    await tx
      .insert(events)
      .values({ sessionId: s.id, revision: s.revision, event });
  }
  async create(
    actor: string,
    key: string,
    body: {
      clientDraftId: string;
      startedAt?: string;
      plan: TogetherPlan;
      ownExecution: TogetherExecution;
      /** PER-250: the ended session this same workout restarts from. */
      replacesSessionId?: string;
    },
    language: Language = DEFAULT_LANGUAGE,
  ) {
    return withActors([actor], async (tx) => {
      await assertTogetherPaid(tx, actor);
      // A phone a little ahead of this server is clamped to now (PER-60).
      const startedAt = clientIsoTime(body.startedAt);
      const result = await replayMutation(
        tx,
        actor,
        "create",
        key,
        body,
        async () => {
          const [old] = await tx
            .select()
            .from(sessions)
            .where(
              and(
                eq(sessions.hostId, actor),
                eq(sessions.clientDraftId, body.clientDraftId),
              ),
            );
          if (old) {
            requireTogether(
              old.promotionHash === hashTogether(body),
              "IDEMPOTENCY_MISMATCH",
              409,
            );
            return { sessionId: old.id };
          }

          // Every refusal comes first; free() takes the seat last (PER-248).
          await this.free(tx, actor, false);
          const solo = await tx
            .select()
            .from(workoutSessions)
            .where(
              and(
                eq(workoutSessions.userId, actor),
                eq(workoutSessions.clientSessionId, body.clientDraftId),
              ),
            );
          requireTogether(!solo.length, "INVALID_STATE", 409);
          const exerciseDefinitions = await this.planValid(tx, body.plan, [
            actor,
          ]);
          const execution = structuredClone(body.ownExecution);
          this.executionValid(body.plan, execution);
          for (const e of execution.exercises) {
            if (e.substituteExerciseId)
              Object.assign(
                exerciseDefinitions,
                await this.definitions(tx, [e.substituteExerciseId], [actor]),
              );
          }
          await this.free(tx, actor, true, {
            sessionId: body.replacesSessionId,
            execution,
          });
          // PER-60: a six-character join code, unique among active sessions.
          let code = newSessionCode();
          for (let attempt = 0; attempt < 5; attempt++) {
            const [taken] = await tx
              .select({ id: sessions.id })
              .from(sessions)
              .where(
                and(eq(sessions.code, code), eq(sessions.state, "active")),
              );
            if (!taken) break;
            code = newSessionCode();
          }
          const [s] = await tx
            .insert(sessions)
            .values({
              hostId: actor,
              clientDraftId: body.clientDraftId,
              promotionHash: hashTogether(body),
              plan: body.plan,
              code,
              expiresAt: new Date(Date.now() + 4 * 3600000),
            })
            .returning();
          await tx
            .insert(participants)
            .values({
              sessionId: s.id,
              userId: actor,
              originalStartedAt: startedAt ?? s.createdAt,
              execution,
              exerciseDefinitions,
              consentVersion: "together-v1",
            })
            .returning();
          return { sessionId: s.id };
        },
      );
      const [session] = await tx
        .select()
        .from(sessions)
        .where(eq(sessions.id, result.sessionId))
        .for("update");
      const members = await tx
        .select()
        .from(participants)
        .where(eq(participants.sessionId, result.sessionId));
      return {
        sessionId: session.id,
        code: session.code,
        revision: session.revision,
        snapshot: await this.snapshotIn(tx, session, members, actor, language),
      };
    });
  }
  async active(actor: string) {
    return {
      data: await getDb()
        .select({
          sessionId: participants.sessionId,
          status: participants.status,
        })
        .from(participants)
        .where(
          and(
            eq(participants.userId, actor),
            inArray(participants.status, ["active", "finalizing"]),
          ),
        ),
    };
  }
  async snapshot(
    actor: string,
    id: string,
    language: Language = DEFAULT_LANGUAGE,
  ) {
    return this.transaction(actor, id, (tx, s, ps) =>
      this.snapshotIn(tx, s, ps, actor, language),
    );
  }
  async invite(
    actor: string,
    id: string,
    key: string,
    body: { expiresInMinutes: 15 },
  ) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      requireTogether(
        s.hostId === actor &&
          this.member(ps, actor).status === "active" &&
          (await this.live(tx, s, ps)),
        "FORBIDDEN",
        403,
      );
      await assertTogetherPaid(tx, actor);
      const token = secretToken(actor, `invite:${id}`, key);
      const receipt = await replayMutation(
        tx,
        actor,
        `invite:${id}`,
        key,
        body,
        async () => {
          await enforceRateLimit(tx, actor, "invite");
          await tx
            .update(invites)
            .set({ revoked: true })
            .where(eq(invites.sessionId, id));
          const expiresAt = new Date(
            Math.min(s.expiresAt.getTime(), Date.now() + 15 * 60000),
          );
          const [row] = await tx
            .insert(invites)
            .values({
              sessionId: id,
              tokenHash: hashTogether(token),
              audience: s.audience,
              expiresAt,
            })
            .returning();
          return { tokenId: row.id, expiresAt: expiresAt.toISOString() };
        },
      );
      return { ...receipt, token };
    });
  }
  async revokeInvite(actor: string, id: string, tokenId: string, key: string) {
    return this.transaction(actor, id, async (tx, s) => {
      requireTogether(s.hostId === actor, "FORBIDDEN", 403);
      return replayMutation(
        tx,
        actor,
        `revokeInvite:${id}:${tokenId}`,
        key,
        {},
        async () => {
          await tx
            .update(invites)
            .set({ revoked: true })
            .where(and(eq(invites.id, tokenId), eq(invites.sessionId, id)));
          return { revoked: true };
        },
      );
    });
  }
  private async canJoinMembers(
    tx: TogetherTx,
    ps: Participant[],
    actor: string,
  ) {
    for (const member of ps.filter((p) => !p.removedFromRoster))
      if (
        member.userId !== actor &&
        !(await canInteract(tx, actor, member.userId))
      )
        return false;
    return true;
  }
  private async approveJoin(
    tx: TogetherTx,
    s: Session,
    ps: Participant[],
    r: JoinRequest,
  ) {
    requireTogether(
      await this.canJoinMembers(tx, ps, r.userId),
      "FORBIDDEN",
      403,
    );
    requireTogether(
      ps.filter((p) => !p.removedFromRoster).length < MAX_PARTICIPANTS,
      "SESSION_FULL",
      409,
    );
    await this.free(tx, r.userId, false);
    if (r.inviteId) {
      const [invite] = await tx
        .select()
        .from(invites)
        .where(eq(invites.id, r.inviteId));
      requireTogether(
        invite &&
          !invite.revoked &&
          !invite.revokedFor.includes(r.userId) &&
          (invite.audience !== "friends" ||
            (await areFriends(tx, s.hostId!, r.userId))) &&
          !invite.consumed &&
          invite.expiresAt > new Date(),
        "INVITE_EXPIRED",
        410,
      );
      await tx
        .update(invites)
        .set({ consumed: true })
        .where(eq(invites.id, r.inviteId));
    } else
      // A request made with the code was checked against it, so a private
      // session's audience doesn't apply to it; a Training partners session
      // still needs the pair to be partners when the host lets them in.
      requireTogether(
        (r.viaCode || s.audience !== "private") &&
          (s.audience !== "friends" ||
            (await areFriends(tx, s.hostId!, r.userId))),
        "FORBIDDEN",
        403,
      );
    // The host's own exercises in the plan, and a member's own substitutes,
    // are shared with the joiner on admission; anything else in them must
    // already be visible to the joiner (PER-60).
    const exerciseDefinitions = await this.planValid(
      tx,
      s.plan,
      [
        ...ps.filter((p) => !p.removedFromRoster).map((p) => p.userId),
        r.userId,
      ],
      s.hostId,
    );
    for (const member of ps.filter((p) => !p.removedFromRoster))
      for (const e of member.execution.exercises)
        if (e.substituteExerciseId)
          await this.definitions(
            tx,
            [e.substituteExerciseId],
            [r.userId],
            {},
            member.userId,
          );
    // Every refusal above comes first; only now is the seat taken (PER-248).
    await this.free(tx, r.userId);
    const [p] = await tx
      .insert(participants)
      .values({
        sessionId: s.id,
        userId: r.userId,
        execution: { exercises: [] },
        exerciseDefinitions,
        consentVersion: r.consentVersion,
        originalStartedAt: r.originalStartedAt ?? new Date(),
      })
      .returning();
    // A grant covers the roster its owner consented to, never future joiners.
    await tx
      .update(participants)
      .set({
        allowPartnerLogging: false,
        delegationGeneration: sql`${participants.delegationGeneration}+1`,
      })
      .where(
        and(
          eq(participants.sessionId, s.id),
          inArray(
            participants.userId,
            ps.map((member) => member.userId),
          ),
        ),
      );
    for (const member of ps) {
      member.allowPartnerLogging = false;
      member.delegationGeneration++;
    }
    ps.push(p);
  }
  async requestJoin(
    actor: string,
    key: string,
    body: {
      inviteToken?: string;
      /** The six-character session code (PER-60): a credential like an invite. */
      code?: string;
      sessionId?: string;
      consentVersion: "together-v1";
      consentAccepted: true;
      startedAt?: string;
    },
  ) {
    const startedAt = clientIsoTime(body.startedAt);
    const [invite] = body.inviteToken
      ? await getDb()
          .select()
          .from(invites)
          .where(eq(invites.tokenHash, hashTogether(body.inviteToken)))
      : [];
    const [coded] = body.code
      ? await getDb()
          .select({ id: sessions.id })
          .from(sessions)
          .where(
            and(eq(sessions.code, body.code), eq(sessions.state, "active")),
          )
      : [];
    const id = invite?.sessionId ?? coded?.id ?? body.sessionId;
    requireTogether(id, "NOT_FOUND", 404);
    return this.transaction(actor, id, async (tx, s, ps) => {
      // A code is checked before anything else, so a Training partners
      // session's code gives a non-partner the same answer as a wrong code,
      // not a paywall or block error that shows the session exists (PER-60).
      if (body.code && !invite)
        requireTogether(
          s.code === body.code &&
            s.state === "active" &&
            !!s.hostId &&
            (s.audience !== "friends" ||
              (await areFriends(tx, actor, s.hostId))),
          "NOT_FOUND",
          404,
        );
      requireTogether(
        s.hostId &&
          s.hostId !== actor &&
          (await this.live(tx, s, ps)) &&
          (await this.canJoinMembers(tx, ps, actor)),
        "FORBIDDEN",
        403,
      );
      requireTogether(
        !ps.some((p) => p.userId === actor && p.removedFromRoster),
        "FORBIDDEN",
        403,
      );
      await assertTogetherPaid(tx, actor);
      requireTogether(s.hostId, "FORBIDDEN", 403);
      await assertTogetherPaid(tx, s.hostId);
      if (body.inviteToken) {
        const [current] = await tx
          .select()
          .from(invites)
          .where(eq(invites.tokenHash, hashTogether(body.inviteToken)));
        requireTogether(
          current &&
            !current.revoked &&
            !current.revokedFor.includes(actor) &&
            (current.audience !== "friends" ||
              (await areFriends(tx, actor, s.hostId))) &&
            ((!current.consumed && current.expiresAt > new Date()) ||
              ps.some((p) => p.userId === actor && !p.leftAt)),
          "INVITE_EXPIRED",
          410,
        );
      } else if (body.code) {
        // The code opens a private session to whoever holds it (non-partners
        // wait for the host, below). A Training partners session respects
        // its audience: for anyone else the code finds nothing (PER-60).
        requireTogether(
          s.code === body.code &&
            s.state === "active" &&
            (s.audience !== "friends" ||
              (await areFriends(tx, actor, s.hostId))),
          "NOT_FOUND",
          404,
        );
      } else {
        requireTogether(
          s.audience !== "private" &&
            this.listed(s) &&
            (s.audience !== "friends" ||
              (await areFriends(tx, actor, s.hostId))),
          "FORBIDDEN",
          403,
        );
      }
      const joined = await replayMutation(
        tx,
        actor,
        "join",
        key,
        body,
        async () => {
          await enforceRateLimit(tx, actor, "join");
          // A pending request takes no seat: only a live session refuses it.
          await this.free(tx, actor, false);
          requireTogether(
            ps.filter((p) => !p.removedFromRoster).length < MAX_PARTICIPANTS,
            "SESSION_FULL",
            409,
          );
          const [existing] = await tx
            .select()
            .from(requests)
            .where(
              and(
                eq(requests.sessionId, id),
                eq(requests.userId, actor),
                eq(requests.status, "pending"),
              ),
            );
          const [r] = existing
            ? await tx
                .update(requests)
                .set({
                  inviteId: invite?.id ?? null,
                  viaCode: !invite && !!body.code,
                  consentVersion: body.consentVersion,
                  originalStartedAt: startedAt ?? null,
                })
                .where(eq(requests.id, existing.id))
                .returning()
            : await tx
                .insert(requests)
                .values({
                  sessionId: id,
                  userId: actor,
                  inviteId: invite?.id,
                  viaCode: !invite && !!body.code,
                  consentVersion: body.consentVersion,
                  originalStartedAt: startedAt ?? null,
                })
                .returning();
          if (await areFriends(tx, actor, s.hostId!)) {
            await this.approveJoin(tx, s, ps, r);
            await tx
              .update(requests)
              .set({ status: "approved" })
              .where(eq(requests.id, r.id));
            await this.emit(tx, s, { type: "membership_changed" });
            return { requestId: r.id, status: "approved" };
          }
          if (!existing) await this.emit(tx, s, { type: "join_requested" });
          return { requestId: r.id, status: "pending" };
        },
      );
      return { ...joined, sessionId: id };
    });
  }
  /** Workout name, start and plan rows for the consent card (PER-60). */
  private planRows(
    s: Session,
    ps: Participant[],
    names: ReadonlyMap<string, string>,
  ) {
    const host = ps.find((p) => p.userId === s.hostId);
    return {
      workoutName: s.plan.name,
      startedAt: (host?.originalStartedAt ?? s.createdAt).toISOString(),
      plan: [...s.plan.exercises]
        .sort((x, y) => x.order - y.order)
        .slice(0, 20)
        .map((e) => ({
          // Custom names have no length limit; the mobile schema allows 120
          // characters per row, so clamp here where the schema is owned.
          name:
            (
              names.get(e.exerciseId) ??
              host?.exerciseDefinitions[e.exerciseId]?.name
            )
              ?.trim()
              .slice(0, 120) || "Exercise",
          sets: e.targetSets,
          reps: e.targetReps ?? null,
        })),
    };
  }
  /**
   * What a joiner sees before consenting (PER-60): the host, the workout, who
   * is in and the plan, for a pasted invite link or a typed session code.
   * Rate limited with discovery; a code or token that resolves to nothing, an
   * ended session or your own session is simply not found.
   */
  async preview(
    actor: string,
    selector: { inviteToken?: string; code?: string },
    language: Language = DEFAULT_LANGUAGE,
  ) {
    return withActors([actor], async (tx) => {
      await enforceRateLimit(tx, actor, "discovery");
      let s: Session | undefined;
      let consumedInvite = false;
      if (selector.inviteToken) {
        const [invite] = await tx
          .select()
          .from(invites)
          .where(eq(invites.tokenHash, hashTogether(selector.inviteToken)));
        requireTogether(
          invite &&
            !invite.revoked &&
            !invite.revokedFor.includes(actor) &&
            invite.expiresAt > new Date(),
          "INVITE_EXPIRED",
          410,
        );
        [s] = await tx
          .select()
          .from(sessions)
          .where(eq(sessions.id, invite.sessionId));
        // The same rules as requestJoin: a friends-only invite for a
        // non-partner must not show the session either.
        requireTogether(
          invite.audience !== "friends" ||
            !s?.hostId ||
            (await areFriends(tx, actor, s.hostId)),
          "INVITE_EXPIRED",
          410,
        );
        consumedInvite = invite.consumed;
      } else {
        requireTogether(selector.code, "INVALID_SCHEMA", 400);
        [s] = await tx
          .select()
          .from(sessions)
          .where(
            and(eq(sessions.code, selector.code), eq(sessions.state, "active")),
          );
        // As requestJoin: a Training partners session's code finds nothing
        // for anyone who isn't the host's partner (PER-60).
        if (
          s?.audience === "friends" &&
          s.hostId &&
          !(await areFriends(tx, actor, s.hostId))
        )
          s = undefined;
      }
      requireTogether(s && s.hostId && s.hostId !== actor, "NOT_FOUND", 404);
      const ps = await tx
        .select()
        .from(participants)
        .where(eq(participants.sessionId, s.id));
      // A consumed invite only still works for the person who used it.
      requireTogether(
        !consumedInvite || ps.some((p) => p.userId === actor && !p.leftAt),
        "INVITE_EXPIRED",
        410,
      );
      requireTogether(
        (await this.live(tx, s, ps)) &&
          (await canInteract(tx, actor, s.hostId)),
        "NOT_FOUND",
        404,
      );
      const [host] = await tx
        .select({
          userId: profiles.id,
          displayName: profiles.fullName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(profiles)
        .where(eq(profiles.id, s.hostId));
      return {
        sessionId: s.id,
        audience: s.audience,
        host,
        occupancy: ps.filter((p) => !p.removedFromRoster).length,
        partner: await areFriends(tx, actor, s.hostId),
        expiresAt: s.expiresAt,
        ...this.planRows(
          s,
          ps,
          await translatedNames(
            tx,
            s.plan.exercises.map((e) => e.exerciseId),
            language,
          ),
        ),
      };
    });
  }
  async joinStatus(actor: string, requestId: string) {
    return withActors([actor], async (tx) => {
      await assertActorActive(tx, actor);
      const [request] = await tx
        .select()
        .from(requests)
        .where(and(eq(requests.id, requestId), eq(requests.userId, actor)));
      requireTogether(request, "NOT_FOUND", 404);
      const [session] = await tx
        .select()
        .from(sessions)
        .where(eq(sessions.id, request.sessionId));
      const unavailable =
        !session ||
        session.state !== "active" ||
        session.collaborationRevoked ||
        session.expiresAt <= new Date();
      return {
        requestId: request.id,
        sessionId: request.sessionId,
        status:
          request.status === "approved"
            ? "approved"
            : unavailable
              ? "unavailable"
              : request.status,
      };
    });
  }
  async cancelJoin(actor: string, requestId: string, key: string) {
    return withActors([actor], async (tx) => {
      await assertActorActive(tx, actor);
      const [request] = await tx
        .select()
        .from(requests)
        .where(and(eq(requests.id, requestId), eq(requests.userId, actor)));
      requireTogether(request, "NOT_FOUND", 404);
      return replayMutation(
        tx,
        actor,
        `cancel-join:${requestId}`,
        key,
        {},
        async () => {
          requireTogether(
            request.status !== "approved",
            "ALREADY_ADMITTED",
            409,
          );
          await tx
            .update(requests)
            .set({ status: "rejected" })
            .where(
              and(eq(requests.id, requestId), eq(requests.status, "pending")),
            );
          return { cancelled: true };
        },
      );
    });
  }
  async listRequests(
    actor: string,
    id: string,
    query: { limit?: number; cursor?: string } = {},
  ) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      requireTogether(
        s.hostId === actor && (await this.live(tx, s, ps)),
        "FORBIDDEN",
        403,
      );
      const scope = `join-requests:${id}`;
      const after = pagePosition(actor, scope, query.cursor);
      const rows = await tx
        .select({
          requestId: requests.id,
          userId: profiles.id,
          displayName: profiles.fullName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(requests)
        .innerJoin(profiles, eq(profiles.id, requests.userId))
        .where(
          and(
            eq(requests.sessionId, id),
            eq(requests.status, "pending"),
            gt(requests.id, after),
          ),
        )
        .orderBy(asc(requests.id))
        .limit(query.limit ?? 20);
      const data = [];
      for (const row of rows)
        if (await canInteract(tx, actor, row.userId)) data.push(row);
      return {
        data,
        nextCursor:
          rows.length === (query.limit ?? 20)
            ? nextPage(actor, scope, rows[rows.length - 1].requestId)
            : null,
      };
    });
  }
  async decide(
    actor: string,
    id: string,
    requestId: string,
    key: string,
    body: { decision: "approve" | "reject"; expectedRevision: number },
    language: Language = DEFAULT_LANGUAGE,
  ) {
    const [r] = await getDb()
      .select()
      .from(requests)
      .where(and(eq(requests.id, requestId), eq(requests.sessionId, id)));
    requireTogether(r, "NOT_FOUND", 404);
    return this.transaction(
      actor,
      id,
      async (tx, s, ps) => {
        requireTogether(
          s.hostId === actor &&
            this.member(ps, actor).status === "active" &&
            (await this.live(tx, s, ps)) &&
            (await canInteract(tx, actor, r.userId)),
          "FORBIDDEN",
          403,
        );
        await assertTogetherPaid(tx, actor);
        await assertTogetherPaid(tx, r.userId);
        await replayMutation(
          tx,
          actor,
          `decision:${requestId}`,
          key,
          body,
          async () => {
            const [current] = await tx
              .select()
              .from(requests)
              .where(eq(requests.id, requestId));
            requireTogether(current.status === "pending", "INVALID_STATE", 409);
            if (s.revision !== body.expectedRevision)
              throw new TogetherError(
                "VERSION_CONFLICT",
                409,
                "Session changed",
                s.revision,
              );
            if (body.decision === "approve") {
              await this.approveJoin(tx, s, ps, current);
            }
            await tx
              .update(requests)
              .set({
                status: body.decision === "approve" ? "approved" : "rejected",
              })
              .where(eq(requests.id, requestId));
            await this.emit(tx, s, { type: "membership_changed" });
            return { decided: true };
          },
        );
        const currentMembers = await tx
          .select()
          .from(participants)
          .where(eq(participants.sessionId, id));
        return this.snapshotIn(tx, s, currentMembers, actor, language);
      },
      [r.userId],
    );
  }
  async removeParticipant(
    actor: string,
    id: string,
    userId: string,
    key: string,
    body: { expectedRevision: number },
    language: Language = DEFAULT_LANGUAGE,
  ) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      requireTogether(actor === s.hostId && actor !== userId, "FORBIDDEN", 403);
      const target = this.member(ps, userId);
      const result = await replayMutation(
        tx,
        actor,
        `remove:${id}:${userId}`,
        key,
        body,
        async () => {
          requireTogether(await this.live(tx, s, ps), "FORBIDDEN", 403);
          if (s.revision !== body.expectedRevision)
            throw new TogetherError(
              "VERSION_CONFLICT",
              409,
              "Session changed",
              s.revision,
            );
          requireTogether(!target.leftAt, "INVALID_STATE", 409);
          target.leftAt = new Date();
          target.removedFromRoster = true;
          target.frozenPlan ??= s.plan;
          await tx
            .update(participants)
            .set({
              leftAt: target.leftAt,
              removedFromRoster: true,
              frozenPlan: target.frozenPlan,
            })
            .where(memberWhere(id, userId));
          for (const p of ps) {
            p.allowPartnerLogging = false;
            p.delegationGeneration++;
            p.previousConsentVersion++;
            p.numbersConsentVersion++;
            p.previousRecipientIds = [];
            p.numbersRecipientIds = [];
            await tx
              .update(participants)
              .set({
                allowPartnerLogging: false,
                delegationGeneration: p.delegationGeneration,
                previousConsentVersion: p.previousConsentVersion,
                numbersConsentVersion: p.numbersConsentVersion,
                previousRecipientIds: [],
                numbersRecipientIds: [],
              })
              .where(memberWhere(id, p.userId));
          }
          await tx
            .update(connections)
            .set({ revoked: true })
            .where(
              and(
                eq(connections.sessionId, id),
                eq(connections.userId, userId),
              ),
            );
          await tx
            .delete(tickets)
            .where(and(eq(tickets.sessionId, id), eq(tickets.userId, userId)));
          await this.emit(tx, s, { type: "membership_changed" });
          return { removed: true };
        },
      );
      return {
        ...result,
        snapshot: await this.snapshotIn(tx, s, ps, actor, language),
      };
    });
  }
  async command(actor: string, id: string, key: string, body: TogetherCommand) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      const own = this.member(ps, actor);
      const isPlan = body.target.kind === "plan";
      const target = isPlan
        ? own
        : this.member(ps, body.target.athleteId ?? actor);
      const live = !own.removedFromRoster && (await this.live(tx, s, ps));
      requireTogether(!own.leftAt || own.removedFromRoster, "FORBIDDEN", 403);
      requireTogether(own.status === "active", "INVALID_STATE", 409);
      if (isPlan) {
        requireTogether(actor === s.hostId && live, "FORBIDDEN", 403);
        await assertTogetherPaid(tx, actor);
      } else if (target.userId !== actor) {
        requireTogether(live && !target.leftAt, "FORBIDDEN", 403);
        requireTogether(
          this.effectiveNumbersRecipients(s, ps, target).includes(actor) &&
            target.allowPartnerLogging &&
            body.delegationGeneration === target.delegationGeneration,
          "DELEGATION_REVOKED",
          403,
        );
        await assertTogetherPaid(tx, actor);
        await assertTogetherPaid(tx, target.userId);
      } else if (live) {
        /* Own recovery never requires a paid subscription. */
      }
      requireTogether(target.status === "active", "INVALID_STATE", 409);
      const result = await replayMutation(
        tx,
        actor,
        `command:${id}`,
        key,
        body,
        async () => {
          const [old] = await tx
            .select()
            .from(commands)
            .where(
              and(
                eq(commands.sessionId, id),
                eq(commands.commandId, body.commandId),
              ),
            );
          if (old) {
            requireTogether(
              old.actorId === actor && old.requestHash === hashTogether(body),
              "IDEMPOTENCY_MISMATCH",
              409,
            );
            return old.result;
          }
          const version = isPlan ? s.planVersion : target.ownRevision;
          if (version !== body.expectedVersion)
            throw new TogetherError(
              "VERSION_CONFLICT",
              409,
              "Target changed",
              version,
            );
          const op = body.operation;
          if (isPlan) {
            requireTogether(op.type === "replacePlan", "INVALID_SCHEMA", 400);
            const definitions = await this.planValid(
              tx,
              op.plan,
              ps.filter((p) => !p.leftAt).map((p) => p.userId),
              s.hostId,
            );
            for (const p of ps.filter((p) => !p.removedFromRoster))
              for (const e of p.execution.exercises)
                if (e.everAcknowledged) {
                  const old = s.plan.exercises.find(
                    (x) => x.planExerciseId === e.planExerciseId,
                  );
                  const next = op.plan.exercises.find(
                    (x) => x.planExerciseId === e.planExerciseId,
                  );
                  requireTogether(
                    old && next && old.exerciseId === next.exerciseId,
                    "INVALID_STATE",
                    409,
                  );
                }
            for (const p of ps.filter((p) => !p.removedFromRoster)) {
              p.exerciseDefinitions = {
                ...p.exerciseDefinitions,
                ...definitions,
              };
              await tx
                .update(participants)
                .set({ exerciseDefinitions: p.exerciseDefinitions })
                .where(memberWhere(id, p.userId));
            }
            s.plan = op.plan;
            s.planVersion++;
            await tx
              .update(sessions)
              .set({ plan: s.plan, planVersion: s.planVersion })
              .where(eq(sessions.id, id));
          } else {
            requireTogether(op.type !== "replacePlan", "INVALID_SCHEMA", 400);
            const execution = structuredClone(target.execution);
            if (op.type === "rest") execution.restEndsAt = op.endsAt;
            else {
              requireTogether(
                (live ? s.plan : (target.frozenPlan ?? s.plan)).exercises.some(
                  (e) => e.planExerciseId === op.planExerciseId,
                ),
                "INVALID_SCHEMA",
                400,
              );
              let e = execution.exercises.find(
                (e) => e.planExerciseId === op.planExerciseId,
              );
              if (!e) {
                e = {
                  planExerciseId: op.planExerciseId,
                  skipped: false,
                  sets: [],
                  everAcknowledged: false,
                };
                execution.exercises.push(e);
              }
              if (op.type === "upsertSet") {
                const index = e.sets.findIndex((x) => x.setId === op.set.setId);
                requireTogether(
                  index >= 0 || e.sets.length < 100,
                  "INVALID_SCHEMA",
                  400,
                );
                if (index >= 0) e.sets[index] = op.set;
                else e.sets.push(op.set);
                if (op.set.completed) e.everAcknowledged = true;
              } else if (op.type === "removeSet")
                e.sets = e.sets.filter((x) => x.setId !== op.setId);
              else if (op.type === "skip") e.skipped = op.skipped;
              else {
                requireTogether(
                  !e.everAcknowledged ||
                    (e.substituteExerciseId ?? null) === op.exerciseId,
                  "INVALID_STATE",
                  409,
                );
                if (op.exerciseId)
                  target.exerciseDefinitions = await this.definitions(
                    tx,
                    [op.exerciseId],
                    live
                      ? ps.filter((p) => !p.leftAt).map((p) => p.userId)
                      : [actor],
                    target.exerciseDefinitions,
                    target.userId,
                  );
                e.substituteExerciseId = op.exerciseId;
              }
            }
            target.ownRevision++;
            target.execution = execution;
            await tx
              .update(participants)
              .set({
                execution,
                ownRevision: target.ownRevision,
                exerciseDefinitions: target.exerciseDefinitions,
              })
              .where(memberWhere(id, target.userId));
          }
          const event = {
            revision: s.revision + (own.removedFromRoster ? 0 : 1),
            commandId: body.commandId,
            target: isPlan
              ? { kind: "plan" as const }
              : { kind: "execution" as const, athleteId: target.userId },
            actorId: actor,
            newVersion: version + 1,
            operation: op,
          };
          // A removed athlete retains their own durable execution, but their
          // private edits must not advertise activity to the remaining roster.
          if (!own.removedFromRoster) await this.emit(tx, s, event);
          const result = {
            commandId: body.commandId,
            revision: s.revision,
            event,
          };
          await tx.insert(commands).values({
            sessionId: id,
            commandId: body.commandId,
            actorId: actor,
            requestHash: hashTogether(body),
            result,
          });
          return result;
        },
      );
      return result;
    });
  }
  async delegation(
    actor: string,
    id: string,
    key: string,
    body: { allowPartnerLogging: boolean },
  ) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      const p = this.member(ps, actor);
      requireTogether(p.status === "active" && !p.leftAt, "FORBIDDEN", 403);
      if (body.allowPartnerLogging) {
        requireTogether(await this.live(tx, s, ps), "FORBIDDEN", 403);
        await assertTogetherPaid(tx, actor);
      }
      return replayMutation(
        tx,
        actor,
        `delegation:${id}`,
        key,
        body,
        async () => {
          p.delegationGeneration++;
          await tx
            .update(participants)
            .set({
              allowPartnerLogging: body.allowPartnerLogging,
              delegationGeneration: p.delegationGeneration,
            })
            .where(memberWhere(id, actor));
          await this.emit(tx, s, {
            type: "delegation_changed",
            userId: actor,
            generation: p.delegationGeneration,
          });
          return {
            generation: p.delegationGeneration,
            allowed: body.allowPartnerLogging,
          };
        },
      );
    });
  }
  private effectivePreviousRecipients(
    s: Session,
    ps: Participant[],
    owner: Participant,
  ) {
    if (
      s.collaborationRevoked ||
      s.state !== "active" ||
      owner.status !== "active" ||
      owner.leftAt
    )
      return [];
    return owner.previousRecipientIds.filter((id) =>
      ps.some((p) => p.userId === id && p.status === "active" && !p.leftAt),
    );
  }
  private effectiveNumbersRecipients(
    s: Session,
    ps: Participant[],
    owner: Participant,
  ) {
    if (
      s.collaborationRevoked ||
      s.state !== "active" ||
      owner.status !== "active" ||
      owner.leftAt
    )
      return [];
    return owner.numbersRecipientIds.filter((id) =>
      ps.some((p) => p.userId === id && p.status === "active" && !p.leftAt),
    );
  }
  previousConsent(
    actor: string,
    id: string,
    key: string,
    body: { expectedVersion: number; recipientIds: string[] },
  ) {
    return this.scopedConsent(actor, id, key, body, false);
  }
  numbersConsent(
    actor: string,
    id: string,
    key: string,
    body: { expectedVersion: number; recipientIds: string[] },
  ) {
    return this.scopedConsent(actor, id, key, body, true);
  }
  private async scopedConsent(
    actor: string,
    id: string,
    key: string,
    body: { expectedVersion: number; recipientIds: string[] },
    numbers: boolean,
  ) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      const owner = this.member(ps, actor);
      const versionField = numbers
        ? "numbersConsentVersion"
        : "previousConsentVersion";
      const recipientsField = numbers
        ? "numbersRecipientIds"
        : "previousRecipientIds";
      requireTogether(
        Number.isSafeInteger(body.expectedVersion) &&
          body.expectedVersion >= 0 &&
          body.recipientIds.length <= MAX_PARTICIPANTS - 1 &&
          new Set(body.recipientIds).size === body.recipientIds.length &&
          !body.recipientIds.includes(actor),
        "INVALID_PREVIOUS_CONSENT",
        400,
      );
      // Receipts contain no recipients or historical values. Retrying a grant
      // checks its original payload but always returns today's effective consent.
      await replayMutation(
        tx,
        actor,
        `${numbers ? "numbers" : "previous"}-consent:${id}`,
        key,
        body,
        async () => {
          if (body.expectedVersion !== owner[versionField])
            throw new TogetherError(
              "VERSION_CONFLICT",
              409,
              undefined,
              owner[versionField],
            );
          if (body.recipientIds.length) {
            requireTogether(
              owner.status === "active" &&
                !owner.leftAt &&
                (await this.live(tx, s, ps)),
              "FORBIDDEN",
              403,
            );
            await assertTogetherPaid(tx, actor);
            requireTogether(
              body.recipientIds.every((uid) =>
                ps.some(
                  (p) => p.userId === uid && p.status === "active" && !p.leftAt,
                ),
              ),
              "INVALID_PREVIOUS_CONSENT",
              400,
            );
          }
          owner[versionField]++;
          owner[recipientsField] = [...body.recipientIds].sort();
          await tx
            .update(participants)
            .set({
              [recipientsField]: owner[recipientsField],
              [versionField]: owner[versionField],
            })
            .where(memberWhere(id, actor));
          if (!owner.removedFromRoster)
            await this.emit(tx, s, {
              type: numbers
                ? "numbers_consent_changed"
                : "previous_consent_changed",
              userId: actor,
              version: owner[versionField],
            });
          return { version: owner[versionField] };
        },
      );
      return {
        sessionId: id,
        ownerId: actor,
        version: owner[versionField],
        recipientIds: numbers
          ? this.effectiveNumbersRecipients(s, ps, owner)
          : this.effectivePreviousRecipients(s, ps, owner),
      };
    });
  }
  async previousValues(actor: string, id: string, ownerId: string) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      const reader = this.member(ps, actor);
      const owner = this.member(ps, ownerId);
      if (actor !== ownerId)
        requireTogether(
          (await this.live(tx, s, ps)) &&
            reader.status === "active" &&
            !reader.leftAt &&
            this.effectivePreviousRecipients(s, ps, owner).includes(actor),
          "FORBIDDEN",
          403,
        );
      return {
        sessionId: id,
        ownerId,
        consentVersion: owner.previousConsentVersion,
        revision: s.revision,
        planVersion: s.planVersion,
        ownRevision: owner.ownRevision,
        values: await readPreviousValues(
          tx,
          ownerId,
          owner.frozenPlan ?? s.plan,
          owner.execution,
          owner.originalStartedAt ?? s.createdAt,
        ),
      };
    });
  }
  async visibility(
    actor: string,
    id: string,
    key: string,
    body: {
      audience: "private" | "friends" | "nearby";
      placeId?: string;
      expiresAt: string;
    },
  ) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      requireTogether(
        actor === s.hostId &&
          this.member(ps, actor).status === "active" &&
          (await this.live(tx, s, ps)),
        "FORBIDDEN",
        403,
      );
      await assertTogetherPaid(tx, actor);
      // Only its shape is checked: bounds against the server clock would
      // reject a phone whose clock runs fast or slow (PER-60).
      requireTogether(
        Number.isFinite(Date.parse(body.expiresAt)),
        "INVALID_SCHEMA",
        400,
      );
      requireTogether(
        body.audience !== "nearby" || !!body.placeId,
        "INVALID_SCHEMA",
        400,
      );
      requireTogether(
        body.audience !== "nearby" ||
          process.env.TOGETHER_DISCOVERY_ENABLED === "true",
        "FORBIDDEN",
        403,
      );
      return replayMutation(
        tx,
        actor,
        `visibility:${id}`,
        key,
        body,
        async () => {
          const selected = body.placeId
            ? await placesRepository.resolve(body.placeId)
            : null;
          // `expiresAt` is the session's own lifetime (live() revokes
          // collaboration once it passes), so the deadline sent here only
          // ends the listing (older apps offered "for 15 minutes"): changing
          // who can find the session must never shorten it (PER-60).
          const listedUntil = new Date(
            Math.min(Date.parse(body.expiresAt), s.expiresAt.getTime()),
          );
          await tx
            .update(sessions)
            .set({
              placeLabel: selected?.label ?? null,
              audience: body.audience,
              placeId: body.placeId ?? null,
              listedUntil,
            })
            .where(eq(sessions.id, id));
          // Close every pending request the host could no longer approve under
          // the new audience (the same rule decide applies), rather than leave
          // an Approve that fails and a requester waiting (PER-60): a listed
          // request on a private session, or a non-partner's code or listed
          // request on Training partners. A request made with an invite follows
          // that invite's own audience, as approval does, so it stays.
          const pending = await tx
            .select({
              id: requests.id,
              userId: requests.userId,
              inviteId: requests.inviteId,
              viaCode: requests.viaCode,
            })
            .from(requests)
            .where(
              and(eq(requests.sessionId, id), eq(requests.status, "pending")),
            );
          for (const r of pending) {
            if (r.inviteId) continue;
            const approvable =
              (r.viaCode || body.audience !== "private") &&
              (body.audience !== "friends" ||
                (await areFriends(tx, actor, r.userId)));
            if (!approvable)
              await tx
                .update(requests)
                .set({ status: "rejected" })
                .where(eq(requests.id, r.id));
          }
          await this.emit(tx, s, { type: "visibility_changed" });
          return { revision: s.revision };
        },
      );
    });
  }
  async discovery(
    actor: string,
    query: {
      audience: "friends" | "nearby";
      placeId?: string;
      limit?: number;
      cursor?: string;
    },
    language: Language = DEFAULT_LANGUAGE,
  ) {
    requireTogether(
      query.audience === "friends" ||
        process.env.TOGETHER_DISCOVERY_ENABLED === "true",
      "FORBIDDEN",
      403,
    );
    requireTogether(
      query.audience !== "nearby" || !!query.placeId,
      "INVALID_SCHEMA",
      400,
    );
    const scope = JSON.stringify([query.audience, query.placeId ?? null]);
    const after = pagePosition(actor, scope, query.cursor);
    return withActors([actor], async (tx) => {
      await enforceRateLimit(tx, actor, "discovery");
      const rows = await tx
        .select({
          session: sessions,
          profile: {
            id: profiles.id,
            fullName: profiles.fullName,
            avatarUrl: profiles.avatarUrl,
          },
        })
        .from(sessions)
        .innerJoin(profiles, eq(profiles.id, sessions.hostId))
        .where(
          and(
            gt(sessions.id, after),
            eq(sessions.audience, query.audience),
            eq(sessions.state, "active"),
            eq(sessions.collaborationRevoked, false),
            gt(sessions.expiresAt, new Date()),
            or(
              isNull(sessions.listedUntil),
              gt(sessions.listedUntil, new Date()),
            ),
            ...(query.placeId ? [eq(sessions.placeId, query.placeId)] : []),
          ),
        )
        .orderBy(asc(sessions.id))
        .limit(200);
      const found = [];
      let last: string | undefined;
      for (const { session: s, profile: p } of rows) {
        last = s.id;
        if (
          !s.hostId ||
          s.hostId === actor ||
          !(await canInteract(tx, actor, s.hostId)) ||
          (query.audience === "friends" &&
            !(await areFriends(tx, actor, s.hostId)))
        )
          continue;
        const ps = await tx
          .select()
          .from(participants)
          .where(eq(participants.sessionId, s.id));
        if (
          !(await this.live(tx, s, ps)) ||
          ps.filter((p) => !p.removedFromRoster).length >= MAX_PARTICIPANTS ||
          ps.some((member) => member.userId === actor) ||
          !(await this.canJoinMembers(tx, ps, actor)) ||
          ps.find((p) => p.userId === s.hostId)?.status !== "active"
        )
          continue;
        found.push({ s, p, ps });
        if (found.length >= (query.limit ?? 20)) break;
      }
      const names = await translatedNames(
        tx,
        found.flatMap(({ s }) => s.plan.exercises.map((e) => e.exerciseId)),
        language,
      );
      const data = found.map(({ s, p, ps }) => ({
        sessionId: s.id,
        host: {
          userId: p.id,
          displayName: p.fullName,
          avatarUrl: p.avatarUrl,
        },
        ...this.planRows(s, ps, names),
        placeId: s.placeId,
        placeLabel: s.placeLabel,
        // When the listing ends, as before PER-60 split it from the lifetime.
        expiresAt: s.listedUntil ?? s.expiresAt,
        occupancy: ps.filter((p) => !p.removedFromRoster).length,
      }));
      return {
        data,
        nextCursor:
          last && (rows.length === 200 || data.length === (query.limit ?? 20))
            ? nextPage(actor, scope, last)
            : null,
      };
    });
  }
  async events(actor: string, id: string, after: number) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      const p = this.member(ps, actor);
      requireTogether(
        !p.leftAt && (await this.live(tx, s, ps)),
        "FORBIDDEN",
        403,
      );
      const rows = await tx
        .select()
        .from(events)
        .where(and(eq(events.sessionId, id), gt(events.revision, after)))
        .orderBy(asc(events.revision))
        .limit(500);
      requireTogether(
        !rows.length || rows[0].createdAt.getTime() > Date.now() - 86400000,
        "CURSOR_EXPIRED",
        410,
      );
      return {
        data: rows.map((r) => {
          const event = r.event as Record<string, unknown>;
          const target = event.target as
            | { kind?: string; athleteId?: string }
            | undefined;
          const owner = ps.find(
            (member) => member.userId === target?.athleteId,
          );
          const visible =
            target?.kind !== "execution" ||
            target.athleteId === actor ||
            (!!owner &&
              this.effectiveNumbersRecipients(s, ps, owner).includes(actor));
          return {
            revision: r.revision,
            event: visible
              ? r.event
              : {
                  type: "execution_changed",
                  userId: target?.athleteId,
                  newVersion: event.newVersion,
                },
          };
        }),
        revision: s.revision,
      };
    });
  }
  async authorizeDelivery(tx: TogetherTx, id: string, actor: string) {
    const [s] = await tx.select().from(sessions).where(eq(sessions.id, id));
    if (!s) return false;
    const ps = await tx
      .select()
      .from(participants)
      .where(eq(participants.sessionId, id));
    const p = ps.find((p) => p.userId === actor);
    return !!p && !p.leftAt && (await this.live(tx, s, ps));
  }
  async ticket(actor: string, id: string, key: string) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      const p = this.member(ps, actor);
      requireTogether(
        !p.leftAt && (await this.live(tx, s, ps)),
        "FORBIDDEN",
        403,
      );
      requireTogether(process.env.TOGETHER_WEBSOCKET_URL, "UNAVAILABLE", 503);
      const ticket = secretToken(actor, `ticket:${id}`, key);
      const receipt = await replayMutation(
        tx,
        actor,
        `ticket:${id}`,
        key,
        {},
        async () => {
          const expiresAt = new Date(Date.now() + 60000);
          await tx.insert(tickets).values({
            tokenHash: hashTogether(ticket),
            sessionId: id,
            userId: actor,
            expiresAt,
          });
          return {
            expiresAt: expiresAt.toISOString(),
            endpoint: process.env.TOGETHER_WEBSOCKET_URL,
          };
        },
      );
      return { ...receipt, ticket };
    });
  }
  async consumeTicket(token: string, connectionId: string) {
    const [t] = await getDb()
      .select()
      .from(tickets)
      .where(eq(tickets.tokenHash, hashTogether(token)));
    requireTogether(t, "FORBIDDEN", 403);
    return this.transaction(t.userId, t.sessionId, async (tx, s, ps) => {
      const [current] = await tx
        .select()
        .from(tickets)
        .where(eq(tickets.tokenHash, hashTogether(token)))
        .for("update");
      requireTogether(
        current &&
          !current.used &&
          current.expiresAt > new Date() &&
          !this.member(ps, t.userId).leftAt &&
          (await this.live(tx, s, ps)),
        "FORBIDDEN",
        403,
      );
      const activeConnections = await tx
        .select({ id: connections.connectionId })
        .from(connections)
        .where(
          and(
            eq(connections.sessionId, s.id),
            eq(connections.userId, t.userId),
            eq(connections.revoked, false),
            gt(connections.expiresAt, new Date()),
          ),
        );
      requireTogether(activeConnections.length < 5, "CONNECTION_LIMIT", 409);
      await tx
        .update(tickets)
        .set({ used: true })
        .where(eq(tickets.tokenHash, current.tokenHash));
      await tx.insert(connections).values({
        connectionId,
        sessionId: s.id,
        userId: t.userId,
        expiresAt: new Date(Date.now() + 2 * 3600000),
      });
      return { sessionId: s.id, userId: t.userId };
    });
  }
  async disconnect(connectionId: string) {
    await getDb()
      .delete(connections)
      .where(eq(connections.connectionId, connectionId));
  }
  private async finalizeParticipant(
    tx: TogetherTx,
    s: Session,
    p: Participant,
  ) {
    if (p.status !== "active") return;
    const hasWork = p.execution.exercises.some((exercise) =>
      exercise.sets.some((set) => set.completed),
    );
    p.status = hasWork ? "finalizing" : "finished_empty";
    p.frozenPlan ??= s.plan;
    p.allowPartnerLogging = false;
    p.delegationGeneration++;
    await tx
      .update(participants)
      .set({
        status: p.status,
        frozenPlan: p.frozenPlan,
        allowPartnerLogging: false,
        delegationGeneration: p.delegationGeneration,
      })
      .where(memberWhere(s.id, p.userId));
    if (hasWork || p.removedFromRoster)
      await tx
        .insert(jobs)
        .values({
          sessionId: s.id,
          userId: p.userId,
          // Empty private completion has no shared event timestamp. Retain its
          // completion identity/time for a later explicit reviewed amendment,
          // without scheduling recording or fabricating a history result.
          ...(!hasWork ? { status: "saved", effectsDone: true } : {}),
        })
        .onConflictDoNothing();
    if (!p.removedFromRoster)
      await this.emit(tx, s, {
        type: "participant_finished",
        userId: p.userId,
        status: p.status,
      });
  }
  private async closeSharing(
    tx: TogetherTx,
    s: Session,
    ps: Participant[],
    mode: "finish_all" | "save_own",
  ) {
    s.state = "closed";
    s.collaborationRevoked = true;
    s.audience = "private";
    await tx
      .update(sessions)
      .set({ state: "closed", collaborationRevoked: true, audience: "private" })
      .where(eq(sessions.id, s.id));
    await tx
      .update(invites)
      .set({ revoked: true })
      .where(eq(invites.sessionId, s.id));
    await tx
      .update(requests)
      .set({ status: "rejected" })
      .where(and(eq(requests.sessionId, s.id), eq(requests.status, "pending")));
    await tx
      .update(connections)
      .set({ revoked: true })
      .where(eq(connections.sessionId, s.id));
    for (const p of ps) {
      p.frozenPlan ??= s.plan;
      p.allowPartnerLogging = false;
      p.delegationGeneration++;
      await tx
        .update(participants)
        .set({
          frozenPlan: p.frozenPlan,
          allowPartnerLogging: false,
          delegationGeneration: p.delegationGeneration,
        })
        .where(memberWhere(s.id, p.userId));
    }
    await this.emit(tx, s, {
      type: "session_closed",
      mode,
      acknowledgedStateOnly: true,
    });
  }
  async close(
    actor: string,
    id: string,
    key: string,
    body: {
      expectedRevision: number;
      expectedOwnRevision: number;
      mode: "finish_all" | "save_own";
    },
  ) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      const own = this.member(ps, actor);
      requireTogether(
        body.mode === "finish_all" || body.mode === "save_own",
        "INVALID_SCHEMA",
        400,
      );
      requireTogether(s.hostId === actor && !own.leftAt, "FORBIDDEN", 403);
      const receipt = await replayMutation(
        tx,
        actor,
        `close:${id}`,
        key,
        body,
        async () => {
          requireTogether(
            s.state === "active" && own.status === "active",
            "INVALID_STATE",
            409,
          );
          if (body.mode === "finish_all")
            requireTogether(await this.live(tx, s, ps), "FORBIDDEN", 403);
          if (s.revision !== body.expectedRevision)
            throw new TogetherError(
              "VERSION_CONFLICT",
              409,
              "Session changed",
              s.revision,
            );
          if (own.ownRevision !== body.expectedOwnRevision)
            throw new TogetherError(
              "VERSION_CONFLICT",
              409,
              "Personal execution changed",
              own.ownRevision,
            );
          const targets =
            body.mode === "finish_all" ? ps.filter((p) => !p.leftAt) : [own];
          for (const participant of targets)
            await this.finalizeParticipant(tx, s, participant);
          await this.closeSharing(tx, s, ps, body.mode);
          return {
            mode: body.mode,
            revision: s.revision,
            acknowledgedStateOnly: true as const,
          };
        },
      );
      const [current] = await tx
        .select()
        .from(participants)
        .where(memberWhere(id, actor));
      return {
        ...receipt,
        sharingActive: false as const,
        recoveryMayBePending: true as const,
        ownRevision: current.ownRevision,
        status: current.status === "finalizing" ? "pending" : current.status,
        historyId: current.historyId,
      };
    });
  }
  /** Stop collaboration only. Every athlete's unfinished result remains private. */
  async stopSharing(actor: string, id: string, key: string) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      const own = this.member(ps, actor);
      return replayMutation(
        tx,
        actor,
        `stop-sharing:${id}`,
        key,
        {},
        async () => {
          requireTogether(own.status === "active", "INVALID_STATE", 409);
          if (s.state === "closed" || own.leftAt)
            return { stopped: true as const };
          if (actor === s.hostId)
            await this.closeSharing(tx, s, ps, "save_own");
          else {
            own.leftAt = new Date();
            own.removedFromRoster = true;
            own.frozenPlan ??= s.plan;
            await tx
              .update(participants)
              .set({
                leftAt: own.leftAt,
                removedFromRoster: true,
                frozenPlan: own.frozenPlan,
              })
              .where(memberWhere(id, actor));
            await tx
              .update(participants)
              .set({
                allowPartnerLogging: false,
                delegationGeneration: sql`${participants.delegationGeneration}+1`,
                previousRecipientIds: [],
                numbersRecipientIds: [],
                previousConsentVersion: sql`${participants.previousConsentVersion}+1`,
                numbersConsentVersion: sql`${participants.numbersConsentVersion}+1`,
              })
              .where(eq(participants.sessionId, id));
            for (const p of ps) {
              p.allowPartnerLogging = false;
              p.delegationGeneration++;
              p.previousRecipientIds = [];
              p.numbersRecipientIds = [];
              p.previousConsentVersion++;
              p.numbersConsentVersion++;
            }
            await tx
              .update(connections)
              .set({ revoked: true })
              .where(
                and(
                  eq(connections.sessionId, id),
                  eq(connections.userId, actor),
                ),
              );
            await tx
              .delete(tickets)
              .where(and(eq(tickets.sessionId, id), eq(tickets.userId, actor)));
            await this.emit(tx, s, { type: "membership_changed" });
          }
          return { stopped: true as const };
        },
      );
    });
  }
  /** Explicit own discard retires membership without recording a workout result. */
  async discard(actor: string, id: string, key: string) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      const own = this.member(ps, actor);
      return replayMutation(tx, actor, `discard:${id}`, key, {}, async () => {
        // A recording already accepted by Finish must settle before releasing
        // its membership. Discard cannot race or erase that committed result.
        requireTogether(own.status !== "finalizing", "RESULT_PENDING", 409);
        if (own.status !== "active") return { retired: true as const };
        const wasInRoster = !own.leftAt && !own.removedFromRoster;
        own.status = "finished_empty";
        own.leftAt ??= new Date();
        own.removedFromRoster = actor !== s.hostId;
        await tx
          .update(participants)
          .set({
            status: own.status,
            leftAt: own.leftAt,
            removedFromRoster: own.removedFromRoster,
          })
          .where(memberWhere(id, actor));
        // Removed athletes may retire their private checkpoint, but have no
        // authority to change grants belonging to the current roster.
        if (!wasInRoster) return { retired: true as const };
        // Leaving revokes the roster's former sharing grants, matching Leave.
        await tx
          .update(participants)
          .set({
            allowPartnerLogging: false,
            delegationGeneration: sql`${participants.delegationGeneration}+1`,
            previousRecipientIds: [],
            numbersRecipientIds: [],
            previousConsentVersion: sql`${participants.previousConsentVersion}+1`,
            numbersConsentVersion: sql`${participants.numbersConsentVersion}+1`,
          })
          .where(eq(participants.sessionId, id));
        await tx
          .update(connections)
          .set({ revoked: true })
          .where(
            and(eq(connections.sessionId, id), eq(connections.userId, actor)),
          );
        for (const member of ps) {
          member.allowPartnerLogging = false;
          member.delegationGeneration++;
        }
        if (actor === s.hostId && s.state === "active")
          await this.closeSharing(tx, s, ps, "save_own");
        else await this.emit(tx, s, { type: "membership_changed" });
        return { retired: true as const };
      });
    });
  }
  async finish(
    actor: string,
    id: string,
    key: string,
    body: { expectedOwnRevision: number },
    leave = false,
  ) {
    return this.transaction(actor, id, async (tx, s, ps) => {
      const p = this.member(ps, actor);
      await replayMutation(
        tx,
        actor,
        `${leave ? "leave" : "finish"}:${id}`,
        key,
        body,
        async () => {
          if (p.status === "active") {
            if (p.ownRevision !== body.expectedOwnRevision)
              throw new TogetherError(
                "VERSION_CONFLICT",
                409,
                "Personal execution changed",
                p.ownRevision,
              );
            await this.finalizeParticipant(tx, s, p);
          }
          if (leave && !p.leftAt) {
            if (actor !== s.hostId) {
              await tx
                .update(participants)
                .set({
                  allowPartnerLogging: false,
                  delegationGeneration: sql`${participants.delegationGeneration}+1`,
                  previousRecipientIds: [],
                  numbersRecipientIds: [],
                  previousConsentVersion: sql`${participants.previousConsentVersion}+1`,
                  numbersConsentVersion: sql`${participants.numbersConsentVersion}+1`,
                })
                .where(eq(participants.sessionId, id));
              for (const member of ps) {
                member.allowPartnerLogging = false;
                member.delegationGeneration++;
                member.previousRecipientIds = [];
                member.numbersRecipientIds = [];
                member.previousConsentVersion++;
                member.numbersConsentVersion++;
              }
            }
            p.leftAt = new Date();
            p.removedFromRoster = actor !== s.hostId;
            await tx
              .update(participants)
              .set({
                leftAt: p.leftAt,
                removedFromRoster: p.removedFromRoster,
              })
              .where(memberWhere(id, actor));
            await tx
              .update(connections)
              .set({ revoked: true })
              .where(
                and(
                  eq(connections.sessionId, id),
                  eq(connections.userId, actor),
                ),
              );
            if (actor !== s.hostId)
              await this.emit(tx, s, { type: "membership_changed" });
          }
          if (actor === s.hostId && s.state === "active") {
            await this.closeSharing(tx, s, ps, "save_own");
          }
          if (ps.every((p) => p.status !== "active"))
            await tx
              .update(sessions)
              .set({ state: "closed" })
              .where(eq(sessions.id, id));
          return { status: p.status };
        },
      );
      const [current] = await tx
        .select()
        .from(participants)
        .where(memberWhere(id, actor));
      return {
        status: current.status === "finalizing" ? "pending" : current.status,
        historyId: current.historyId,
      };
    });
  }
  async listPendingEvents(limit = 100) {
    return getDb()
      .select()
      .from(events)
      .where(isNull(events.dispatchedAt))
      .orderBy(asc(events.createdAt))
      .limit(limit);
  }
  async acknowledgeEvent(id: string, revision: number) {
    await getDb()
      .update(events)
      .set({ dispatchedAt: new Date() })
      .where(and(eq(events.sessionId, id), eq(events.revision, revision)));
  }
}
