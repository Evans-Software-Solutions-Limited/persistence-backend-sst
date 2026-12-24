import { and, eq, inArray, not, sql } from "drizzle-orm";
import {
  coachClientSettings,
  coachEvents,
  coachNotificationSettings,
  profiles,
  type CoachEvent,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { DbOrTx } from "../../repositories/personalRecordsRepository";
import { NotificationDispatcher } from "../../notifications/push/notificationDispatcher";
import { notice } from "../../notifications/text/notificationText";
import { recipientLanguage } from "../../notifications/text/recipientLanguage";
import type { CreateNotificationInput } from "../../repositories/notificationRepository";
import { hhmm } from "../forms/scheduleRepository";
import { isQuietAt, safeTimeZone } from "../scheduler/zonedTime";
import { EMAIL_PENDING, deliverCoachEmails } from "./coachEmail";
import { stillWanted } from "./stillWanted";
import {
  lockRelationshipShared,
  sharingForRelationship,
} from "../../relationships/sharingAreas";
import {
  EVENT_AREAS,
  COACH_PUSH_DEEP_LINK,
  DEFAULT_CHANNELS,
  isCoachEventKind,
  pushPayload,
  pushText,
  type Channel,
  type CoachEventKind,
} from "./kinds";

/**
 * Coach events (PER-117, design C D4): one row per thing that happened with a
 * coach's client. It feeds the coach's notifications and Today, and decides
 * the push:
 *
 *  - a muted client (`alert_mode = 'mute'`) is recorded and never pushed;
 *  - `everything` pushes every kind;
 *  - otherwise the coach's channel for the kind (or its default) decides;
 *  - a push during the coach's quiet hours is held, and the scheduler sends
 *    one push per client when the window ends.
 *
 * Every write is `ON CONFLICT (trainer_id, dedupe_key) DO NOTHING`, so a
 * writer that runs twice (a retried request, an overlapping tick) records
 * one event. Pushes are claimed (`pending`/`held` → `sent`) before they are
 * sent, so a push goes out once.
 */

export interface CoachEventInput {
  trainerId: string;
  clientId: string | null;
  relationshipId: string | null;
  kind: CoachEventKind;
  entityType?: string | null;
  entityId?: string | null;
  payload?: Record<string, unknown>;
  occurredAt?: Date;
  dedupeKey: string;
  /**
   * The path already pushes this to the coach its own way (the personal-code
   * accept's "Client accepted"), so the event is feed and Today only.
   */
  noPush?: boolean;
}

export interface CoachNotificationPrefs {
  channels: Record<string, Channel>;
  quietEnabled: boolean;
  quietFrom: string | null;
  quietUntil: string | null;
  timeZone: string;
}

/** A coach's settings, with defaults when they never saved any. */
export async function loadCoachPrefs(
  db: DbOrTx,
  trainerId: string,
): Promise<CoachNotificationPrefs> {
  const rows = await db
    .select({
      channels: coachNotificationSettings.channels,
      quietEnabled: coachNotificationSettings.quietEnabled,
      quietFrom: coachNotificationSettings.quietFrom,
      quietUntil: coachNotificationSettings.quietUntil,
      timeZone: profiles.timezone,
    })
    .from(profiles)
    .leftJoin(
      coachNotificationSettings,
      eq(coachNotificationSettings.trainerId, profiles.id),
    )
    .where(eq(profiles.id, trainerId))
    .limit(1);
  const row = rows[0];
  return {
    channels: (row?.channels ?? {}) as Record<string, Channel>,
    quietEnabled: row?.quietEnabled ?? false,
    quietFrom: hhmm(row?.quietFrom),
    quietUntil: hhmm(row?.quietUntil),
    timeZone: safeTimeZone(row?.timeZone),
  };
}

export function isCoachQuiet(
  prefs: CoachNotificationPrefs,
  now: Date,
): boolean {
  return (
    prefs.quietEnabled &&
    isQuietAt(now, prefs.timeZone, prefs.quietFrom, prefs.quietUntil)
  );
}

export function channelFor(
  prefs: Pick<CoachNotificationPrefs, "channels">,
  kind: CoachEventKind,
): Channel {
  return prefs.channels[kind] ?? DEFAULT_CHANNELS[kind];
}

/** The push state a new event starts in. */
export function initialPushState(
  kind: CoachEventKind,
  alertMode: string,
  prefs: CoachNotificationPrefs,
  now: Date,
): CoachEvent["pushState"] {
  if (alertMode === "mute") return "skipped";
  const channel = alertMode === "everything" ? "push" : channelFor(prefs, kind);
  if (channel !== "push" && channel !== "both") return "none";
  return isCoachQuiet(prefs, now) ? "held" : "pending";
}

/**
 * Whether a path that pushes the coach its own way may push for `kind`
 * (Inspector Brad #622): the coach's channel includes push. The leave and
 * seat-limit paths keep their own notification types (the mobile inbox
 * renders them, the seat one with its upgrade pointer) and ask this first.
 * An unreadable setting keeps the push, as before this setting existed.
 */
export async function coachPushWanted(
  trainerId: string,
  kind: CoachEventKind,
): Promise<boolean> {
  try {
    const channel = channelFor(await loadCoachPrefs(getDb(), trainerId), kind);
    return channel === "push" || channel === "both";
  } catch (err) {
    console.warn(`[coach-events] channel check failed for ${trainerId}:`, err);
    return true;
  }
}

/**
 * Whether a new event is emailed (PER-201): the coach's channel for the kind
 * includes email and the client isn't muted. Quiet hours don't hold emails.
 */
export function wantsEmail(
  kind: CoachEventKind,
  alertMode: string,
  prefs: Pick<CoachNotificationPrefs, "channels">,
): boolean {
  if (alertMode === "mute") return false;
  const channel = channelFor(prefs, kind);
  return channel === "email" || channel === "both";
}

async function alertModeFor(
  db: DbOrTx,
  trainerId: string,
  relationshipId: string | null,
): Promise<string> {
  if (!relationshipId) return "default";
  const rows = await db
    .select({ alertMode: coachClientSettings.alertMode })
    .from(coachClientSettings)
    .where(
      and(
        eq(coachClientSettings.relationshipId, relationshipId),
        eq(coachClientSettings.trainerId, trainerId),
      ),
    )
    .limit(1);
  return rows[0]?.alertMode ?? "default";
}

/**
 * Record one event. Returns its id when this call created it and it should be
 * pushed now (`pending`) or emailed (PER-201: `payload.emailPending`), so the
 * caller can `deliverCoachEvents` after its transaction commits; null
 * otherwise (a duplicate, held, muted or in-app only). A `pending` push or
 * email the caller never delivers is swept up by the scheduler. `noPush`
 * leaves the email to the coach's channel: the path that pushed its own way
 * sent no email.
 */
export async function recordCoachEvent(
  db: DbOrTx,
  input: CoachEventInput,
  now: Date = new Date(),
): Promise<string | null> {
  if (!isCoachEventKind(input.kind)) {
    throw new Error(`unknown coach event kind: ${input.kind}`);
  }
  // PER-212: nothing about an area the client doesn't share with this coach.
  // The row lock, the sharing read and the insert share one short
  // transaction (a savepoint when `db` already is one), so the `FOR SHARE`
  // lock is held until the event is written: a sharing save in flight (its
  // `FOR UPDATE` on this row) either commits first, and this reads the new
  // choice, or waits, and its withdrawal then sees this event (Inspector
  // Brad #636). No network call happens inside; delivery is the caller's,
  // after this returns.
  const area = EVENT_AREAS[input.kind];
  const relationshipId = input.relationshipId;
  if (!area || !relationshipId) return writeCoachEvent(db, input, now);
  // Both the database and a transaction can open one (a savepoint in a
  // transaction); `DbOrTx` leaves the method off its type only.
  return (db as WithTransaction).transaction(async (tx) => {
    await lockRelationshipShared(tx, relationshipId);
    const sharing = await sharingForRelationship(tx, relationshipId);
    if (!sharing[area]) return null;
    return writeCoachEvent(tx, input, now);
  });
}

type WithTransaction = DbOrTx & Pick<ReturnType<typeof getDb>, "transaction">;

/** `recordCoachEvent` after the sharing check: prefs, then the insert. */
async function writeCoachEvent(
  db: DbOrTx,
  input: CoachEventInput,
  now: Date,
): Promise<string | null> {
  const prefs = await loadCoachPrefs(db, input.trainerId);
  const alertMode = await alertModeFor(
    db,
    input.trainerId,
    input.relationshipId,
  );
  const pushState = input.noPush
    ? "none"
    : initialPushState(input.kind, alertMode, prefs, now);
  // Flagged even where this process can't send (the streak sweep has no
  // email key): the coach scheduler's sweep sends it.
  const email = wantsEmail(input.kind, alertMode, prefs);
  const inserted = await db
    .insert(coachEvents)
    .values({
      trainerId: input.trainerId,
      clientId: input.clientId,
      relationshipId: input.relationshipId,
      kind: input.kind,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      payload: {
        ...(input.payload ?? {}),
        ...(email ? { [EMAIL_PENDING]: true } : {}),
      },
      occurredAt: input.occurredAt ?? now,
      pushState,
      dedupeKey: input.dedupeKey,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: coachEvents.id, pushState: coachEvents.pushState });
  const row = inserted[0];
  return row && (row.pushState === "pending" || email) ? row.id : null;
}

/** The clients' names; one with no name on their profile is left out. */
async function clientNames(clientIds: string[]): Promise<Map<string, string>> {
  if (clientIds.length === 0) return new Map();
  const rows = await getDb()
    .select({ id: profiles.id, fullName: profiles.fullName })
    .from(profiles)
    .where(inArray(profiles.id, clientIds));
  return new Map(
    rows.flatMap((r) =>
      r.fullName?.trim() ? [[r.id, r.fullName.trim()] as const] : [],
    ),
  );
}

function nameOf(
  names: Map<string, string>,
  clientId: string | null,
): string | null {
  return (clientId && names.get(clientId)) || null;
}

const eventNotice = (
  e: Pick<CoachEvent, "kind" | "payload">,
  client: string | null,
) =>
  notice("coachEvent", {
    kind: e.kind,
    client,
    payload: pushPayload(e.payload),
  });

async function previewText(
  e: Pick<CoachEvent, "kind" | "payload" | "trainerId">,
  client: string | null,
  preview: string,
) {
  const language = await recipientLanguage(e.trainerId);
  const { title, body } = pushText(
    e.kind,
    client,
    e.payload,
    preview,
    language,
  );
  return { title, message: body };
}

/**
 * Of these claimed events, the ones still worth pushing. The rest were
 * removed, or their area is no longer shared, since the claim: they end as
 * `skipped` (PER-242).
 */
async function dropUnwanted(events: CoachEvent[]): Promise<CoachEvent[]> {
  const ids = events.map((e) => e.id);
  const dropped = await getDb()
    .update(coachEvents)
    .set({ pushState: "skipped" })
    .where(and(inArray(coachEvents.id, ids), not(stillWanted())))
    .returning({ id: coachEvents.id });
  const gone = new Set(dropped.map((d) => d.id));
  return events.filter((e) => !gone.has(e.id));
}

/**
 * Send one push about these claimed events into the coach's own inbox, less
 * any that stopped being wanted. Never throws; false when nothing was sent.
 */
async function pushToCoach(
  dispatcher: NotificationDispatcher,
  trainerId: string,
  claimed: CoachEvent[],
  textFor: (
    events: CoachEvent[],
  ) => Pick<CreateNotificationInput, "title" | "message" | "template">,
): Promise<boolean> {
  const relatedEventId = claimed[0]!.id;
  try {
    const events = await dropUnwanted(claimed);
    const first = events[0];
    if (!first) return false;
    await dispatcher.createAndDispatch(trainerId, {
      type: "coach_event",
      ...textFor(events),
      data: {
        eventIds: events.map((e) => e.id),
        kind: events.length === 1 ? first.kind : "grouped",
        clientId: first.clientId,
        deepLink: COACH_PUSH_DEEP_LINK,
      },
      relatedEntityType: "coach_event",
      relatedEntityId: first.id,
    });
    return true;
  } catch (err) {
    console.warn(`[coach-events] push failed for ${relatedEventId}:`, err);
    return false;
  }
}

/**
 * Push events that are `pending`: each is claimed (`pending` → `sent`) first,
 * so two callers never push the same event. Then emails those still marked
 * `emailPending` (PER-201, claimed the same way). A scheduler job passes its
 * run's `deadline`, so throttled emails stop before the Lambda does
 * (Inspector Brad #622); what's left stays pending for the sweep.
 * `previews` (event id → message preview) go into those events' pushes
 * only; they are never stored. Best-effort and never throws. Returns the
 * pushes sent.
 */
export async function deliverCoachEvents(
  eventIds: string[],
  dispatcher: NotificationDispatcher = new NotificationDispatcher(),
  email: {
    deadline?: number;
    mailer?: Parameters<typeof deliverCoachEmails>[1];
  } = {},
  previews: ReadonlyMap<string, string> = new Map(),
): Promise<number> {
  if (eventIds.length === 0) return 0;
  const pushed = await pushPending(eventIds, dispatcher, previews);
  await deliverCoachEmails(eventIds, email.mailer, {
    deadline: email.deadline,
  });
  return pushed;
}

async function pushPending(
  eventIds: string[],
  dispatcher: NotificationDispatcher,
  previews: ReadonlyMap<string, string>,
): Promise<number> {
  try {
    const claimed = await getDb()
      .update(coachEvents)
      .set({ pushState: "sent" })
      .where(
        and(
          inArray(coachEvents.id, eventIds),
          eq(coachEvents.pushState, "pending"),
        ),
      )
      .returning();
    const names = await clientNames([
      ...new Set(claimed.flatMap((e) => (e.clientId ? [e.clientId] : []))),
    ]);
    let sent = 0;
    for (const e of claimed) {
      const client = nameOf(names, e.clientId);
      const preview = previews.get(e.id);
      // A preview is the client's own words, so it has no template.
      const text = preview
        ? await previewText(e, client, preview)
        : eventNotice(e, client);
      const ok = await pushToCoach(dispatcher, e.trainerId, [e], () => text);
      if (ok) sent += 1;
    }
    return sent;
  } catch (err) {
    console.warn("[coach-events] delivery failed:", err);
    return 0;
  }
}

/**
 * Quiet hours ended: one push per client for everything held ("Sam: 3
 * updates"). `events` are already claimed (`held` → `sent`) by the caller.
 */
export async function pushHeldGroup(
  trainerId: string,
  clientId: string | null,
  events: CoachEvent[],
  dispatcher: NotificationDispatcher,
): Promise<boolean> {
  const names = await clientNames(clientId ? [clientId] : []);
  const client = nameOf(names, clientId);
  return pushToCoach(dispatcher, trainerId, events, (left) =>
    left.length === 1
      ? eventNotice(left[0]!, client)
      : notice("coachUpdates", { client, count: left.length }),
  );
}

/**
 * PER-212 (Inspector Brad #636): the client switched these event kinds' area
 * off, so nothing about them still waiting to go out reaches the coach.
 * Pushes that are `pending` or `held` (quiet hours) become `skipped` (never
 * pushed, which is the truth; `sent` would claim a delivery), and the
 * `emailPending` flag is removed, so neither delivery sweep picks them up.
 * Delivered events and the feed are untouched: the feed already hides events
 * of an area that is off. Run inside the sharing update's transaction.
 */
export async function withdrawUndeliveredEvents(
  db: DbOrTx,
  scope: { trainerId: string; clientId: string; kinds: CoachEventKind[] },
): Promise<void> {
  if (scope.kinds.length === 0) return;
  const mine = and(
    eq(coachEvents.trainerId, scope.trainerId),
    eq(coachEvents.clientId, scope.clientId),
    inArray(coachEvents.kind, scope.kinds),
  );
  await db
    .update(coachEvents)
    .set({ pushState: "skipped" })
    .where(and(mine, inArray(coachEvents.pushState, ["pending", "held"])));
  await db
    .update(coachEvents)
    .set({ payload: sql`${coachEvents.payload} - 'emailPending'` })
    .where(
      and(mine, sql`${coachEvents.payload} ->> 'emailPending' is not null`),
    );
}
