import { and, asc, eq, gt, isNull, lte, or } from "drizzle-orm";
import { getDb } from "@persistence/db";
import { togetherSentWorkouts as sent } from "@persistence/db/schema";
import { CLEARED_CONTENT } from "./sentWorkoutRepository";
import {
  noticeForRecipient,
  noticeForSender,
  pushNotice,
  type PendingNotice,
} from "./sentWorkoutNotices";
import { togetherEnabled, withActors } from "./shared";

export const REMINDER_AFTER_MS = 24 * 60 * 60 * 1000;
export const LAST_REMINDER_BEFORE_MS = 4 * 60 * 60 * 1000;
const BATCH = 200;

type SentWorkout = typeof sent.$inferSelect;
type Due = "expire" | "last_reminder" | "reminder" | null;
/** At most one step per workout per run; a late run skips to the newest. */
export function dueStep(
  row: Pick<
    SentWorkout,
    "status" | "receivedAt" | "expiresAt" | "remindedAt" | "lastRemindedAt"
  >,
  now: Date,
): Due {
  if (row.status !== "waiting") return null;
  const left = row.expiresAt.getTime() - now.getTime();
  if (left <= 0) return "expire";
  if (left <= LAST_REMINDER_BEFORE_MS)
    return row.lastRemindedAt ? null : "last_reminder";
  return !row.remindedAt &&
    now.getTime() - row.receivedAt.getTime() >= REMINDER_AFTER_MS
    ? "reminder"
    : null;
}

/**
 * Reminds recipients at about 24 hours and again a few hours before removal,
 * then expires at 2 days and tells the sender (PER-253). Each step commits
 * with its mark, so an overlapping or repeated run sends nothing twice.
 */
export async function sweepSentWorkouts(now = new Date()) {
  const result = { expired: 0, reminded: 0 };
  if (!togetherEnabled()) return result;
  const due = await getDb()
    .select({ id: sent.id, recipientId: sent.recipientId })
    .from(sent)
    .where(
      and(
        eq(sent.status, "waiting"),
        or(
          lte(sent.expiresAt, now),
          and(
            isNull(sent.lastRemindedAt),
            lte(
              sent.expiresAt,
              new Date(now.getTime() + LAST_REMINDER_BEFORE_MS),
            ),
          ),
          and(
            isNull(sent.remindedAt),
            lte(sent.receivedAt, new Date(now.getTime() - REMINDER_AFTER_MS)),
            gt(
              sent.expiresAt,
              new Date(now.getTime() + LAST_REMINDER_BEFORE_MS),
            ),
          ),
        ),
      ),
    )
    .orderBy(asc(sent.expiresAt), asc(sent.id))
    .limit(BATCH);
  let failures = 0;
  for (const { id, recipientId } of due) {
    try {
      let notice: PendingNotice | undefined;
      let step: Due = null;
      await withActors([recipientId], async (tx) => {
        const predicate = and(
          eq(sent.id, id),
          eq(sent.recipientId, recipientId),
        );
        const [row] = await tx
          .select()
          .from(sent)
          .where(predicate)
          .for("update");
        // Saved, declined or deleted since the list was read.
        step = row ? dueStep(row, now) : null;
        if (!row || !step) return;
        if (step === "expire") {
          await tx
            .update(sent)
            .set({ ...CLEARED_CONTENT, status: "expired", resolvedAt: now })
            .where(predicate);
          notice = await noticeForSender(tx, row, "expired");
          return;
        }
        await tx
          .update(sent)
          .set(
            step === "reminder" ? { remindedAt: now } : { lastRemindedAt: now },
          )
          .where(predicate);
        notice = await noticeForRecipient(tx, row, step, now);
      });
      if (step === "expire") result.expired++;
      else if (step) result.reminded++;
      await pushNotice(notice);
    } catch (error) {
      failures++;
      console.error(`[sent-workouts] sweep failed for ${id}`, error);
    }
  }
  if (failures)
    throw new Error(`Sent workout sweep has ${failures} retryable failures`);
  return result;
}
