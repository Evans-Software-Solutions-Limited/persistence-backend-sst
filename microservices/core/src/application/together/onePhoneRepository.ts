import { and, asc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import {
  exercises,
  friendships,
  profiles,
  togetherOnePhoneSettings as settings,
  togetherPartnerPermissions as permissions,
} from "@persistence/db/schema";
import { ExerciseRepository } from "../repositories/exerciseRepository";
import { areFriends, canInteract } from "../social/socialRepository";
import { canReceiveOnePhoneWorkout } from "./onePhoneAccess";
import { readPreviousValues } from "./previousValues";
import {
  assertActorActive,
  assertTogetherPaid,
  replayMutation,
  requireTogether,
  withActors,
  type TogetherTx,
} from "./shared";

export const personColumns = {
  userId: profiles.id,
  displayName: profiles.fullName,
  avatarUrl: profiles.avatarUrl,
};
const ownRow = (owner: string, partner: string) =>
  and(eq(permissions.ownerId, owner), eq(permissions.partnerId, partner));

export async function sharesPreviousNumbers(
  tx: TogetherTx,
  owner: string,
  partner: string,
) {
  const [row] = await tx
    .select({ since: permissions.previousNumbersSince })
    .from(permissions)
    .where(ownRow(owner, partner));
  return row?.since ?? null;
}

/** "On one phone" in Together settings, and the standing PREV permission. */
export class OnePhoneRepository {
  settings(actor: string) {
    return withActors([actor], async (tx) => {
      await assertActorActive(tx, actor);
      const [own] = await tx
        .select()
        .from(settings)
        .where(eq(settings.userId, actor));
      const rows = await tx
        .select({ ...personColumns, mutedSince: permissions.mutedSince })
        .from(permissions)
        .innerJoin(profiles, eq(profiles.id, permissions.partnerId))
        .where(
          and(
            eq(permissions.ownerId, actor),
            isNotNull(permissions.mutedSince),
            isNull(profiles.deletedAt),
          ),
        )
        .orderBy(asc(permissions.mutedSince), asc(permissions.partnerId));
      // A mute outlasts a block, but the person stays hidden while blocked.
      const muted = [];
      for (const { mutedSince, ...person } of rows)
        if (await canInteract(tx, actor, person.userId))
          muted.push({ person, mutedSince: mutedSince!.toISOString() });
      return {
        partnersCanLogForMe: own?.partnersCanLog ?? true,
        muted,
      };
    });
  }
  setPartnersCanLog(actor: string, key: string, partnersCanLogForMe: boolean) {
    return withActors([actor], async (tx) => {
      await assertActorActive(tx, actor);
      return replayMutation(
        tx,
        actor,
        "one-phone:settings",
        key,
        { partnersCanLogForMe },
        async () => {
          await tx
            .insert(settings)
            .values({ userId: actor, partnersCanLog: partnersCanLogForMe })
            .onConflictDoUpdate({
              target: settings.userId,
              set: { partnersCanLog: partnersCanLogForMe },
            });
          return { partnersCanLogForMe };
        },
      );
    });
  }
  /** The muted person is never told. Unmuting works after a partner is removed. */
  setMuted(actor: string, partner: string, key: string, muted: boolean) {
    return withActors([actor, partner], async (tx) => {
      await assertActorActive(tx, actor);
      if (muted)
        requireTogether(
          await areFriends(tx, actor, partner),
          "NOT_PARTNER",
          403,
        );
      return replayMutation(
        tx,
        actor,
        `one-phone:muted:${partner}`,
        key,
        { muted },
        async () => {
          if (muted)
            await tx
              .insert(permissions)
              .values({
                ownerId: actor,
                partnerId: partner,
                mutedSince: new Date(),
              })
              .onConflictDoUpdate({
                target: [permissions.ownerId, permissions.partnerId],
                set: { mutedSince: new Date() },
              });
          else
            await tx
              .update(permissions)
              .set({ mutedSince: null })
              .where(ownRow(actor, partner));
          return { userId: partner, muted };
        },
      );
    });
  }
  /** Each partner: whether they see my numbers, and whether I see theirs. */
  previousNumbers(actor: string) {
    return withActors([actor], async (tx) => {
      await assertActorActive(tx, actor);
      const rows = await tx
        .select({ userId: friendships.userId, friendId: friendships.friendId })
        .from(friendships)
        .where(
          and(
            or(eq(friendships.userId, actor), eq(friendships.friendId, actor)),
            eq(friendships.status, "accepted"),
          ),
        );
      const others = rows.map((r) =>
        r.userId === actor ? r.friendId : r.userId,
      );
      if (!others.length) return [];
      const people = await tx
        .select(personColumns)
        .from(profiles)
        .where(and(inArray(profiles.id, others), isNull(profiles.deletedAt)))
        .orderBy(asc(profiles.fullName), asc(profiles.id));
      const result = [];
      for (const person of people) {
        if (!(await canInteract(tx, actor, person.userId))) continue;
        const since = await sharesPreviousNumbers(tx, actor, person.userId);
        result.push({
          person,
          allowed: since !== null,
          allowedSince: since?.toISOString() ?? null,
          sharesWithMe:
            (await sharesPreviousNumbers(tx, person.userId, actor)) !== null &&
            (await canReceiveOnePhoneWorkout(tx, person.userId, actor)),
        });
      }
      return result;
    });
  }
  setPreviousNumbers(
    actor: string,
    partner: string,
    key: string,
    allowed: boolean,
  ) {
    return withActors([actor, partner], async (tx) => {
      await assertActorActive(tx, actor);
      if (allowed)
        requireTogether(
          await areFriends(tx, actor, partner),
          "NOT_PARTNER",
          403,
        );
      return replayMutation(
        tx,
        actor,
        `one-phone:previous-numbers:${partner}`,
        key,
        { allowed },
        async () => {
          const since = allowed
            ? ((await sharesPreviousNumbers(tx, actor, partner)) ?? new Date())
            : null;
          if (since)
            await tx
              .insert(permissions)
              .values({
                ownerId: actor,
                partnerId: partner,
                previousNumbersSince: since,
              })
              .onConflictDoUpdate({
                target: [permissions.ownerId, permissions.partnerId],
                set: { previousNumbersSince: since },
              });
          else
            await tx
              .update(permissions)
              .set({ previousNumbersSince: null })
              .where(ownRow(actor, partner));
          return {
            userId: partner,
            allowed,
            allowedSince: since?.toISOString() ?? null,
          };
        },
      );
    });
  }
  /**
   * A partner's last sets for this workout's exercises. One refusal for every
   * reason, so it never reveals a mute. Only exercises the reader can see
   * count: ids alone can't be used to look for a partner's private ones.
   */
  previousValues(actor: string, owner: string, exerciseIds: string[]) {
    requireTogether(actor !== owner, "INVALID_SCHEMA", 400);
    return withActors([actor, owner], async (tx) => {
      await assertActorActive(tx, actor);
      await assertTogetherPaid(tx, actor);
      requireTogether(
        (await areFriends(tx, actor, owner)) &&
          (await sharesPreviousNumbers(tx, owner, actor)) !== null &&
          (await canReceiveOnePhoneWorkout(tx, owner, actor)),
        "FORBIDDEN",
        403,
      );
      const visible = await tx
        .select({ id: exercises.id })
        .from(exercises)
        .where(
          and(
            inArray(exercises.id, exerciseIds),
            new ExerciseRepository().buildVisibilityCondition(actor),
          ),
        );
      const plan = {
        name: "",
        exercises: visible.map(({ id }, order) => ({
          planExerciseId: id,
          exerciseId: id,
          order,
          targetSets: 1,
        })),
      };
      return {
        ownerId: owner,
        values: await readPreviousValues(
          tx,
          owner,
          plan,
          { exercises: [] },
          new Date(),
        ),
      };
    });
  }
}
