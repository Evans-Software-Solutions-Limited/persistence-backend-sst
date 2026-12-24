import { and, asc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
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
import { recipientLanguages } from "../../notifications/text/recipientLanguage";
import { type Language, translator } from "../../notifications/text/serverText";
import { pushText } from "./kinds";
import { stillWanted } from "./stillWanted";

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
/** Failed sends so far (Inspector Brad #622: retries are capped). */
export const EMAIL_ATTEMPTS = "emailAttempts";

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
  client: string | null,
  payload: Record<string, unknown>,
  language: Language = "en",
): { subject: string; text: string; html: string } {
  const t = translator(language);
  const { title, body } = pushText(kind, client, payload, null, language);
  const why = t("notifications:coachEmail.why");
  const text = [
    title,
    body,
    t("notifications:coachEmail.open", { url: COACH_NOTIFICATIONS_URL }),
    why,
    emailFooterText(undefined, language),
  ]
    .filter(Boolean)
    .join("\n\n");
  const html = renderEmailShell({
    language,
    title,
    bodyHtml: [
      `<h1 style="margin:0 0 20px;font-size:24px;line-height:32px;">${escapeHtml(title)}</h1>`,
      body ? emailParagraph(body) : "",
      emailButton(
        t("notifications:coachEmail.button"),
        COACH_NOTIFICATIONS_URL,
      ),
      `<p style="margin:0;font-size:13px;line-height:20px;color:#5c5a62;">${escapeHtml(why)}</p>`,
    ].join(""),
  });
  return { subject: title, text, html };
}

type Mailer = typeof sendEmail;

/** The clients' names; one with no name on their profile is left out. */
async function namesOf(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await getDb()
    .select({ id: profiles.id, fullName: profiles.fullName })
    .from(profiles)
    .where(inArray(profiles.id, ids));
  return new Map(
    rows.flatMap((r) =>
      r.fullName?.trim() ? [[r.id, r.fullName.trim()] as const] : [],
    ),
  );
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

/** Rows claimed per UPDATE: a failure can only strand this many. */
export const EMAIL_CHUNK = 10;
/** Gap between sends: Resend's default limit is 2 requests a second. */
export const EMAIL_SEND_GAP_MS = 550;
/** Sends tried per event before it is given up (a bad address, an outage). */
export const EMAIL_MAX_ATTEMPTS = 3;

/** When this process last started a send (the gap spans calls). */
let lastSendAt: number | null = null;

/** Forget the last send's time (tests). */
export function resetEmailPacing(): void {
  lastSendAt = null;
}

export interface EmailDeliveryOptions {
  chunkSize?: number;
  /**
   * Epoch ms after which nothing new is claimed or sent. The caller leaves
   * room before its own timeout for one last send and its write.
   */
  deadline?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** How long one send may take before it is abandoned and retried. */
  sendTimeoutMs?: number;
}

/** One send's limit (Inspector Brad #622). */
export const EMAIL_SEND_TIMEOUT_MS = 10_000;

/** Refusals about the whole account (bad key, unverified domain). */
const ACCOUNT_WIDE = new Set([401, 403]);

/** The HTTP status in `sendEmail`'s error ("Resend send-email failed: 429 …"). */
function statusOf(err: unknown): number | null {
  const m = /failed: (\d{3})/.exec(err instanceof Error ? err.message : "");
  return m ? Number(m[1]) : null;
}

/** Worth another try: rate limited, a server error, or no answer at all. */
function retryable(status: number | null): boolean {
  return status === null || status === 429 || status >= 500;
}

/**
 * Put events back for the next run, optionally recording an attempt. Not one
 * that stopped being wanted while it was being sent (PER-242).
 */
async function putBack(ids: string[], attempts?: number): Promise<void> {
  if (ids.length === 0) return;
  const patch = JSON.stringify({
    [EMAIL_PENDING]: true,
    ...(attempts === undefined ? {} : { [EMAIL_ATTEMPTS]: attempts }),
  });
  await getDb()
    .update(coachEvents)
    .set({ payload: sql`${coachEvents.payload} || ${patch}::jsonb` })
    .where(and(inArray(coachEvents.id, ids), stillWanted()));
}

/** One claimed event, asked again just before its email goes out. */
async function isStillWanted(id: string): Promise<boolean> {
  const rows = await getDb()
    .select({ id: coachEvents.id })
    .from(coachEvents)
    .where(and(eq(coachEvents.id, id), stillWanted()));
  return rows.length > 0;
}

/** Record a final failed attempt (the event stays unflagged). */
async function giveUp(id: string, attempts: number): Promise<void> {
  const patch = JSON.stringify({ [EMAIL_ATTEMPTS]: attempts });
  await getDb()
    .update(coachEvents)
    .set({ payload: sql`${coachEvents.payload} || ${patch}::jsonb` })
    .where(eq(coachEvents.id, id));
}

/**
 * Email the events in `eventIds` that still have `emailPending` (Inspector
 * Brad #622). They are claimed `EMAIL_CHUNK` at a time, so a crash or a
 * timeout can only strand one chunk, and sent one by one with a pause
 * between sends, each cut off after `EMAIL_SEND_TIMEOUT_MS`. A 5xx or no
 * answer is put back pending with `emailAttempts` counted, up to
 * `EMAIL_MAX_ATTEMPTS`. A 429 (rate limit) or a 401/403 (the account is
 * refused) counts nothing: the event and the rest of its chunk are put back
 * and the run stops. Past the deadline
 * nothing new is claimed or sent: the rest is left for the next sweep. A
 * sent email is never put back. Never throws. Returns emails sent.
 */
export async function deliverCoachEmails(
  eventIds: string[],
  mailer: Mailer = sendEmail,
  options: EmailDeliveryOptions = {},
): Promise<number> {
  if (eventIds.length === 0 || !emailAvailable()) return 0;
  const chunkSize = options.chunkSize ?? EMAIL_CHUNK;
  const now = options.now ?? Date.now;
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const sendTimeoutMs = options.sendTimeoutMs ?? EMAIL_SEND_TIMEOUT_MS;
  const outOfTime = () =>
    options.deadline !== undefined && now() >= options.deadline;
  let sent = 0;
  try {
    for (let at = 0; at < eventIds.length; at += chunkSize) {
      if (outOfTime()) break;
      const claimed = await getDb()
        .update(coachEvents)
        .set({ payload: sql`${coachEvents.payload} - 'emailPending'` })
        .where(
          and(
            inArray(coachEvents.id, eventIds.slice(at, at + chunkSize)),
            EMAIL_IS_PENDING,
          ),
        )
        .returning();
      if (claimed.length === 0) continue;
      const names = await namesOf([
        ...new Set(claimed.flatMap((e) => (e.clientId ? [e.clientId] : []))),
      ]);
      const coaches = [...new Set(claimed.map((e) => e.trainerId))];
      const to = await addressesOf(coaches);
      const languageOf = await recipientLanguages(coaches);
      for (let i = 0; i < claimed.length; i++) {
        const e = claimed[i]!;
        const address = to.get(e.trainerId);
        if (!address) continue;
        if (outOfTime()) {
          await putBack(claimed.slice(i).map((r) => r.id));
          return sent;
        }
        // The gap is kept across calls in this process, not per call
        // (Inspector Brad #622): back-to-back deliveries stay under the limit.
        if (lastSendAt !== null) {
          const wait = lastSendAt + EMAIL_SEND_GAP_MS - now();
          if (wait > 0) await sleep(wait);
        }
        lastSendAt = now();
        const client = (e.clientId && names.get(e.clientId)) || null;
        try {
          // Its turn can come long after the claim. Inside the try, so a
          // failed check is retried like a failed send.
          if (!(await isStillWanted(e.id))) continue;
          // A stalled call is cut off and takes the "no answer" retry path.
          // The key is stable per event, so a retry after a timeout or a 5xx
          // that Resend had in fact accepted is not sent twice (24h keys,
          // the same as the sweep window).
          await mailer({
            to: address,
            ...coachEmail(
              e.kind,
              client,
              publicPayload(e.payload),
              languageOf(e.trainerId),
            ),
            signal: AbortSignal.timeout(sendTimeoutMs),
            idempotencyKey: `coach-event/${e.id}`,
          });
          sent += 1;
        } catch (err) {
          const status = statusOf(err);
          if (status !== null && ACCOUNT_WIDE.has(status)) {
            // The key or the sending domain is refused: every send would
            // fail. Nothing is counted against the events; all wait for the
            // next sweep (Inspector Brad #622).
            console.error(
              `[coach-events] email account refused (${status}): check the Resend key and the sending domain. Coach emails are held.`,
            );
            await putBack(claimed.slice(i).map((r) => r.id));
            return sent;
          }
          const prior = Number(e.payload[EMAIL_ATTEMPTS] ?? 0) || 0;
          // Being rate limited says nothing about this email: not counted.
          const attempts = status === 429 ? prior : prior + 1;
          console.warn(
            `[coach-events] email failed for ${e.id} (attempt ${attempts}):`,
            err,
          );
          if (status === 429) {
            // Rate limited: this one and the rest wait for the next sweep.
            await putBack([e.id], prior > 0 ? prior : undefined);
            await putBack(claimed.slice(i + 1).map((r) => r.id));
            return sent;
          }
          if (retryable(status) && attempts < EMAIL_MAX_ATTEMPTS) {
            await putBack([e.id], attempts);
          } else {
            await giveUp(e.id, attempts);
          }
        }
      }
    }
    return sent;
  } catch (err) {
    console.warn("[coach-events] email delivery failed:", err);
    return sent;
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

/** Strip the delivery fields before an event's payload leaves the server. */
export function publicPayload(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  if (!(EMAIL_PENDING in payload) && !(EMAIL_ATTEMPTS in payload)) {
    return payload;
  }
  const {
    [EMAIL_PENDING]: _flag,
    [EMAIL_ATTEMPTS]: _attempts,
    ...rest
  } = payload;
  return rest;
}
