import { and, eq, inArray, ne } from "drizzle-orm";
import { coachFormRequests, coachFormResponses } from "@persistence/db";
import { getDb } from "@persistence/db/client";

/**
 * PER-188 (C8c) / PER-226 (C8a): the roster's check-in line — "Sun · to
 * review", "Overdue 3 d" or "Sun · reviewed". One status per client, from
 * this coach's form requests on the client's CURRENT relationship only, so a
 * co-coach's forms and an earlier relationship's history never show.
 *
 *  - `toReview`: an answered form this coach hasn't reviewed yet; `at` is the
 *    newest such answer's submit time.
 *  - `overdue`: nothing to review, and the newest form sent is still not done
 *    after its due time; `at` is that due time.
 *  - `reviewed`: nothing to review or overdue, and an answer was reviewed;
 *    `at` is the newest reviewed answer's submit time.
 *  - absent (null on the roster): no forms sent yet, or only ones not yet due.
 *
 * Exit forms (`on_end`) and cancelled requests are left out.
 */
export type RosterCheckInState = "toReview" | "overdue" | "reviewed";

export interface RosterCheckIn {
  state: RosterCheckInState;
  /** ISO timestamp the roster line reads its day from. */
  at: string;
}

/** One request and its answer (if any), as the query returns them. */
export interface CheckInRow {
  status: string;
  sentAt: Date;
  dueAt: Date | null;
  submittedAt: Date | null;
  reviewedAt: Date | null;
}

const newest = (dates: Date[]): Date | null =>
  dates.reduce<Date | null>((a, d) => (a === null || d > a ? d : a), null);

/** The one check-in status for a client's requests (pure). */
export function pickRosterCheckIn(
  rows: readonly CheckInRow[],
  now: Date,
): RosterCheckIn | null {
  const toReview = newest(
    rows
      .filter((r) => r.submittedAt !== null && r.reviewedAt === null)
      .map((r) => r.submittedAt!),
  );
  if (toReview) return { state: "toReview", at: toReview.toISOString() };

  const latest = rows.reduce<CheckInRow | null>(
    (a, r) => (a === null || r.sentAt > a.sentAt ? r : a),
    null,
  );
  if (
    latest !== null &&
    latest.submittedAt === null &&
    (latest.status === "pending" || latest.status === "missed") &&
    latest.dueAt !== null &&
    latest.dueAt < now
  ) {
    return { state: "overdue", at: latest.dueAt.toISOString() };
  }

  const reviewed = newest(
    rows
      .filter((r) => r.submittedAt !== null && r.reviewedAt !== null)
      .map((r) => r.submittedAt!),
  );
  if (reviewed) return { state: "reviewed", at: reviewed.toISOString() };
  return null;
}

/**
 * Check-in status per client id for this coach's ACTIVE roster rows. Pass
 * each client's current relationship id; clients with no status are absent.
 */
export async function rosterCheckIns(
  trainerId: string,
  clients: readonly { clientId: string; relationshipId: string }[],
  now: Date = new Date(),
): Promise<Map<string, RosterCheckIn>> {
  const out = new Map<string, RosterCheckIn>();
  if (clients.length === 0) return out;
  const rows = await getDb()
    .select({
      clientId: coachFormRequests.clientId,
      status: coachFormRequests.status,
      sentAt: coachFormRequests.sentAt,
      dueAt: coachFormRequests.dueAt,
      submittedAt: coachFormResponses.submittedAt,
      reviewedAt: coachFormResponses.reviewedAt,
    })
    .from(coachFormRequests)
    .leftJoin(
      coachFormResponses,
      eq(coachFormResponses.requestId, coachFormRequests.id),
    )
    .where(
      and(
        eq(coachFormRequests.trainerId, trainerId),
        inArray(
          coachFormRequests.relationshipId,
          clients.map((c) => c.relationshipId),
        ),
        ne(coachFormRequests.trigger, "on_end"),
        ne(coachFormRequests.status, "cancelled"),
      ),
    );
  const byClient = new Map<string, CheckInRow[]>();
  for (const r of rows) {
    // Push onto the client's list: copying it per row was quadratic in a
    // client's request history, and this runs on every roster read.
    const list = byClient.get(r.clientId);
    if (list) list.push(r);
    else byClient.set(r.clientId, [r]);
  }
  for (const [clientId, list] of byClient) {
    const checkIn = pickRosterCheckIn(list, now);
    if (checkIn) out.set(clientId, checkIn);
  }
  return out;
}
