import {
  and,
  eq,
  inArray,
  isNull,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { coachDataSharingAreas, coachEvents } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { kindsForArea } from "./kinds";

/**
 * PER-212: the event isn't about an area the client has stopped sharing with
 * this coach (a workout, a record, training behind, photos, a habit streak).
 */
export function inSharedArea(): SQL {
  const a = coachDataSharingAreas;
  const off = (area: "workouts" | "photos" | "habits") =>
    and(inArray(coachEvents.kind, kindsForArea(area)), eq(a[area], false))!;
  return notExists(
    getDb()
      .select({ one: sql`1` })
      .from(a)
      .where(
        and(
          eq(a.relationshipId, coachEvents.relationshipId),
          or(off("workouts"), off("photos"), off("habits")),
        ),
      ),
  );
}

/**
 * The coach hasn't removed the event and the client still shares what it's
 * about (PER-242). Emails and pushes are claimed in batches, and cancelling
 * looks for ones still waiting, so it can't reach a claimed one. Delivery
 * asks this just before each send, and before a failed email is put back.
 */
export const stillWanted = (): SQL =>
  and(isNull(coachEvents.dismissedAt), inSharedArea())!;
