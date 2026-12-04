import { and, asc, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import {
  coachEvents,
  coachNotificationSettings,
  profiles,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { getEnvOrDefault } from "@persistence/api-utils/env";
import {
  EMAIL_ORIGIN,
  emailButton,
  emailFooterText,
  emailParagraph,
  escapeHtml,
  renderEmailShell,
} from "../../email/emailShell";
import { sendEmail } from "../../leads/resendClient";
import { pushText } from "./kinds";

/**
 * Coach notification emails (PER-201, C6b "Email" and "Notification and
 * email"). An event whose channel includes email is written with
 * `payload.emailPending = true`. Delivery claims it by removing that flag in
 * one UPDATE (`… WHERE payload->>'emailPending' = 'true' RETURNING`), so two
 * callers never email the same event, and needs no new column. Quiet hours
 * hold pushes only: emails still arrive (C6b copy).
 *
 * Email is available when the process has a Resend key; without one the
 * settings hide the email choices (`emailAvailable: false`) and nothing is
 * claimed. A process with no key (the streak sweep) still flags the event,
 * and the coach scheduler's sweep sends it, but only for events from the
 * last day, so a key added later never sends a backlog of stale emails.
 */

export const EMAIL_PENDING = "emailPending";

/** The sweep's window: older pending emails are left unsent. */
export const EMAIL_SWEEP_WINDOW_MS = 24 * 60 * 60 * 1000;

/** The claim's guard. The key is a literal so the operator types resolve. */
const EMAIL_IS_PENDING = sql`${coachEvents.payload} ->> 'emailPending' = 'true'`;

/** True when this stage can send email (a Resend key is set). */
export function emailAvailable(): boolean {
  return getEnvOrDefault("RESEND_API_KEY", "").trim().length > 0;
}

/** Where the email's button goes: the coach's notifications on the web. */
export const COACH_NOTIFICATIONS_URL = `${EMAIL_ORIGIN}/coach/notifications`;

/** One event's email: the push's words, a button, the settings pointer. */
export function coachEmail(
  kind: string,
  name: string,
  payload: Record<string, unknown>,
): { subject: string; text: string; html: string } {
  const { title, body } = pushText(kind, name, payload);
  const why =
    "You get this email because of your notification settings. Change them in Persistence: You, then Notifications.";
  const text = [
    title,
    body,
    `Open your notifications: ${COACH_NOTIFICATIONS_URL}`,
    why,
    emailFooterText(),
  ]
    .filter(Boolean)
    .join("\n\n");
  const html = renderEmailShell({
    title,
    bodyHtml: [
      `<h1 style="margin:0 0 20px;font-size:24px;line-height:32px;">${escapeHtml(title)}</h1>`,
      body ? emailParagraph(body) : "",
      emailButton("Open notifications", COACH_NOTIFICATIONS_URL),
      `<p style="margin:0;font-size:13px;line-height:20px;color:#5c5a62;">${escapeHtml(why)}</p>`,
    ].join(""),
  });
  return { subject: title, text, html };
}

type Mailer = typeof sendEmail;

/** The names emails use: the client's name, else "Your client". */
async function namesOf(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await getDb()
    .select({ id: profiles.id, fullName: profiles.fullName })
    .from(profiles)
    .where(inArray(profiles.id, ids));
  return new Map(rows.map((r) => [r.id, r.fullName?.trim() || "Your client"]));
}

/** Coaches' email addresses, for accounts that aren't deleted. */
async function addressesOf(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await getDb()
    .select({ id: profiles.id, email: profiles.email })
    .from(profiles)
    .where(and(inArray(profiles.id, ids), isNull(profiles.deletedAt)));
  return new Map(
    rows.flatMap((r) => (r.email?.trim() ? [[r.id, r.email.trim()]] : [])),
  );
}

/**
 * Email the events in `eventIds` that still have `emailPending`. Each is
 * claimed first, so it is emailed once; a failed send is logged and not
 * retried (best-effort, like pushes). Never throws. Returns emails sent.
 */
export async function deliverCoachEmails(
  eventIds: string[],
  mailer: Mailer = sendEmail,
): Promise<number> {
  if (eventIds.length === 0 || !emailAvailable()) return 0;
  try {
    const claimed = await getDb()
      .update(coachEvents)
      .set({ payload: sql`${coachEvents.payload} - 'emailPending'` })
      .where(and(inArray(coachEvents.id, eventIds), EMAIL_IS_PENDING))
      .returning();
    if (claimed.length === 0) return 0;
    const names = await namesOf([
      ...new Set(claimed.flatMap((e) => (e.clientId ? [e.clientId] : []))),
    ]);
    const to = await addressesOf([...new Set(claimed.map((e) => e.trainerId))]);
    let sent = 0;
    for (const e of claimed) {
      const address = to.get(e.trainerId);
      if (!address) continue;
      const name = (e.clientId && names.get(e.clientId)) || "Your client";
      try {
        await mailer({ to: address, ...coachEmail(e.kind, name, e.payload) });
        sent += 1;
      } catch (err) {
        console.warn(`[coach-events] email failed for ${e.id}:`, err);
      }
    }
    return sent;
  } catch (err) {
    console.warn("[coach-events] email delivery failed:", err);
    return 0;
  }
}

/**
 * Events still waiting for their email, written before `before` but within
 * the sweep window, oldest first (the scheduler sweep).
 *
 * Bounded without a new index (Inspector Brad #622): only an explicit email
 * choice flags an event (no default emails), so the sweep first reads the
 * coaches whose settings include email (one row per coach), then only their
 * rows changed inside the window. `coach_events_trainer_updated_idx`
 * (trainer_id, updated_at) serves that: a row created in the window has
 * `updated_at >= created_at`. A coach who has since turned email off isn't
 * swept. Follow-up for Brad: a partial index on `(created_at) WHERE payload ?
 * 'emailPending'` would let the sweep skip the settings read.
 */
export async function pendingEmailIds(
  before: Date,
  limit: number,
): Promise<string[]> {
  const db = getDb();
  const since = new Date(before.getTime() - EMAIL_SWEEP_WINDOW_MS);
  const coaches = await db
    .select({ id: coachNotificationSettings.trainerId })
    .from(coachNotificationSettings)
    .where(
      sql`exists (select 1 from jsonb_each_text(${coachNotificationSettings.channels}) as c(kind, channel) where c.channel in ('email', 'both'))`,
    );
  if (coaches.length === 0) return [];
  const rows = await db
    .select({ id: coachEvents.id })
    .from(coachEvents)
    .where(
      and(
        inArray(
          coachEvents.trainerId,
          coaches.map((c) => c.id),
        ),
        gt(coachEvents.updatedAt, since),
        EMAIL_IS_PENDING,
        lt(coachEvents.createdAt, before),
        gt(coachEvents.createdAt, since),
      ),
    )
    .orderBy(asc(coachEvents.createdAt))
    .limit(limit);
  return rows.map((r) => r.id);
}

/** Strip the delivery flag before an event's payload leaves the server. */
export function publicPayload(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  if (!(EMAIL_PENDING in payload)) return payload;
  const { [EMAIL_PENDING]: _flag, ...rest } = payload;
  return rest;
}
