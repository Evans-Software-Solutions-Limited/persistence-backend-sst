import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { notifications } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import {
  DATABASE_TEMPLATES,
  type NotificationParams,
  renderNotification,
  type TemplateRef,
} from "../notifications/text/notificationText";
import { recipientLanguage } from "../notifications/text/recipientLanguage";
import type { DbOrTx } from "./personalRecordsRepository";

/**
 * Notification type union — mirrors the `notification_type` Postgres
 * enum at `packages/db/src/schema.ts:139-149`. The DB enum is
 * authoritative; this list MUST stay in sync. Adding a value requires
 * (1) a Drizzle/SQL migration extending the enum, (2) updating this
 * union, (3) updating the default-preferences map in
 * `profileRepository.ts`, and (4) mirroring in mobile's
 * NotificationType.
 *
 * Spec: specs/09-notifications-social/design.md § Domain models.
 */
export type NotificationType =
  | "workout_assigned"
  | "friend_request"
  | "pt_request"
  | "pt_accepted"
  | "physio_request"
  | "physio_accepted"
  | "workout_reminder"
  | "goal_milestone"
  | "trainer_feedback"
  // M4 (06-progress-goals) streak events. DB enum extended in
  // 20260607120000_m4_notification_type_streak_values.sql. Default opt-in
  // "on" per cross-cuts § 5 (the JSONB prefs default '{}' reads as all-on).
  | "streak_milestone"
  | "streak_at_risk"
  | "freeze_token_applied"
  // M8 (10-trainer-features) trainer on-behalf / assignment events. DB enum
  // extended in 20260705150000_coach_notification_type_on_behalf_values.sql
  // (Phase 3 / 10.3). Default opt-in "on" per cross-cuts § 5.
  // (workout_assigned above is reused for the workout-assignment emit.)
  | "goal_assigned_by_trainer"
  | "workout_logged_on_behalf"
  | "measurement_logged_on_behalf"
  | "nutrition_target_set_by_trainer"
  // M17 (Send brief) — coach → client free-text brief. DB enum extended in
  // 20260709120000_coach_brief_notification_type.sql. Default opt-in "on"
  // per cross-cuts § 5.
  | "coach_brief"
  // Trainer-client-caps — a client's join was rejected because the trainer is
  // at their plan's client-slot limit; the TRAINER is notified with the
  // upgrade pointer. DB enum extended in
  // 20260711120000_trainer_client_limit_reached_notification_type.sql.
  // Default opt-in "on" per cross-cuts § 5.
  | "trainer_client_limit_reached"
  // Coach Mode Phase 8 — a coach accepted a client-initiated (invite-code)
  // pending relationship; sent to the ATHLETE. DB enum extended in
  // 20260711140100_coach_request_accepted_notification_type.sql. Default
  // opt-in "on" per cross-cuts § 5.
  | "coach_request_accepted"
  // 25-coach-client-offboarding — a coach↔client relationship ended; sent to
  // the COUNTERPARTY (client when the coach removed them, coach when the
  // client left). DB enum extended in
  // 20260720120100_coaching_relationship_ended_notification_type.sql. Default
  // opt-in "on" per cross-cuts § 5.
  | "coaching_relationship_ended"
  // Subscription-transfer notice — sent to the account that LOST a subscription
  // when RevenueCat transferred it elsewhere. DB enum extended in
  // 20260728120000_subscription_transferred_notification_type.sql. Deliberately
  // NOT added to the mobile `NOTIFICATION_TYPES` union: that would need an app
  // build, and the renderer is forward-compatible (`WireNotificationType` +
  // `notificationTypeLabel` humanise an unknown value to "Subscription
  // transferred"). Leaving it off the preferences list also means it has no
  // mute toggle, which is right for a transactional account notice.
  //
  // ⚠ ORDERING TRAP for whoever registers this type in a future app build:
  // `preferencesSetHandler` hard-400s the WHOLE request on any key absent from
  // `NOTIFICATION_TYPES` below, and the mobile preferences screen builds its POST
  // body from mobile's own list. So adding it to mobile FIRST breaks every
  // preferences save until the backend array is extended — extend the array here
  // in the same release or earlier, never later.
  | "subscription_transferred"
  // Design D (PER-118) — a coach sent the client a meal plan. DB enum extended
  // in 20261121000118_meal_plans_coach_assignments.sql. Off the preferences
  // list for the same ordering reason as `subscription_transferred`: 1.2.0's
  // renderer already shows an unknown type.
  | "meal_plan_assigned"
  // Design C (PER-117) — `coach_event` (a coach's push about a client, in the
  // coach's own inbox), `form_request` and `form_reminder` (an athlete's form
  // is due). DB enum extended in 20261123120117_coach_events_notifications.sql.
  // Off the preferences list for the same reason (so /notifications/
  // preferences is unchanged); 1.2.0 renders them with the generic row.
  | "coach_event"
  | "form_request"
  | "form_reminder"
  // Design I (PER-123) — an athlete's coach booking: booked, moved, cancelled
  // or its reminder (`data.action`). DB enum extended in
  // 20261125123634_coach_sessions_calendar.sql. Off the preferences list for
  // the same reason (so /notifications/preferences is unchanged).
  | "coach_session"
  // A coach invited the email this athlete's account uses (the invite route
  // for a client profile). `data.deepLink` opens accept-invite with the code.
  // DB enum extended in 20261210120000_coach_invite_notification_type.sql.
  // Off the preferences list for the same reason as `coach_session`.
  | "coach_invite"
  // The athlete's in-app row for new messages from their coach: one unread
  // row per coaching thread, bumped as more arrive (never pushed — Stream
  // pushes the message itself). DB enum extended in
  // 20261210120100_coach_message_notification_type.sql. Off the preferences
  // list for the same reason as `coach_session`.
  | "coach_message"
  // One-phone partner workouts (PER-253): arrival and reminders to the
  // recipient, the outcome to the sender (`data.action`). DB enum extended in
  // 20261222092000_sent_workout_notification_type.sql. Off the preferences
  // list for the same reason as `coach_session`.
  | "sent_workout";

/** `related_entity_type` of a coach's change; the id is its audit row (PER-262). */
export const WORKOUT_CHANGE = "workout_change";

export const NOTIFICATION_TYPES: readonly NotificationType[] = [
  "workout_assigned",
  "friend_request",
  "pt_request",
  "pt_accepted",
  "physio_request",
  "physio_accepted",
  "workout_reminder",
  "goal_milestone",
  "trainer_feedback",
  "streak_milestone",
  "streak_at_risk",
  "freeze_token_applied",
  "goal_assigned_by_trainer",
  "workout_logged_on_behalf",
  "measurement_logged_on_behalf",
  "nutrition_target_set_by_trainer",
  "coach_brief",
  "trainer_client_limit_reached",
  "coach_request_accepted",
  "coaching_relationship_ended",
] as const;

/**
 * Wire shape returned by the list endpoint. Pure projection of the
 * underlying Drizzle `notifications.$inferSelect`, with date/JSONB
 * fields normalised to ISO strings / plain objects.
 *
 * Spec: specs/09-notifications-social/design.md § Backend endpoints.
 */
export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string | null;
  data: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  createdAt: string;
}

export interface ListFilters {
  limit: number;
  cursor?: string;
  unreadOnly: boolean;
}

/**
 * Result of a keyset list page. `rows` holds up to `limit`
 * notifications; `nextCursor` is an opaque token for fetching the next
 * (older) page, or `null` when the caller has reached the end.
 *
 * Spec: specs/09-notifications-social/design.md § Backend endpoints
 *       > GET /notifications.
 */
export interface ListPage {
  rows: AppNotification[];
  nextCursor: string | null;
}

/**
 * Decoded keyset cursor — the `(createdAt, id)` of the last row of the
 * previous page. The endpoint pages newest-first, so the next page is
 * everything strictly "older" than this position.
 */
interface DecodedCursor {
  createdAt: string;
  id: string;
}

/**
 * Thrown when a `cursor` query param cannot be decoded back into a
 * `(createdAt, id)` pair. The handler maps this to a 400 so a corrupt
 * token fails fast instead of silently restarting pagination (which
 * would loop the client forever).
 */
export class InvalidCursorError extends Error {
  constructor() {
    super("Invalid cursor");
    this.name = "InvalidCursorError";
  }
}

/**
 * Encode a `(createdAt, id)` position as an opaque base64url token:
 * base64url(JSON({ c: createdAt, i: id })). Opaque on purpose — the
 * client treats it as a blob and only echoes it back, so we can change
 * the keyset shape later without a contract break.
 */
export function encodeCursor(position: DecodedCursor): string {
  const json = JSON.stringify({ c: position.createdAt, i: position.id });
  return Buffer.from(json, "utf8").toString("base64url");
}

/**
 * Decode an opaque cursor token back into `(createdAt, id)`. Throws
 * `InvalidCursorError` on any malformed input — bad base64, non-JSON,
 * missing/empty fields, or a non-parseable timestamp.
 */
export function decodeCursor(token: string): DecodedCursor {
  let parsed: unknown;
  try {
    const json = Buffer.from(token, "base64url").toString("utf8");
    parsed = JSON.parse(json);
  } catch {
    throw new InvalidCursorError();
  }

  if (typeof parsed !== "object" || parsed === null) {
    throw new InvalidCursorError();
  }

  const { c, i } = parsed as { c?: unknown; i?: unknown };
  if (typeof c !== "string" || typeof i !== "string" || c === "" || i === "") {
    throw new InvalidCursorError();
  }
  if (Number.isNaN(new Date(c).getTime())) {
    throw new InvalidCursorError();
  }

  return { createdAt: c, id: i };
}

function toIsoString(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function toRequiredIsoString(value: Date | string | null | undefined): string {
  const iso = toIsoString(value);
  return iso ?? new Date(0).toISOString();
}

/**
 * Map a raw notifications row to the wire-format `AppNotification`.
 * Centralised so the list / mark-read / mark-all paths all emit the
 * same shape — mobile parses one envelope.
 */
function toAppNotification(row: {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string | null;
  data: Record<string, unknown> | null;
  isRead: boolean | null;
  readAt: Date | string | null;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  createdAt: Date | string | null;
}): AppNotification {
  return {
    id: row.id,
    userId: row.userId,
    type: row.type,
    title: row.title,
    message: row.message ?? null,
    data: (row.data ?? {}) as Record<string, unknown>,
    isRead: row.isRead === true,
    readAt: toIsoString(row.readAt),
    relatedEntityType: row.relatedEntityType ?? null,
    relatedEntityId: row.relatedEntityId ?? null,
    createdAt: toRequiredIsoString(row.createdAt),
  };
}

export interface CreateNotificationInput {
  type: NotificationType;
  title: string;
  message?: string | null;
  /** From `notice()`: writes the text in the recipient's language. */
  template?: TemplateRef;
  data?: Record<string, unknown>;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  /** PER-262: don't push before then (`heldPushesJob` does, unless released). */
  pushHeldUntil?: Date;
}

/**
 * The words to store for `userId`, in the language they use (PER-246), and the
 * template they came from. Text without a template is stored as it is.
 */
async function wordsFor(
  userId: string,
  input: Pick<CreateNotificationInput, "title" | "message" | "template">,
  db: DbOrTx,
) {
  const { template, title, message = null } = input;
  if (!template)
    return { title, message, templateKey: null, templateParams: null };
  const saved = { templateKey: template.key, templateParams: template.params };
  const language = await recipientLanguage(userId, db);
  // `notice()` already wrote the English.
  if (language === "en") return { title, message, ...saved };
  const written = renderNotification(
    template.key,
    template.params as NotificationParams[typeof template.key],
    language,
  );
  return {
    title: written.title,
    message: written.message ?? message,
    ...saved,
  };
}

/**
 * The database writes a few notifications itself, and only in English
 * (`create_pt_relationship_notifications`). It saves their template, so they
 * are put into the reader's language here, when they are read. English too: the
 * function still says "personal trainer" where the app says "coach" (PER-242).
 */
async function inReadersLanguage<
  Row extends {
    title: string;
    message: string | null;
    templateKey: string | null;
    templateParams: unknown;
  },
>(userId: string, rows: Row[]): Promise<Row[]> {
  const fromDatabase = (row: Row) =>
    row.templateKey !== null && DATABASE_TEMPLATES.has(row.templateKey);
  if (!rows.some(fromDatabase)) return rows;
  const language = await recipientLanguage(userId);
  return rows.map((row) => {
    if (!fromDatabase(row)) return row;
    const key = row.templateKey as TemplateRef["key"];
    const { title, message } = renderNotification(
      key,
      (row.templateParams ?? {}) as NotificationParams[typeof key],
      language,
    );
    return { ...row, title, message: message ?? row.message };
  });
}

/**
 * Still showing, and from `seenAt` or before. The app only knows `createdAt` to
 * the millisecond and Postgres keeps microseconds, so that whole millisecond
 * counts.
 */
const notDismissedUpTo = (seenAt: Date) =>
  and(
    isNull(notifications.dismissedAt),
    lt(notifications.createdAt, new Date(seenAt.getTime() + 1)),
  );

export class NotificationRepository {
  static readonly key = "NotificationRepository";

  /**
   * Insert one notification for `userId`. This is the single write path other
   * subsystems (the streak engine, PR detection) call to emit a notification
   * — added in M4 (06-progress-goals) because M7 shipped only the read/update
   * surface. M7 (09-notifications-social) owns delivery + rendering and will
   * converge on this writer.
   *
   * Ownership: `userId` is supplied by the trusted emitter (the JWT subject of
   * the event that triggered it), never from a request body.
   */
  async create(
    userId: string,
    input: CreateNotificationInput,
    // Optional transaction handle — the coach Send-brief write threads its
    // `db.transaction` handle through here so the notification insert (the
    // deliverable) and the `trainer_actions_audit` insert land in ONE
    // transaction (cross-cuts § 1.4.2). Same optional-`tx` pattern as
    // `GoalRepository.create` / `MeasurementRepository.create`.
    tx?: DbOrTx,
  ): Promise<AppNotification> {
    const db = tx ?? getDb();
    const rows = await db
      .insert(notifications)
      .values({
        userId,
        type: input.type,
        ...(await wordsFor(userId, input, db)),
        data: input.data ?? {},
        relatedEntityType: input.relatedEntityType ?? null,
        relatedEntityId: input.relatedEntityId ?? null,
        ...(input.pushHeldUntil ? { pushHeldUntil: input.pushHeldUntil } : {}),
      })
      .returning();

    const row = rows[0];
    return toAppNotification({
      ...row,
      type: row.type as NotificationType,
    });
  }

  /**
   * Take the held pushes that are due (PER-262), each once: clearing the time
   * is what claims it, so two runs can't both send it. One already read, or
   * removed from the list, needs no push any more.
   */
  async claimHeldPushes(now: Date): Promise<AppNotification[]> {
    const rows = await getDb()
      .update(notifications)
      .set({ pushHeldUntil: null })
      .where(lte(notifications.pushHeldUntil, now))
      .returning();
    return rows
      .filter((r) => r.isRead !== true && r.dismissedAt === null)
      .map((r) =>
        toAppNotification({ ...r, type: r.type as NotificationType }),
      );
  }

  /**
   * The coach's chat message told the client about a change, so its own
   * notification is read and never pushed (PER-262). So are `earlier` changes
   * still waiting for a reply: the coach saved more than once before sending it.
   */
  async releaseHeldPush(
    userId: string,
    relatedEntityId: string,
    earlier: string[] = [],
  ) {
    await getDb()
      .update(notifications)
      .set({ pushHeldUntil: null, isRead: true, readAt: new Date() })
      .where(
        and(
          eq(notifications.userId, userId),
          eq(notifications.relatedEntityType, WORKOUT_CHANGE),
          or(
            eq(notifications.relatedEntityId, relatedEntityId),
            and(
              inArray(notifications.relatedEntityId, earlier),
              isNotNull(notifications.pushHeldUntil),
            ),
          ),
          eq(notifications.isRead, false),
        ),
      );
  }

  /**
   * List the user's notifications, newest-first. Keyset (cursor)
   * pagination ordered `created_at DESC, id DESC`. `cursor` encodes the
   * `(createdAt, id)` of the last row of the previous page; the next
   * page is everything strictly older. `unreadOnly=true` ANDs
   * `is_read = false` into the WHERE clause.
   *
   * Fetches `limit + 1` rows: if a surplus row comes back there's
   * another page, so we drop it and emit `nextCursor` from the last
   * kept row; otherwise `nextCursor` is `null`.
   *
   * Ownership: `userId` is the JWT subject — handler MUST NOT take it
   * from the request body.
   *
   * Throws `InvalidCursorError` if `cursor` is malformed.
   */
  async list(userId: string, filters: ListFilters): Promise<ListPage> {
    const db = getDb();
    const { limit, cursor, unreadOnly } = filters;

    const conditions = [
      eq(notifications.userId, userId),
      isNull(notifications.dismissedAt),
    ];
    if (unreadOnly) {
      conditions.push(eq(notifications.isRead, false));
    }
    if (cursor !== undefined) {
      const { createdAt, id } = decodeCursor(cursor);
      // Keyset predicate, stable across non-unique created_at, and
      // microsecond-precise: the cursor's `createdAt` is the full
      // `timestamptz::text` of the last row of the previous page, so we
      // cast it back to `timestamptz` for an exact comparison.
      // Comparing against a JS `Date` (millisecond precision) would skip
      // sibling rows whose created_at falls in the truncated sub-ms gap.
      //   created_at < c OR (created_at = c AND id < i)
      const keyset = or(
        sql`${notifications.createdAt} < ${createdAt}::timestamptz`,
        and(
          sql`${notifications.createdAt} = ${createdAt}::timestamptz`,
          lt(notifications.id, id),
        ),
      );
      // `or(...)` is only undefined with zero args; guard for the type.
      if (keyset) conditions.push(keyset);
    }

    const rows = await db
      .select({
        id: notifications.id,
        userId: notifications.userId,
        type: notifications.type,
        title: notifications.title,
        message: notifications.message,
        data: notifications.data,
        isRead: notifications.isRead,
        readAt: notifications.readAt,
        relatedEntityType: notifications.relatedEntityType,
        relatedEntityId: notifications.relatedEntityId,
        templateKey: notifications.templateKey,
        templateParams: notifications.templateParams,
        createdAt: notifications.createdAt,
        // Full-precision (microsecond) cursor key. `timestamptz::text`
        // round-trips losslessly through `::timestamptz`, unlike a JS
        // Date which truncates to milliseconds. Used ONLY for the
        // opaque cursor — the wire `createdAt` stays a millisecond ISO.
        createdAtCursor: sql<string>`${notifications.createdAt}::text`,
      })
      .from(notifications)
      .where(and(...conditions))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;

    const mapped = (await inReadersLanguage(userId, pageRows)).map((row) =>
      toAppNotification({
        ...row,
        type: row.type as NotificationType,
      }),
    );

    const lastRow = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && lastRow !== undefined
        ? encodeCursor({ createdAt: lastRow.createdAtCursor, id: lastRow.id })
        : null;

    return { rows: mapped, nextCursor };
  }

  /**
   * Total unread count for the user — drives the bell-icon badge.
   * Returned alongside the list response so the mobile client gets
   * the badge in the same round-trip.
   */
  async countUnread(userId: string): Promise<number> {
    const db = getDb();
    const result = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, userId),
          eq(notifications.isRead, false),
          isNull(notifications.dismissedAt),
        ),
      );
    return result[0]?.total ?? 0;
  }

  /**
   * Mark a single notification as read. Ownership is folded into the
   * UPDATE's WHERE clause (M2 learning #14): no TOCTOU, one round-trip,
   * wrong-user and missing-row collapse to the same "no rows updated"
   * outcome. Returns the updated row, or `null` if zero rows matched
   * — the handler maps that to 404 without leaking existence.
   *
   * Idempotent: re-marking an already-read row returns the row again
   * (the WHERE still matches; UPDATE sets the same values).
   *
   * Inspector Brad PR #81 sweep 2: the WHERE intentionally lacks an
   * `is_read = false` filter so the sync-queue replay path stays
   * idempotent — re-marking an already-read row must still resolve.
   * BUT a naive `readAt: new Date()` overwrites the original
   * read-moment on every replay, advancing the timestamp by however
   * long the offline queue sat. Use `COALESCE(read_at, NOW())` so the
   * first read wins and subsequent replays preserve the original
   * timestamp — matching `markAllRead`, which filters unread at the
   * row level.
   */
  async markRead(
    userId: string,
    notificationId: string,
  ): Promise<AppNotification | null> {
    const db = getDb();

    const result = await db
      .update(notifications)
      .set({
        isRead: true,
        readAt: sql`COALESCE(${notifications.readAt}, NOW())`,
      })
      .where(
        and(
          eq(notifications.id, notificationId),
          eq(notifications.userId, userId),
        ),
      )
      .returning();

    const [row] = await inReadersLanguage(userId, result);
    if (!row) return null;

    return toAppNotification({
      ...row,
      type: row.type as NotificationType,
    });
  }

  /**
   * The user's newest notification of `type` about one entity, read or not,
   * removed or not, or null. Scoped to `userId`. Used to fold a burst of events into one row.
   */
  async latestForEntity(
    userId: string,
    type: NotificationType,
    relatedEntityId: string,
    tx?: DbOrTx,
  ): Promise<AppNotification | null> {
    const rows = await (tx ?? getDb())
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, userId),
          eq(notifications.type, type),
          eq(notifications.relatedEntityId, relatedEntityId),
        ),
      )
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(1);
    const row = rows[0];
    return row
      ? toAppNotification({ ...row, type: row.type as NotificationType })
      : null;
  }

  /**
   * Update an UNREAD notification of the user's in place and move it to the
   * top of their list (`created_at` now). Null when it was read or removed
   * meanwhile (or isn't theirs), so the caller can write a new row instead.
   */
  async refreshUnread(
    userId: string,
    notificationId: string,
    patch: {
      title: string;
      message: string | null;
      template?: TemplateRef;
      data: Record<string, unknown>;
    },
    tx?: DbOrTx,
  ): Promise<AppNotification | null> {
    const db = tx ?? getDb();
    const rows = await db
      .update(notifications)
      .set({
        ...(await wordsFor(userId, patch, db)),
        data: patch.data,
        createdAt: new Date(),
      })
      .where(
        and(
          eq(notifications.id, notificationId),
          eq(notifications.userId, userId),
          eq(notifications.isRead, false),
          isNull(notifications.dismissedAt),
        ),
      )
      .returning();
    const row = rows[0];
    return row
      ? toAppNotification({ ...row, type: row.type as NotificationType })
      : null;
  }

  /**
   * Mark every unread notification for the user as read in one UPDATE.
   * Returns the number of rows newly flipped. Already-read rows are
   * not touched (the WHERE filters them out), so a second call returns
   * 0 — idempotent.
   *
   * Ownership: `user_id = userId` is the only WHERE clause besides the
   * unread filter; cross-user mark-all is impossible.
   */
  async markAllRead(userId: string): Promise<number> {
    const db = getDb();

    const result = await db
      .update(notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(
        and(eq(notifications.userId, userId), eq(notifications.isRead, false)),
      )
      .returning({ id: notifications.id });

    return result.length;
  }

  /**
   * Hide one notification from the user's list and unread count. The row is
   * kept: form requests, invites and coach messages look for it before they
   * send again.
   *
   * `seenAt` is the `createdAt` the user was looking at. A message row that has
   * been bumped since then holds something they haven't seen, so it stays.
   * False when it isn't theirs or doesn't exist. Safe to repeat.
   */
  async dismiss(
    userId: string,
    notificationId: string,
    seenAt: Date,
  ): Promise<boolean> {
    const db = getDb();
    const mine = and(
      eq(notifications.id, notificationId),
      eq(notifications.userId, userId),
    );
    const [row] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(mine);
    if (!row) return false;
    await db
      .update(notifications)
      .set({ dismissedAt: new Date() })
      .where(and(mine, notDismissedUpTo(seenAt)));
    return true;
  }

  /**
   * Hide everything the user had up to `seenAt`, the newest `createdAt` on
   * their screen. Anything that arrived later stays. Returns how many it hid.
   */
  async dismissAll(userId: string, seenAt: Date): Promise<number> {
    const hidden = await getDb()
      .update(notifications)
      .set({ dismissedAt: new Date() })
      .where(and(eq(notifications.userId, userId), notDismissedUpTo(seenAt)))
      .returning({ id: notifications.id });
    return hidden.length;
  }
}
