import { and, eq, gt, isNull, ne, sql } from "drizzle-orm";
import {
  coachClientProfiles,
  notifications,
  profiles,
  trainerInviteCodes,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { formatDate } from "@persistence/i18n";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import { NotificationRepository } from "../repositories/notificationRepository";
import {
  EMAIL_ORIGIN,
  emailButton,
  emailFooterText,
  emailParagraph,
  emailSummary,
  escapeHtml,
  renderEmailShell,
} from "../email/emailShell";
import { isRetryableEmailError, sendEmail } from "../leads/resendClient";
import { NotificationDispatcher } from "../notifications/push/notificationDispatcher";
import { captureServerError } from "../../shared/sentry";
import { notice } from "../notifications/text/notificationText";
import {
  languagesOffered,
  recipientLanguage,
} from "../notifications/text/recipientLanguage";
import { type Language, translator } from "../notifications/text/serverText";
import { inviteLink } from "./clientProfileRepository";
import {
  type ClientInviteQueue,
  sqsClientInviteQueue,
} from "./clientInviteQueue";

/**
 * Delivering a client profile's invite (POST …/client-profiles/:id/invite):
 *
 *  - an email to the profile's contact address with the coach's name, the
 *    code and the accept link;
 *  - when that address is an existing account's, an in-app notification and
 *    push (`coach_invite`) that opens accept-invite with the code filled in.
 *
 * Neither runs in the request. The route only queues one message, the same
 * for every address (`requestClientInviteDelivery`), so its response time
 * can't show whether the address has an account. The queue's worker
 * (`deliverClientInvite`, via `clientInviteWorker.ts`) sends both, and
 * retries are safe: the email carries a per-code Idempotency-Key and the
 * notification is skipped when one already exists for the code.
 */

/** Resend's per-send limit (as coach event emails, PER-201). */
const SEND_TIMEOUT_MS = 10_000;

/** Where "Get the app" goes: the site, which links both stores. */
export const INVITE_APP_URL = EMAIL_ORIGIN;

export interface InviteEmailInput {
  /** The coach's full name; null (or blank) when their profile has none. */
  coachName: string | null;
  clientFirst: string;
  code: string;
  link: string;
  expiresAt: Date;
}

/** The day a code expires, in UK time. */
const expiryDate = (d: Date, language: Language): string =>
  formatDate(d, language, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
  });

/**
 * The invite email (Brad, Dec 2026: personal, from the coach): who set the
 * client up, what having them as a coach means, the code, and how to accept.
 * A coach with no name on their profile reads as "Your coach".
 */
export function buildClientInviteEmail(
  input: InviteEmailInput,
  language: Language = "en",
): {
  subject: string;
  text: string;
  html: string;
} {
  const t = translator(language);
  const coach = input.coachName?.trim() || null;
  const coachFirst = coach ? coach.split(/\s+/)[0]! : null;
  const client = input.clientFirst || t("notifications:inviteEmail.there");
  const named = { coach: coach ?? t("notifications:names.yourCoach") };
  const subject = t("notifications:inviteEmail.subject", named);
  const title = t("notifications:inviteEmail.title", named);
  const intro = coach
    ? t("notifications:inviteEmail.intro", { client, coach })
    : t("notifications:inviteEmail.introNoName", { client });
  const meaning = coachFirst
    ? t("notifications:inviteEmail.meaning", { coach: coachFirst })
    : t("notifications:inviteEmail.meaningNoName");
  const action = t("notifications:inviteEmail.action");
  const steps = [
    t("notifications:inviteEmail.stepApp"),
    t("notifications:inviteEmail.stepCode"),
    coachFirst
      ? t("notifications:inviteEmail.stepShare", { coach: coachFirst })
      : t("notifications:inviteEmail.stepShareNoName"),
  ];
  const code = t("notifications:inviteEmail.code");
  const expiresLabel = t("notifications:inviteEmail.expires");
  const expires = expiryDate(input.expiresAt, language);
  const getApp = t("notifications:inviteEmail.getApp");
  const how = t("notifications:inviteEmail.how");
  const ignore = t("notifications:inviteEmail.ignore");
  const text = [
    title,
    intro,
    meaning,
    action,
    `${code}: ${input.code}`,
    `${expiresLabel}: ${expires}`,
    `${getApp}: ${INVITE_APP_URL}`,
    `${t("notifications:inviteEmail.openOnPhone")}: ${input.link}`,
    `${how}\n${steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
    ignore,
    emailFooterText(undefined, language),
  ].join("\n\n");
  // The accept link is the app's own scheme, which `emailUrl` (http/https
  // only) refuses; it is built from a code of A-Z and 2-9, and escaped.
  const appLink = `<a href="${escapeHtml(input.link)}" style="color:#002c62;">${escapeHtml(t("notifications:inviteEmail.open"))}</a>`;
  const html = renderEmailShell({
    language,
    title: subject,
    bodyHtml: [
      `<h1 style="margin:0 0 20px;font-size:24px;line-height:32px;">${escapeHtml(title)}</h1>`,
      emailParagraph(intro),
      emailParagraph(meaning),
      emailParagraph(action),
      emailSummary([
        [code, input.code],
        [expiresLabel, expires],
      ]),
      emailButton(getApp, INVITE_APP_URL),
      `<p style="margin:0 0 20px;font-size:16px;line-height:26px;">${appLink}</p>`,
      `<h2 style="font-size:21px;line-height:28px;margin:8px 0 16px;">${escapeHtml(how)}</h2>`,
      steps.map((s, i) => emailParagraph(`${i + 1}. ${s}`)).join(""),
      emailParagraph(ignore),
    ].join(""),
  });
  return { subject, text, html };
}

/** The athlete's in-app/push notice for an account that already exists. */
export function inviteNotification(
  coach: string | null,
  code: string,
  link: string,
) {
  return {
    type: "coach_invite" as const,
    ...notice("coachInvite", { coach, code }),
    data: { code, deepLink: link },
  };
}

export interface DeliveryDeps {
  mailer: typeof sendEmail;
  notices: Pick<NotificationRepository, "create">;
  dispatcher: Pick<NotificationDispatcher, "dispatchExisting">;
}

const defaultDeps = (): DeliveryDeps => ({
  mailer: sendEmail,
  notices: new NotificationRepository(),
  dispatcher: new NotificationDispatcher(),
});

function report(step: string, profileId: string, err: unknown): void {
  // No address, name or code in the log: only ids.
  console.warn(
    `[client-invite] ${step} failed for profile ${profileId}:`,
    err instanceof Error ? err.message : err,
  );
  captureServerError(err, { scope: "client-invite", step, profileId });
}

type Target = NonNullable<Awaited<ReturnType<typeof loadTarget>>> & {
  email: string;
};

async function emailInvite(
  target: Target,
  code: string,
  mailer: DeliveryDeps["mailer"],
  language: Language,
): Promise<void> {
  await mailer({
    to: target.email,
    ...buildClientInviteEmail(
      {
        coachName: target.coachName,
        clientFirst: target.clientFirst,
        code,
        link: inviteLink(code),
        expiresAt: target.expiresAt,
      },
      language,
    ),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    // Per code: a redelivered message, a replayed request or the route's
    // fallback can't send a second email for the same code.
    idempotencyKey: `client-invite/${target.codeId}`,
  });
}

export interface RequestDeps {
  queue: ClientInviteQueue;
  mailer: typeof sendEmail;
}

/**
 * The route's part, after the code is committed. It publishes one message,
 * the same for every address, and does nothing that depends on whether the
 * address has an account, so the coach's response can't show it. Never
 * throws: the invite already exists, and the coach still gets their 201.
 *
 * If the publish fails (or no queue is configured: tests, local runs) the
 * failure is logged and reported, and the route sends the email itself. The
 * email is the same work for every address; the account lookup and the
 * in-app notice are skipped, because doing them here would make a registered
 * address slower again. The email keeps its per-code key, so a publish that
 * did land after all can't email twice.
 */
export async function requestClientInviteDelivery(
  trainerId: string,
  profileId: string,
  code: string,
  deps: RequestDeps = { queue: sqsClientInviteQueue, mailer: sendEmail },
): Promise<void> {
  try {
    await deps.queue.send({ trainerId, profileId, code });
    return;
  } catch (err) {
    report("enqueue", profileId, err);
  }
  try {
    const target = await loadTarget(trainerId, profileId, code);
    if (!target?.email) return;
    // The coach's language: looking up the recipient's here is what the queue
    // exists to avoid (see above).
    await emailInvite(
      { ...target, email: target.email },
      code,
      deps.mailer,
      await recipientLanguage(trainerId),
    );
  } catch (err) {
    report("fallback email", profileId, err);
  }
}

export interface DeliveryOutcome {
  /** `no_target`: no live code for this coach and profile, or no address. */
  status: "delivered" | "no_target";
  /** A step failed in a way a later attempt could fix. */
  retry: boolean;
}

/**
 * The worker's part (`clientInviteWorker.ts`): email the invite and, for an
 * existing account, notify it. Scoped to the coach: the profile and the code
 * are read by `trainerId`, and only a live code is delivered (one cancelled,
 * used or expired while queued is not).
 *
 * Never throws; a failed step is logged, reported and marked `retry` so the
 * worker can hand the message back to SQS. A retry is safe: the email carries
 * a per-code Idempotency-Key, and the notice is skipped when one already
 * exists for the code. A missing Resend key or a refusal that would repeat
 * (any 4xx but 408/429) is not retried.
 */
export async function deliverClientInvite(
  trainerId: string,
  profileId: string,
  code: string,
  deps: DeliveryDeps = defaultDeps(),
): Promise<DeliveryOutcome> {
  let loaded: Awaited<ReturnType<typeof loadTarget>>;
  try {
    loaded = await loadTarget(trainerId, profileId, code);
  } catch (err) {
    report("lookup", profileId, err);
    return { status: "no_target", retry: true };
  }
  if (!loaded?.email) return { status: "no_target", retry: false };
  const target: Target = { ...loaded, email: loaded.email };

  let retry = false;
  const email = async () => {
    try {
      await emailInvite(
        target,
        code,
        deps.mailer,
        await inviteLanguage(target.email, trainerId),
      );
    } catch (err) {
      report("email", profileId, err);
      // Only a failure another try could fix goes back to the queue: a
      // malformed address or a reused idempotency key would fail three
      // times, land on the DLQ and page for nothing.
      if (isRetryableEmailError(err)) retry = true;
    }
  };
  const notice = async () => {
    try {
      const athleteId = await existingAccount(target.email, trainerId);
      if (!athleteId) return;
      // Two workers can hold the same invite at once (a replayed request
      // queues a second message; SQS is at-least-once): the check and the
      // insert run under a per-code lock, so only one notice is written.
      // The push goes only after that row commits, so a failed commit can't
      // leave a push behind that the retry would send again, and the lock
      // isn't held across the Expo call.
      const row = await getDb().transaction(async (tx) => {
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext(${`coach_invite_${target.codeId}`}))`,
        );
        if (await alreadyNotified(athleteId, target.codeId, tx)) return null;
        return deps.notices.create(
          athleteId,
          {
            ...inviteNotification(target.coachName, code, inviteLink(code)),
            relatedEntityType: "trainer_invite_code",
            relatedEntityId: target.codeId,
          },
          tx,
        );
      });
      // Never throws: a failed push is logged, and the committed notice
      // stays (a retry would find it and push nothing).
      if (row) await deps.dispatcher.dispatchExisting(athleteId, row);
    } catch (err) {
      report("notification", profileId, err);
      retry = true;
    }
  };
  await Promise.all([email(), notice()]);
  return { status: "delivered", retry };
}

async function loadTarget(trainerId: string, profileId: string, code: string) {
  const db = getDb();
  const [row] = await db
    .select({
      email: coachClientProfiles.contactEmail,
      displayName: coachClientProfiles.displayName,
      codeId: trainerInviteCodes.id,
      expiresAt: trainerInviteCodes.expiresAt,
    })
    .from(coachClientProfiles)
    .innerJoin(
      trainerInviteCodes,
      and(
        eq(trainerInviteCodes.clientProfileId, coachClientProfiles.id),
        eq(trainerInviteCodes.trainerId, trainerId),
        eq(trainerInviteCodes.code, code),
        eq(trainerInviteCodes.status, "active"),
        gt(trainerInviteCodes.expiresAt, new Date()),
      ),
    )
    .where(
      and(
        eq(coachClientProfiles.id, profileId),
        eq(coachClientProfiles.trainerId, trainerId),
        isNull(coachClientProfiles.deletedAt),
      ),
    )
    .limit(1);
  if (!row) return null;
  const [coach] = await db
    .select({ fullName: profiles.fullName })
    .from(profiles)
    .where(eq(profiles.id, trainerId))
    .limit(1);
  const email = row.email?.trim() || null;
  return {
    email,
    clientFirst: row.displayName.trim().split(/\s+/)[0] || "",
    coachName: coach?.fullName?.trim() || null,
    codeId: row.codeId,
    expiresAt: row.expiresAt,
  };
}

/** The live account that uses this address, never the coach's own. */
async function existingAccount(
  email: string,
  trainerId: string,
): Promise<string | null> {
  const [row] = await getDb()
    .select({ id: profiles.id })
    .from(profiles)
    .where(
      and(
        sql`lower(${profiles.email}) = ${email.toLowerCase()}`,
        isNull(profiles.deletedAt),
        ne(profiles.id, trainerId),
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

/**
 * The recipient's language when they have an account, else the coach's: a
 * coach who works in German is most likely inviting someone who reads it.
 */
async function inviteLanguage(
  email: string,
  trainerId: string,
): Promise<Language> {
  if (!languagesOffered()) return "en";
  return recipientLanguage(
    (await existingAccount(email, trainerId)) ?? trainerId,
  );
}

async function alreadyNotified(
  athleteId: string,
  codeId: string,
  tx: DbOrTx,
): Promise<boolean> {
  const [row] = await tx
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, athleteId),
        eq(notifications.type, "coach_invite"),
        eq(notifications.relatedEntityId, codeId),
      ),
    )
    .limit(1);
  return Boolean(row);
}
