import { eq } from "drizzle-orm";
import { profiles } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { NotificationDispatcher } from "../notifications/push/notificationDispatcher";
import { notice } from "../notifications/text/notificationText";
import { coachPushWanted } from "../coaching/events/coachEvents";

export interface NotifyRelationshipEndedArgs {
  /** Who RECEIVES the notification (the counterparty of the actor). */
  recipientId: string;
  /** Whose display name appears in the copy (the actor). */
  otherPartyId: string;
  /** 'trainer' = coach removed the client; 'client' = client left the coach. */
  initiatedBy: "trainer" | "client";
  relationshipId: string;
}

/**
 * Best-effort counterparty notification for a coach↔client relationship end
 * (25-coach-client-offboarding). Called by the endpoint handlers AFTER the
 * teardown transaction has committed.
 *
 * NEVER throws: the relationship is already ended, so a notification hiccup
 * (missing profile, push failure, transient DB error) must not fail the
 * action — same posture as `emitTrainerOnBehalfNotification`. Errors are
 * logged and swallowed.
 *
 * Direction:
 *   - initiatedBy 'trainer' → the CLIENT is notified that their coach ended
 *     the relationship; copy names the coach.
 *   - initiatedBy 'client'  → the COACH is notified that the client left;
 *     copy names the client.
 */
export async function notifyRelationshipEnded({
  recipientId,
  otherPartyId,
  initiatedBy,
  relationshipId,
}: NotifyRelationshipEndedArgs): Promise<void> {
  // PER-201 (Inspector Brad #622): a client leaving is the coach's "Client
  // joined or left" event, so the coach's channel decides this push. The
  // event itself is in the feed and sends the email.
  if (
    initiatedBy === "client" &&
    !(await coachPushWanted(recipientId, "client_left"))
  ) {
    return;
  }
  try {
    const rows = await getDb()
      .select({ fullName: profiles.fullName })
      .from(profiles)
      .where(eq(profiles.id, otherPartyId))
      .limit(1);

    const name = rows[0]?.fullName ?? null;
    const words =
      initiatedBy === "trainer"
        ? notice("coachEndedCoaching", { coach: name })
        : notice("clientLeft", { client: name });

    await new NotificationDispatcher().createAndDispatch(recipientId, {
      type: "coaching_relationship_ended",
      ...words,
      relatedEntityType: "pt_client_relationship",
      relatedEntityId: relationshipId,
    });
  } catch (err) {
    console.error(
      `[offboarding] failed to emit coaching_relationship_ended notification for ${recipientId}`,
      err,
    );
  }
}
