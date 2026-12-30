import { and, count, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@persistence/db/client";
import {
  emailMarketingConsentEvents,
  emailMarketingSubscriptions,
  profiles,
  type EmailMarketingAction,
  type EmailMarketingBasis,
} from "@persistence/db";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import type { DbTransaction } from "../relationships/auditTrainerAction";
import {
  basisFor,
  type EmailSurface,
  provesOwnership,
  wordingFor,
} from "./surfaces";

/**
 * Who has asked for marketing email ("Email updates"), and the proof of each
 * answer (PER-266).
 *
 * Every answer, from every surface, comes through `recordEmailAnswer`: it adds
 * one row to the append-only history and moves the email's current state in
 * the same transaction. Every decision to send asks `emailRefusal`. Nothing
 * else reads or writes the two tables.
 *
 * This never reads `profiles.marketing_consent`. That is advertising
 * measurement (Meta) consent and says nothing about email.
 */

export type SubscriptionRow = typeof emailMarketingSubscriptions.$inferSelect;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lower case and trimmed, or null when it isn't an email address. */
export function cleanEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return email.length <= 320 && EMAIL_RE.test(email) ? email : null;
}

export interface EmailAnswer {
  /** Already through `cleanEmail`. */
  email: string;
  /** The signed-in account that answered, for the history. */
  userId?: string | null;
  /**
   * Give a row this answer CREATES to `userId`. A row that already exists is
   * never linked here: only `claimForAccount` does that, once the account has
   * proved the address is its own.
   */
  linkAccount?: boolean;
  /**
   * Whether they want the emails. On an opt-out surface, `true` means they
   * left "Don't email me these" unticked.
   */
  wants: boolean;
  surface: EmailSurface;
  campaign?: string | null;
  /**
   * Take the answer only when the address has none at all, and otherwise
   * return the row as it is with nothing written. For the soft opt-in, which
   * must never overturn a no or an unsubscribe. Decided under the row's lock,
   * so an answer landing at the same moment can't slip past it.
   */
  onlyIfUnanswered?: boolean;
}

/**
 * Record one answer. Call inside a transaction: the history row and the
 * current state land together or not at all.
 *
 * A yes while already subscribed adds a history row and keeps where the
 * person first joined, except that an explicit yes replaces a soft opt-in. A
 * no while subscribed is a withdrawal; a no otherwise is a decline.
 */
export async function recordEmailAnswer(
  tx: DbTransaction,
  answer: EmailAnswer,
  now: Date = new Date(),
): Promise<SubscriptionRow> {
  const { email, surface } = answer;
  const userId = answer.userId ?? null;
  const campaign = answer.campaign?.trim() || null;
  const wordingVersion = wordingFor(surface);
  const basis = basisFor(surface);

  // Take the email's row lock, making the row first if there is none, so two
  // answers for one email can't both read "no row".
  const fresh: typeof emailMarketingSubscriptions.$inferInsert = {
    email,
    userId: answer.linkAccount ? userId : null,
    status: answer.wants ? "subscribed" : "declined",
    basis: answer.wants ? basis : null,
    surface,
    campaign,
    wordingVersion,
    answeredAt: now,
    syncNeededAt: now,
    createdAt: now,
    updatedAt: now,
  };
  const [made] = await tx
    .insert(emailMarketingSubscriptions)
    .values(fresh)
    .onConflictDoNothing({ target: emailMarketingSubscriptions.email })
    .returning();
  const [current] = made
    ? [undefined]
    : await tx
        .select()
        .from(emailMarketingSubscriptions)
        .where(eq(emailMarketingSubscriptions.email, email))
        .for("update");
  if (current && answer.onlyIfUnanswered) return current;

  const action: EmailMarketingAction = answer.wants
    ? "grant"
    : current?.status === "subscribed"
      ? "withdraw"
      : "decline";
  await tx.insert(emailMarketingConsentEvents).values({
    email,
    userId,
    action,
    basis: action === "grant" ? basis : null,
    wordingVersion,
    surface,
    campaign,
    createdAt: now,
  });
  if (made) return made;

  const row = current!;
  let change: Partial<typeof emailMarketingSubscriptions.$inferInsert>;
  if (action === "grant" && row.status === "subscribed") {
    // Already on the list. An explicit yes over a soft opt-in changes what
    // the subscription rests on. And a yes from someone who proved the
    // address is theirs takes over a yes nobody proved that is still waiting
    // to reach Resend: the push asks whose yes it is carrying, and must not
    // withdraw theirs as if it were the form's. A settled row keeps where
    // they first joined.
    const nowProved =
      row.syncNeededAt !== null &&
      provesOwnership(surface) &&
      !provesOwnership(row.surface);
    change =
      nowProved || (row.basis === "soft_opt_in" && basis === "consent")
        ? {
            basis,
            surface,
            campaign,
            wordingVersion,
            answeredAt: now,
            ...(nowProved
              ? {
                  syncNeededAt: now,
                  syncAttempts: 0,
                  syncVersion: row.syncVersion + 1,
                }
              : {}),
          }
        : {};
  } else if (action === "grant") {
    change = {
      status: "subscribed",
      basis,
      surface,
      campaign,
      wordingVersion,
      answeredAt: now,
      syncNeededAt: now,
      syncAttempts: 0,
      syncVersion: row.syncVersion + 1,
    };
  } else if (action === "withdraw") {
    change = {
      status: "unsubscribed",
      basis: null,
      surface,
      campaign,
      wordingVersion,
      answeredAt: now,
      syncNeededAt: now,
      syncAttempts: 0,
      syncVersion: row.syncVersion + 1,
    };
  } else {
    // A no from someone who wasn't subscribed changes nothing that is in force.
    change = {};
  }
  const [saved] = await tx
    .update(emailMarketingSubscriptions)
    .set({ ...change, updatedAt: now })
    .where(eq(emailMarketingSubscriptions.email, email))
    .returning();
  return saved!;
}

/** The row that belongs to this account, if any. */
export async function subscriptionOf(
  db: DbOrTx,
  userId: string,
): Promise<SubscriptionRow | null> {
  const [row] = await db
    .select()
    .from(emailMarketingSubscriptions)
    .where(eq(emailMarketingSubscriptions.userId, userId));
  return row ?? null;
}

/**
 * The account's row, linking an earlier website sign-up for the same address
 * if there is one. `confirmed` must answer whether the account has proved it
 * owns `email` (a confirmed address); it is asked only when there is something
 * to link, and a row is never linked without it. A row that belongs to another
 * account is never returned.
 */
export async function claimForAccount(
  db: DbOrTx,
  args: {
    userId: string;
    email: string;
    confirmed: () => Promise<boolean>;
  },
  now: Date = new Date(),
): Promise<SubscriptionRow | null> {
  const mine = await subscriptionOf(db, args.userId);
  if (mine) return mine;
  const [unlinked] = await db
    .select({ email: emailMarketingSubscriptions.email })
    .from(emailMarketingSubscriptions)
    .where(
      and(
        eq(emailMarketingSubscriptions.email, args.email),
        isNull(emailMarketingSubscriptions.userId),
      ),
    );
  if (!unlinked || !(await args.confirmed())) return null;
  const [linked] = await db
    .update(emailMarketingSubscriptions)
    .set({ userId: args.userId, updatedAt: now })
    .where(
      and(
        eq(emailMarketingSubscriptions.email, args.email),
        isNull(emailMarketingSubscriptions.userId),
      ),
    )
    .returning();
  // Someone else's request linked it first: read our own row again.
  return linked ?? (await subscriptionOf(db, args.userId));
}

export interface EmailUpdatesView {
  /** `not_asked`: no answer on record for this account. */
  status: "on" | "off" | "not_asked";
  basis: EmailMarketingBasis | null;
  answeredAt: string | null;
}

export function viewOf(row: SubscriptionRow | null): EmailUpdatesView {
  if (!row) return { status: "not_asked", basis: null, answeredAt: null };
  return {
    status: row.status === "subscribed" ? "on" : "off",
    basis: row.basis,
    answeredAt: row.answeredAt.toISOString(),
  };
}

export type EmailRefusal =
  | "never_asked"
  | "declined"
  | "withdrawn"
  | "account_deleted";

/**
 * Why this address must not get a marketing email, or null when it may. The
 * one eligibility rule: a current yes or soft opt-in, and no deleted account
 * behind it. Fails closed on anything else.
 *
 * "Behind it" is the account the row is linked to. A row no account has
 * claimed (a website sign-up is only linked once an app has asked) is matched
 * to accounts by address instead, so a deleted account is not missed.
 */
export async function emailRefusal(
  db: DbOrTx,
  email: string,
): Promise<EmailRefusal | null> {
  const [row] = await db
    .select({
      status: emailMarketingSubscriptions.status,
      basis: emailMarketingSubscriptions.basis,
      userId: emailMarketingSubscriptions.userId,
    })
    .from(emailMarketingSubscriptions)
    .where(eq(emailMarketingSubscriptions.email, email));
  if (!row) return "never_asked";
  if (row.status === "declined") return "declined";
  if (row.status !== "subscribed" || row.basis === null) return "withdrawn";
  return (await deletedAccountBehind(db, email, row.userId))
    ? "account_deleted"
    : null;
}

/**
 * Whether the account behind this row is deleted or gone. A linked row
 * answers for its own account only: `profiles.email` is not a proven address,
 * so it must never decide for a row that some account has confirmed as its
 * own. A row no account has claimed is matched by address instead.
 */
export async function deletedAccountBehind(
  db: DbOrTx,
  email: string,
  userId: string | null,
): Promise<boolean> {
  const accounts = await db
    .select({ id: profiles.id, deletedAt: profiles.deletedAt })
    .from(profiles)
    .where(userId ? eq(profiles.id, userId) : sameAddress(email));
  if (accounts.some((a) => a.deletedAt !== null)) return true;
  // Linked to an account that no longer exists.
  return userId !== null && !accounts.some((a) => a.id === userId);
}

/** Profiles whose address is this one, whatever its letter case. */
const sameAddress = (email: string) =>
  eq(sql`lower(btrim(${profiles.email}))`, email);

/** Whether this account is in its 30 days between deletion and purge. */
export async function accountIsDeleted(
  db: DbOrTx,
  userId: string,
): Promise<boolean> {
  const [profile] = await db
    .select({ deletedAt: profiles.deletedAt })
    .from(profiles)
    .where(eq(profiles.id, userId));
  return profile?.deletedAt != null;
}

/**
 * An account was deleted: stop its marketing email. Withdraws the row linked
 * to the account and an UNLINKED row for the account's address (a website
 * sign-up no app ever linked), whichever are subscribed. Called when the account is
 * deleted and again, in the purge's own transaction, just before the profile
 * goes. Restoring the account does not bring the subscription back; the
 * person can turn it on again.
 *
 * Returns the addresses whose state changed, for the push to Resend.
 */
export async function withdrawForDeletedAccount(
  tx: DbTransaction,
  userId: string,
  now: Date = new Date(),
): Promise<string[]> {
  const [profile] = await tx
    .select({ email: profiles.email })
    .from(profiles)
    .where(eq(profiles.id, userId));
  const address = profile?.email ? cleanEmail(profile.email) : null;
  const rows = await tx
    .select({ email: emailMarketingSubscriptions.email })
    .from(emailMarketingSubscriptions)
    .where(
      and(
        eq(emailMarketingSubscriptions.status, "subscribed"),
        or(
          eq(emailMarketingSubscriptions.userId, userId),
          // Never another account's row: `profiles.email` is not proof.
          ...(address
            ? [
                and(
                  eq(emailMarketingSubscriptions.email, address),
                  isNull(emailMarketingSubscriptions.userId),
                ),
              ]
            : []),
        ),
      ),
    );
  for (const { email } of rows) {
    await recordEmailAnswer(
      tx,
      { email, userId, wants: false, surface: "account_deleted" },
      now,
    );
  }
  return rows.map((r) => r.email);
}

/**
 * The backstop for deletion. The withdrawal at deletion is best effort, and a
 * yes can slip in beside the deletion itself; either leaves a deleted account
 * subscribed in Resend, where a Broadcast would reach it. The scheduler runs
 * this every 15 minutes: a subscribed row LINKED to a deleted account is
 * withdrawn and queued for Resend. (An unlinked website row for a deleted
 * account's address is not found here; the purge withdraws it.)
 *
 * One row failing never stops the others, and a restored account is left
 * alone: the profile is locked and checked again inside each transaction.
 */
export async function withdrawDeletedAccounts(
  db: Db,
  limit = 20,
): Promise<{ withdrawn: number; failed: number }> {
  const stragglers = await db
    .select({ userId: profiles.id })
    .from(emailMarketingSubscriptions)
    .innerJoin(profiles, eq(profiles.id, emailMarketingSubscriptions.userId))
    .where(
      and(
        eq(emailMarketingSubscriptions.status, "subscribed"),
        isNotNull(profiles.deletedAt),
      ),
    )
    .limit(limit);
  const result = { withdrawn: 0, failed: 0 };
  for (const { userId } of stragglers) {
    try {
      const stopped = await db.transaction(async (tx) => {
        const stillDeleted = await tx
          .select({ id: profiles.id })
          .from(profiles)
          .where(and(eq(profiles.id, userId), isNotNull(profiles.deletedAt)))
          .for("update");
        if (stillDeleted.length === 0) return [];
        return withdrawForDeletedAccount(tx, userId);
      });
      if (stopped.length > 0) result.withdrawn += 1;
    } catch (err) {
      result.failed += 1;
      // The name only: a database error's message carries the address.
      console.error("[email-updates] deleted account not withdrawn", {
        error: err instanceof Error ? err.name : "unknown error",
      });
    }
  }
  return result;
}

/**
 * A database error from these tables can carry the address: Drizzle's message
 * is the failed query WITH its parameters, and whatever catches it upstream
 * logs it. Run the work through this at every route and job boundary so only
 * the kind of failure gets out.
 */
export class EmailUpdatesStoreError extends Error {
  constructor(kind: string) {
    super(`Email updates: database error (${kind})`);
    this.name = "EmailUpdatesStoreError";
    Object.setPrototypeOf(this, EmailUpdatesStoreError.prototype);
  }
}

export async function withoutAddressInErrors<T>(
  work: () => Promise<T>,
  /** Our own errors, which carry no address and mean something to callers. */
  passThrough: (err: unknown) => boolean = () => false,
): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (passThrough(err)) throw err;
    const cause = err instanceof Error ? (err.cause as unknown) : undefined;
    const code =
      cause && typeof cause === "object" && "code" in cause
        ? String((cause as { code: unknown }).code)
        : null;
    throw new EmailUpdatesStoreError(
      code && /^[0-9A-Z]{5}$/.test(code)
        ? code
        : err instanceof Error
          ? err.name
          : "unknown",
    );
  }
}

export interface EmailListNumbers {
  /** People who can be emailed now. */
  canEmail: number;
  /** Were subscribed and stopped. */
  unsubscribed: number;
  /** Asked and said no, never subscribed. */
  declined: number;
  /** Changes Resend doesn't have yet. */
  waitingForResend: number;
  /** `canEmail`, by where and under which campaign they joined. */
  bySurface: { surface: string; campaign: string | null; count: number }[];
}

/** The numbers the admin marketing page shows. Counts only, no addresses. */
export async function emailListNumbers(db: DbOrTx): Promise<EmailListNumbers> {
  const groups = await db
    .select({
      status: emailMarketingSubscriptions.status,
      surface: emailMarketingSubscriptions.surface,
      campaign: emailMarketingSubscriptions.campaign,
      count: count(),
      waiting: count(emailMarketingSubscriptions.syncNeededAt),
    })
    .from(emailMarketingSubscriptions)
    .groupBy(
      emailMarketingSubscriptions.status,
      emailMarketingSubscriptions.surface,
      emailMarketingSubscriptions.campaign,
    );
  const total = (status: SubscriptionRow["status"]) =>
    groups
      .filter((g) => g.status === status)
      .reduce((sum, g) => sum + Number(g.count), 0);
  return {
    canEmail: total("subscribed"),
    unsubscribed: total("unsubscribed"),
    declined: total("declined"),
    waitingForResend: groups.reduce((sum, g) => sum + Number(g.waiting), 0),
    bySurface: groups
      .filter((g) => g.status === "subscribed")
      .map((g) => ({
        surface: g.surface,
        campaign: g.campaign,
        count: Number(g.count),
      }))
      .sort(
        (a, b) =>
          b.count - a.count ||
          a.surface.localeCompare(b.surface) ||
          (a.campaign ?? "").localeCompare(b.campaign ?? ""),
      ),
  };
}
