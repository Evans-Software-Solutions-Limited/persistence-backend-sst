import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "@persistence/db/client";
import { getDb } from "@persistence/db/client";
import { emailMarketingSubscriptions } from "@persistence/db";
import {
  getMarketingContact,
  getResendWebhookSecret,
} from "../leads/resendClient";
import {
  cleanEmail,
  recordEmailAnswer,
  withoutAddressInErrors,
} from "./emailConsent";
import { pushToResend, PUSH_LEASE_MS, PUSH_TIMEOUT_MS } from "./emailListSync";

/**
 * `POST /resend/webhook` (PER-266). Resend tells us when someone unsubscribes
 * from one of its Broadcasts or marks an email as spam, and we record it, so
 * the app's switch and every later send agree. Mounted on the Hono parent in
 * `api.ts`, because the signature covers the exact request bytes.
 *
 * Resend signs with Svix: `svix-id`, `svix-timestamp` and `svix-signature`
 * headers, HMAC-SHA256 over `<id>.<timestamp>.<body>` with the endpoint's
 * `whsec_…` secret. Unsigned, wrongly signed or older than five minutes: 401,
 * before the body is parsed.
 *
 * Our database is the source of truth, and this only ever turns email OFF:
 *
 * - `email.complained`: every recipient is withdrawn, unless they have
 *   answered again since the event.
 * - `contact.updated` saying unsubscribed: our own pushes cause the same
 *   event, and webhooks can arrive late, so the event itself is never
 *   believed. With nothing of ours waiting to be pushed, we ask Resend what
 *   it holds now and withdraw only if that still says unsubscribed.
 *
 * Recording the same thing twice changes nothing, so Resend's retries are
 * safe. Any other event is acknowledged and ignored.
 */

const TOLERANCE_MS = 5 * 60_000;
const subs = emailMarketingSubscriptions;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** Constant-time check of a Svix signature. `secret` is `whsec_<base64>`. */
export function isValidResendSignature(
  rawBody: string,
  headers: {
    id: string | null;
    timestamp: string | null;
    signature: string | null;
  },
  secret: string,
  now: number = Date.now(),
): boolean {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature || !/^\d{1,12}$/.test(timestamp))
    return false;
  if (Math.abs(now - Number(timestamp) * 1000) > TOLERANCE_MS) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  if (key.length === 0) return false;
  const expected = createHmac("sha256", key)
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest();
  // The header lists one or more "v1,<base64>" signatures (key rotation).
  return signature.split(" ").some((part) => {
    const [version, value] = part.split(",");
    if (version !== "v1" || !value) return false;
    const given = Buffer.from(value, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

interface ResendEvent {
  type?: unknown;
  created_at?: unknown;
  data?: { email?: unknown; unsubscribed?: unknown; to?: unknown };
}

type Outcome = "withdrawn" | "left";

/** Withdraw a subscribed address, if it hasn't answered since `since`. */
async function withdraw(
  db: Db,
  email: string,
  since: Date | null,
): Promise<Outcome> {
  const changed = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ status: subs.status, userId: subs.userId, at: subs.answeredAt })
      .from(subs)
      .where(eq(subs.email, email))
      .for("update");
    if (row?.status !== "subscribed") return false;
    if (since && row.at.getTime() > since.getTime()) return false;
    await recordEmailAnswer(tx, {
      email,
      userId: row.userId,
      wants: false,
      surface: "resend_webhook",
    });
    return true;
  });
  if (!changed) return "left";
  // Resend already has it for an unsubscribe; a complaint needs the push.
  await pushToResend(db, email);
  return "withdrawn";
}

/** How far Resend's clock and ours may disagree about an event's time. */
const ECHO_SKEW_MS = 5_000;

/** A push of ours is at Resend right now: this event has to come again. */
class PushInFlightError extends Error {
  override name = "PushInFlightError";
}

const eventTime = (event: ResendEvent): Date | null => {
  const at =
    typeof event.created_at === "string" ? new Date(event.created_at) : null;
  return at && !Number.isNaN(at.getTime()) ? at : null;
};

/** A Broadcast's own unsubscribe link, checked against Resend as it is now. */
async function contactUnsubscribed(
  db: Db,
  email: string,
  readContact: typeof getMarketingContact,
  now: Date,
  eventAt: Date | null,
): Promise<Outcome> {
  const [row] = await db
    .select({
      status: subs.status,
      needed: subs.syncNeededAt,
      lease: subs.syncLeaseUntil,
      at: subs.answeredAt,
      offSentAt: subs.resendOffSentAt,
    })
    .from(subs)
    .where(eq(subs.email, email));
  // An address we don't hold a yes for: Resend keeps its own flag, and the
  // sync never clears a flag it didn't set (see `emailListSync`).
  if (row?.status !== "subscribed") return "left";
  // Resend's answer could be from either side of a push that is in flight.
  // Refuse, so Resend sends the event again once it has landed.
  if (row.lease && row.lease.getTime() >= now.getTime())
    throw new PushInFlightError();
  // A change of ours is still waiting to reach Resend, so this may be the
  // echo of an older push. Only an event made after their answer counts.
  const waiting = row.needed !== null;
  if (waiting && !(eventAt && eventAt.getTime() > row.at.getTime()))
    return "left";
  // Off, then on again before the "off" reached Resend: this is the echo of
  // our own push, made around when we sent it. The waiting yes follows it.
  if (waiting && eventAt && row.offSentAt) {
    const after = eventAt.getTime() - row.offSentAt.getTime();
    if (after >= -ECHO_SKEW_MS && after <= PUSH_LEASE_MS) return "left";
  }
  const contact = await readContact(
    email,
    AbortSignal.timeout(PUSH_TIMEOUT_MS),
  );
  if (!contact?.unsubscribed) return "left";
  return withdraw(db, email, waiting ? eventAt : null);
}

export async function handleResendWebhook(
  request: Request,
  readContact: typeof getMarketingContact = getMarketingContact,
  clock: () => number = Date.now,
): Promise<Response> {
  const secret = getResendWebhookSecret();
  if (secret.length === 0) {
    return json(503, { code: "not_configured", message: "Not configured" });
  }
  const raw = await request.text();
  const signed = isValidResendSignature(
    raw,
    {
      id: request.headers.get("svix-id"),
      timestamp: request.headers.get("svix-timestamp"),
      signature: request.headers.get("svix-signature"),
    },
    secret,
    clock(),
  );
  if (!signed) {
    return json(401, { code: "invalid_signature", message: "Unauthorized" });
  }
  let event: ResendEvent;
  try {
    event = JSON.parse(raw) as ResendEvent;
  } catch {
    return json(400, { code: "invalid_body", message: "Invalid JSON" });
  }

  const db = getDb();
  try {
    if (event.type === "email.complained") {
      const since = eventTime(event);
      const to = Array.isArray(event.data?.to)
        ? event.data.to.slice(0, 50)
        : [];
      for (const address of to) {
        const email = typeof address === "string" ? cleanEmail(address) : null;
        if (email)
          await withoutAddressInErrors(() => withdraw(db, email, since));
      }
    } else if (
      event.type === "contact.updated" &&
      event.data?.unsubscribed === true &&
      typeof event.data.email === "string"
    ) {
      const email = cleanEmail(event.data.email);
      if (email)
        await withoutAddressInErrors(() =>
          contactUnsubscribed(
            db,
            email,
            readContact,
            new Date(clock()),
            eventTime(event),
          ),
        );
    }
  } catch (err) {
    // 5xx: Resend sends the event again later.
    console.error("[email-updates] Resend webhook not handled", {
      error: err instanceof Error ? err.name : "unknown error",
    });
    return json(503, { code: "unavailable", message: "Try again" });
  }
  return json(200, { ok: true });
}
