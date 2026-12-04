import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  notInArray,
} from "drizzle-orm";
import {
  coachSessionAttendees,
  coachSessions,
  programAssignments,
  workoutPrograms,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { currentWeek } from "../../programs/scheduling";

/**
 * PER-202 / PER-226 (C8a): the coach web Clients table's extra roster fields.
 * Both are read only for the caller's own ACTIVE roster rows, and both filter
 * on the caller as the coach, so a co-coach's programmes or bookings for a
 * shared client never show.
 */

/** One live programme on a roster row: "Lean bulk · wk 6/12". */
export interface RosterProgramme {
  name: string;
  /** Current week, from the start date (capped at `weeks`). */
  week: number;
  /** Programme length in weeks; null when indefinite. */
  weeks: number | null;
  /** YYYY-MM-DD; null when indefinite. Drives "Ending soon". */
  endDate: string | null;
}

/**
 * Every live (assigned or started) programme THIS coach assigned to each
 * client, newest start first. Clients with none are absent.
 */
export async function rosterProgrammes(
  trainerId: string,
  clientIds: readonly string[],
  now: Date = new Date(),
): Promise<Map<string, RosterProgramme[]>> {
  const out = new Map<string, RosterProgramme[]>();
  if (clientIds.length === 0) return out;
  const today = now.toISOString().slice(0, 10);
  const rows = await getDb()
    .select({
      clientId: programAssignments.clientId,
      name: workoutPrograms.name,
      startDate: programAssignments.startDate,
      endDate: programAssignments.endDate,
      weeks: workoutPrograms.durationWeeks,
    })
    .from(programAssignments)
    .innerJoin(
      workoutPrograms,
      eq(workoutPrograms.id, programAssignments.programId),
    )
    .where(
      and(
        eq(programAssignments.assignedBy, trainerId),
        inArray(programAssignments.clientId, [...clientIds]),
        inArray(programAssignments.status, ["assigned", "started"]),
      ),
    )
    .orderBy(asc(programAssignments.startDate));
  // Ascending, then unshift: the newest start ends up first.
  for (const r of rows) {
    const list = out.get(r.clientId) ?? [];
    list.unshift({
      name: r.name,
      week: currentWeek(r.startDate, today, r.weeks),
      weeks: r.weeks,
      endDate: r.endDate,
    });
    out.set(r.clientId, list);
  }
  return out;
}

export type RosterDelivery = "in_person" | "online";

/** How far back and ahead a booked in-person session marks a client. */
export const IN_PERSON_WINDOW_DAYS = 28;

const DAY_MS = 86_400_000;

/**
 * "In person" or "Online" per client (the C8a filter chips). There is no
 * stored coaching type, so it's read from this coach's calendar (PER-123):
 * a client booked into one of the coach's in-person sessions within 28 days
 * either side of now, and not declined or cancelled, is in person; every
 * other active client is online. Keyed by the client's CURRENT relationship,
 * so an earlier relationship's bookings don't count.
 */
export async function rosterDelivery(
  trainerId: string,
  clients: readonly { clientId: string; relationshipId: string }[],
  now: Date = new Date(),
): Promise<Map<string, RosterDelivery>> {
  const out = new Map<string, RosterDelivery>();
  if (clients.length === 0) return out;
  const rows = await getDb()
    .selectDistinct({ relationshipId: coachSessionAttendees.relationshipId })
    .from(coachSessionAttendees)
    .innerJoin(
      coachSessions,
      eq(coachSessions.id, coachSessionAttendees.sessionId),
    )
    .where(
      and(
        eq(coachSessions.trainerId, trainerId),
        eq(coachSessions.kind, "in_person"),
        isNull(coachSessions.cancelledAt),
        gte(
          coachSessions.startsAt,
          new Date(now.getTime() - IN_PERSON_WINDOW_DAYS * DAY_MS),
        ),
        lte(
          coachSessions.startsAt,
          new Date(now.getTime() + IN_PERSON_WINDOW_DAYS * DAY_MS),
        ),
        inArray(
          coachSessionAttendees.relationshipId,
          clients.map((c) => c.relationshipId),
        ),
        notInArray(coachSessionAttendees.status, ["declined", "cancelled"]),
      ),
    );
  const inPerson = new Set(rows.map((r) => r.relationshipId));
  for (const c of clients) {
    out.set(
      c.clientId,
      inPerson.has(c.relationshipId) ? "in_person" : "online",
    );
  }
  return out;
}
