import { and, asc, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { emailMarketingSubscriptions } from "@persistence/db";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import {
  ResendNotConfiguredError,
  setMarketingContact,
} from "../leads/resendClient";

/**
 * Keeps the one Resend list in step with our record (PER-266). The database is
 * the source of truth: every change of state sets `sync_needed_at` and raises
 * `sync_version`, and this copies the row's CURRENT state to Resend and clears
 * the mark.
 *
 * A request pushes its own change straight away (`pushToResend`); whatever
 * that didn't manage, the scheduler retries every 15 minutes
 * (`syncEmailList`). A failed push never fails the person's request: their
 * answer is saved either way, and `pushToResend` never throws.
 *
 * Two rules keep a stale state from ever being the last word in Resend:
 *
 *  - **One push per address at a time.** A push takes a short lease on the
 *    row first. Without it, a slow "subscribed" push could land after a later
 *    "unsubscribed" one and stay. A second push that finds the lease taken
 *    leaves the mark set and the scheduler sends the newer state afterwards.
 *    The lease expires by itself, so a push that died is retried.
 *  - **The mark is cleared only for the version that was sent.** If the state
 *    changed while the push was in flight, the mark stays.
 *
 * No email is sent from here.
 */

export type SetContact = typeof setMarketingContact;
export type PushOutcome =
  | "synced"
  | "nothing_to_do"
  | "busy"
  | "not_configured"
  | "failed";

/** One request to Resend must not hold a request or the cron for long. */
export const PUSH_TIMEOUT_MS = 8_000;
/**
 * Longer than the slowest push (three requests, each cut off at
 * `PUSH_TIMEOUT_MS`), so a lease never runs out under a live push.
 */
export const PUSH_LEASE_MS = 3 * PUSH_TIMEOUT_MS + 6_000;

const subs = emailMarketingSubscriptions;
const leaseFree = (now: Date) =>
  or(isNull(subs.syncLeaseUntil), lt(subs.syncLeaseUntil, now));

export async function pushToResend(
  db: DbOrTx,
  email: string,
  setContact: SetContact = setMarketingContact,
  clock: () => number = Date.now,
): Promise<PushOutcome> {
  let lease: Date | null = null;
  try {
    const now = new Date(clock());
    const until = new Date(now.getTime() + PUSH_LEASE_MS);
    const [row] = await db
      .update(subs)
      .set({ syncLeaseUntil: until })
      .where(
        and(
          eq(subs.email, email),
          isNotNull(subs.syncNeededAt),
          leaseFree(now),
        ),
      )
      .returning({ status: subs.status, version: subs.syncVersion });
    if (!row) {
      const [waiting] = await db
        .select({ email: subs.email })
        .from(subs)
        .where(and(eq(subs.email, email), isNotNull(subs.syncNeededAt)));
      return waiting ? "busy" : "nothing_to_do";
    }
    lease = until;
    try {
      await setContact(
        email,
        row.status === "subscribed",
        AbortSignal.timeout(PUSH_TIMEOUT_MS),
      );
    } catch (err) {
      if (err instanceof ResendNotConfiguredError) {
        await release(db, email, lease);
        return "not_configured";
      }
      // The mark stays, so the scheduler tries again. A request that was
      // cut off may still land at Resend, so its lease is left to run out:
      // nothing newer may be sent until it can no longer arrive.
      const held = lease;
      // Not ours to give back any more, whatever happens next.
      if (cutOff(err)) lease = null;
      await db
        .update(subs)
        .set({
          syncAttempts: sql`${subs.syncAttempts} + 1`,
          ...(lease ? { syncLeaseUntil: null } : {}),
        })
        .where(mine(email, held));
      logFailure(err);
      return "failed";
    }
    // In step, unless the state changed again while this was in flight.
    await db
      .update(subs)
      .set({ syncNeededAt: null, syncAttempts: 0 })
      .where(and(eq(subs.email, email), eq(subs.syncVersion, row.version)));
    await release(db, email, lease);
    return "synced";
  } catch (err) {
    // The database, not Resend. The mark is still set; a lease we hold runs
    // out by itself if it can't be given back now.
    if (lease) await release(db, email, lease).catch(() => {});
    logFailure(err);
    return "failed";
  }
}

/** This push's own lease: never another push's, taken after ours ran out. */
const mine = (email: string, lease: Date) =>
  and(eq(subs.email, email), eq(subs.syncLeaseUntil, lease));

const release = (db: DbOrTx, email: string, lease: Date) =>
  db.update(subs).set({ syncLeaseUntil: null }).where(mine(email, lease));

const cutOff = (err: unknown) =>
  err instanceof Error &&
  (err.name === "TimeoutError" || err.name === "AbortError");

/** The kind of error only: Resend's and Drizzle's messages carry the address. */
function logFailure(err: unknown): void {
  console.error("[email-updates] Resend not updated", {
    error: err instanceof Error ? err.name : "unknown error",
  });
}

export const SYNC_BATCH = 40;

/**
 * Retry what is still waiting, the least-tried first so a row that keeps
 * failing can't hold the others up. Stops at `deadline` (epoch ms), after
 * `limit` rows, or as soon as Resend turns out not to be configured.
 */
export async function syncEmailList(
  db: DbOrTx,
  options: {
    limit?: number;
    deadline?: number;
    setContact?: SetContact;
    clock?: () => number;
  } = {},
): Promise<{ synced: number; failed: number }> {
  const clock = options.clock ?? Date.now;
  const waiting = await db
    .select({ email: subs.email })
    .from(subs)
    .where(and(isNotNull(subs.syncNeededAt), leaseFree(new Date(clock()))))
    .orderBy(asc(subs.syncAttempts), asc(subs.syncNeededAt))
    .limit(options.limit ?? SYNC_BATCH);
  const result = { synced: 0, failed: 0 };
  for (const { email } of waiting) {
    if (options.deadline !== undefined && clock() >= options.deadline) break;
    const outcome = await pushToResend(db, email, options.setContact, clock);
    if (outcome === "not_configured") break;
    if (outcome === "synced") result.synced += 1;
    if (outcome === "failed") result.failed += 1;
  }
  return result;
}
