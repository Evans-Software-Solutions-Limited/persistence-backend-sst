import { and, eq, isNull, ne, sql } from "drizzle-orm";
import {
  coachClientProfiles,
  notifications,
  profiles,
  trainerInviteCodes,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import {
  EMAIL_ORIGIN,
  emailButton,
  emailFooterText,
  emailParagraph,
  emailSummary,
  escapeHtml,
  renderEmailShell,
} from "../email/emailShell";
import { sendEmail } from "../leads/resendClient";
import { NotificationDispatcher } from "../notifications/push/notificationDispatcher";
import { captureServerError } from "../../shared/sentry";

/**
 * Delivering a client profile's invite (POST …/client-profiles/:id/invite):
 *
 *  - an email to the profile's contact address with the coach's name, the
 *    code and the accept link;
 *  - when that address is an existing account's, an in-app notification and
 *    push (`coach_invite`) that opens accept-invite with the code filled in.
 *
 * Both are best-effort, after the code is committed: a failure is logged and
 * reported, never thrown, so the invite itself always succeeds. Nothing here
 * changes the coach's response, so the coach can't tell whether the address
 * has an account. A replayed request (same code) sends neither again: the
 * email carries a per-code Idempotency-Key and the notification is skipped
 * when one already exists for the code.
 */

/** Resend's per-send limit (as coach event emails, PER-201). */
const SEND_TIMEOUT_MS = 10_000;

/** Where "Get the app" goes: the site, which links both stores. */
export const INVITE_APP_URL = EMAIL_ORIGIN;

export interface InviteToDeliver {
  code: string;
  link: string;
  expiresAt: string;
}

export interface InviteEmailInput {
  coachName: string;
  clientFirst: string;
  code: string;
  link: string;
  expiresAt: Date;
}

function formatDate(d: Date): string {
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/London",
  });
}

/** The invite email: who it's from, the code, the link, how to join. */
export function buildClientInviteEmail(input: InviteEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = `Your coaching invite from ${input.coachName}`;
  const title = `${input.coachName} invited you to Persistence`;
  const intro = `Hi ${input.clientFirst}, ${input.coachName} has set up your coaching on Persistence.`;
  const steps = [
    "Get the Persistence app and sign in, or create your account.",
    "Go to You, then Have a coach's code?, and enter the code above. If you already have the app, you can open the invite link on your phone instead.",
    "Check what your coach has set up and choose what they can see before anything is shared.",
  ];
  const expires = formatDate(input.expiresAt);
  const text = [
    title,
    intro,
    `Your code: ${input.code}`,
    `Expires: ${expires}`,
    `Open the invite on your phone: ${input.link}`,
    `Get the app: ${INVITE_APP_URL}`,
    `How to join\n${steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
    "Didn't expect this? You can ignore this email; nothing happens unless you enter the code.",
    emailFooterText(),
  ].join("\n\n");
  // The accept link is the app's own scheme, which `emailUrl` (http/https
  // only) refuses; it is built from a code of A-Z and 2-9, and escaped.
  const appLink = `<a href="${escapeHtml(input.link)}" style="color:#002c62;">Open the invite in the app</a>`;
  const html = renderEmailShell({
    title: subject,
    bodyHtml: [
      `<h1 style="margin:0 0 20px;font-size:24px;line-height:32px;">${escapeHtml(title)}</h1>`,
      emailParagraph(intro),
      emailSummary([
        ["Your code", input.code],
        ["Expires", expires],
      ]),
      `<p style="margin:0 0 20px;font-size:16px;line-height:26px;">${appLink}</p>`,
      emailButton("Get the app", INVITE_APP_URL),
      `<h2 style="font-size:21px;line-height:28px;margin:8px 0 16px;">How to join</h2>`,
      steps.map((s, i) => emailParagraph(`${i + 1}. ${s}`)).join(""),
      emailParagraph(
        "Didn't expect this? You can ignore this email; nothing happens unless you enter the code.",
      ),
    ].join(""),
  });
  return { subject, text, html };
}

/** The athlete's in-app/push notice for an account that already exists. */
export function inviteNotification(
  coachName: string,
  code: string,
  link: string,
) {
  return {
    type: "coach_invite" as const,
    title: `${coachName} invited you to train with them`,
    message: `Open the invite to see what's ready. Your code is ${code}.`,
    data: { code, deepLink: link },
  };
}

export interface DeliveryDeps {
  mailer: typeof sendEmail;
  dispatcher: Pick<NotificationDispatcher, "createAndDispatch">;
}

const defaultDeps = (): DeliveryDeps => ({
  mailer: sendEmail,
  dispatcher: new NotificationDispatcher(),
});

function report(step: string, profileId: string, err: unknown): void {
  // No address or name in the log: only ids.
  console.warn(
    `[client-invite] ${step} failed for profile ${profileId}:`,
    err instanceof Error ? err.message : err,
  );
  captureServerError(err, { scope: "client-invite", step, profileId });
}

/**
 * Email the invite and, for an existing account, notify it. Scoped to the
 * coach: the profile and the code are read by `trainerId`. Never throws.
 */
export async function deliverClientInvite(
  trainerId: string,
  profileId: string,
  invite: InviteToDeliver,
  deps: DeliveryDeps = defaultDeps(),
): Promise<void> {
  let target: {
    email: string | null;
    clientFirst: string;
    coachName: string;
    codeId: string;
  } | null = null;
  try {
    target = await loadTarget(trainerId, profileId, invite.code);
  } catch (err) {
    report("lookup", profileId, err);
    return;
  }
  if (!target?.email) return;
  const { email, clientFirst, coachName, codeId } = target;

  // The email and the account notice run side by side, so the response
  // waits for the slower of the two, not both in turn: the account path is
  // extra work only for a registered address, and its time would otherwise
  // add on top of the email's and show the coach that the address has an
  // account.
  const sendEmail_ = async () => {
    try {
      await deps.mailer({
        to: email,
        ...buildClientInviteEmail({
          coachName,
          clientFirst,
          code: invite.code,
          link: invite.link,
          expiresAt: new Date(invite.expiresAt),
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        idempotencyKey: `client-invite/${codeId}`,
      });
    } catch (err) {
      report("email", profileId, err);
    }
  };
  const notice = async () => {
    try {
      const athleteId = await existingAccount(email, trainerId);
      if (!athleteId) return;
      if (await alreadyNotified(athleteId, codeId)) return;
      await deps.dispatcher.createAndDispatch(athleteId, {
        ...inviteNotification(coachName, invite.code, invite.link),
        relatedEntityType: "trainer_invite_code",
        relatedEntityId: codeId,
      });
    } catch (err) {
      report("notification", profileId, err);
    }
  };
  await Promise.all([sendEmail_(), notice()]);
}

async function loadTarget(trainerId: string, profileId: string, code: string) {
  const db = getDb();
  const [row] = await db
    .select({
      email: coachClientProfiles.contactEmail,
      displayName: coachClientProfiles.displayName,
      codeId: trainerInviteCodes.id,
    })
    .from(coachClientProfiles)
    .innerJoin(
      trainerInviteCodes,
      and(
        eq(trainerInviteCodes.clientProfileId, coachClientProfiles.id),
        eq(trainerInviteCodes.trainerId, trainerId),
        eq(trainerInviteCodes.code, code),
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
    clientFirst: row.displayName.trim().split(/\s+/)[0] || "there",
    coachName: coach?.fullName?.trim() || "Your coach",
    codeId: row.codeId,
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

async function alreadyNotified(
  athleteId: string,
  codeId: string,
): Promise<boolean> {
  const [row] = await getDb()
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
