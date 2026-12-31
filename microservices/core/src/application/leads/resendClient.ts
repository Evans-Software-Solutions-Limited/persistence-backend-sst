import { getEnv, getEnvOrDefault } from "@persistence/api-utils/env";

/**
 * Resend REST client for marketing lead capture (waitlist + coach enquiry).
 * Server-only — the secret API key never reaches the client. Native `fetch`
 * (Lambda Node runtime), no SDK dependency, matching the codebase's
 * outbound-HTTP convention (see `revenuecat/revenueCatClient.ts`).
 *
 * There is no database for leads — Resend Audiences ARE the store. Contacts
 * are added directly via the REST API; the coach path additionally sends a
 * best-effort internal notification email.
 */

const RESEND_API_BASE = "https://api.resend.com";

export const RESEND_FROM =
  "Persistence <no-reply@evans-software-solutions.com>";
export const RESEND_NOTIFICATION_TO = "admin@evans-software-solutions.com";

export function getResendApiKey(): string {
  return getEnv("RESEND_API_KEY");
}

export function getResendAthletesAudienceId(): string {
  return getEnv("RESEND_ATHLETES_AUDIENCE_ID");
}

export function getResendCoachesAudienceId(): string {
  return getEnv("RESEND_COACHES_AUDIENCE_ID");
}

/** The signing secret of the Resend webhook (`whsec_…`). Empty: not set up. */
export function getResendWebhookSecret(): string {
  return getEnvOrDefault("RESEND_WEBHOOK_SECRET", "");
}

/**
 * Thrown when Resend isn't configured for this stage (empty API key or
 * audience id) — deploys must not fail-fast on missing config (mirrors
 * `ExpoAccessToken` / `SentryDsn`, not the fail-fast secrets). Routes catch
 * this and return 503, rather than 500ing on every lead submission until
 * Brad sets the secrets.
 */
export class ResendNotConfiguredError extends Error {
  constructor(message = "Resend is not configured") {
    super(message);
    this.name = "ResendNotConfiguredError";
  }
}

/**
 * Resend answered `POST /emails` with an error status. The message keeps the
 * "Resend send-email failed: <status> …" shape other callers parse.
 */
export class ResendSendError extends Error {
  readonly status: number;
  constructor(status: number, statusText: string) {
    super(`Resend send-email failed: ${status} ${statusText}`);
    this.status = status;
    this.name = "ResendSendError";
    Object.setPrototypeOf(this, ResendSendError.prototype);
  }
}

/**
 * Whether another try of a failed `sendEmail` could succeed: no answer at all
 * (timeout, network), a timeout or rate limit (408, 429), or a server error.
 * Any other 4xx (a malformed address, a reused idempotency key with a
 * different body, a bad key) fails the same way every time.
 */
export function isRetryableEmailError(err: unknown): boolean {
  if (err instanceof ResendNotConfiguredError) return false;
  if (!(err instanceof ResendSendError)) return true;
  return err.status === 408 || err.status === 429 || err.status >= 500;
}

function requireConfigured(apiKey: string, audienceId: string): void {
  if (apiKey.length === 0 || audienceId.length === 0) {
    throw new ResendNotConfiguredError();
  }
}

export interface AddContactInput {
  email: string;
  firstName?: string;
  lastName?: string;
}

/**
 * Add (or idempotently re-add) a contact to a Resend audience.
 *
 * `POST /audiences/{audienceId}/contacts`. Treats a duplicate-contact
 * response as success — Resend can answer either with HTTP 409, or with a
 * 422 whose body message mentions "already"/"exists" — so a second signup
 * from the same address doesn't surface as an error to the caller.
 *
 * Throws (a plain `Error`, or `ResendNotConfiguredError` if the API key /
 * audience id is empty) on any other non-2xx response, so callers can map
 * failures to a 503 without silently dropping a lead.
 */
export async function addContactToAudience(
  audienceId: string,
  input: AddContactInput,
): Promise<void> {
  const apiKey = getResendApiKey();
  requireConfigured(apiKey, audienceId);

  const res = await fetch(
    `${RESEND_API_BASE}/audiences/${encodeURIComponent(audienceId)}/contacts`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: input.email,
        ...(input.firstName !== undefined
          ? { first_name: input.firstName }
          : {}),
        ...(input.lastName !== undefined ? { last_name: input.lastName } : {}),
        unsubscribed: false,
      }),
    },
  );

  if (res.ok) return;

  if (res.status === 409) return; // duplicate contact — idempotent success

  if (res.status === 422) {
    const bodyText = await res.text().catch(() => "");
    if (/already|exists/i.test(bodyText)) return; // duplicate contact
    // Do NOT include `bodyText` in the thrown message: Resend's 422 body can
    // echo the submitted address, and this message is logged by the route —
    // which would land submitter PII in CloudWatch (UK-GDPR retention).
    throw new Error("Resend add-contact failed: 422 (validation)");
  }

  throw new Error(`Resend add-contact failed: ${res.status} ${res.statusText}`);
}

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  /** Cuts the request off (coach emails: a 10 s limit per send, PER-201). */
  signal?: AbortSignal;
  /**
   * Sent as `Idempotency-Key`: Resend sends one email per key for 24 hours,
   * so a retry after a timeout or a 5xx never sends it twice (PER-201).
   */
  idempotencyKey?: string;
  /** Another sender than `RESEND_FROM` (marketing email, PER-266). */
  from?: string;
  /** Extra headers, such as `List-Unsubscribe`. */
  headers?: Record<string, string>;
  /** ISO time for Resend to hold the email until, at most 30 days ahead. */
  scheduledAt?: string;
}

/**
 * Send a transactional/notification email via `POST /emails`. Used only for
 * app grant confirmations and internal notifications — callers wrap this in their own
 * try/catch (best-effort; a delivery failure must not fail the lead-capture
 * request, since the contact is already in the audience).
 */
export async function sendEmail(input: SendEmailInput): Promise<void> {
  const apiKey = getResendApiKey();
  if (apiKey.length === 0) {
    throw new ResendNotConfiguredError();
  }

  const res = await fetch(`${RESEND_API_BASE}/emails`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(input.idempotencyKey
        ? { "Idempotency-Key": input.idempotencyKey }
        : {}),
    },
    body: JSON.stringify({
      from: input.from ?? RESEND_FROM,
      to: input.to,
      subject: input.subject,
      text: input.text,
      ...(input.html ? { html: input.html } : {}),
      ...(input.replyTo ? { reply_to: input.replyTo } : {}),
      ...(input.headers ? { headers: input.headers } : {}),
      ...(input.scheduledAt ? { scheduled_at: input.scheduledAt } : {}),
    }),
    ...(input.signal ? { signal: input.signal } : {}),
  });

  if (!res.ok) {
    throw new ResendSendError(res.status, res.statusText);
  }
}

/**
 * The one list marketing email is sent to (PER-266): everyone with a current
 * yes or soft opt-in, from every surface. It is the list the website waitlist
 * already filled, so those people stay on it. Resend now calls an audience a
 * segment; the id is the same value.
 */
export function getResendUpdatesSegmentId(): string {
  return getResendAthletesAudienceId();
}

async function contactRequest(
  method: "GET" | "POST" | "PATCH",
  path: string,
  body: Record<string, unknown> | undefined,
  apiKey: string,
  signal: AbortSignal | undefined,
): Promise<Response> {
  return fetch(`${RESEND_API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    ...(signal ? { signal } : {}),
  });
}

/** Resend's answers for "that contact is already there". */
async function alreadyThere(res: Response): Promise<boolean> {
  if (res.status === 409) return true;
  if (res.status !== 422) return false;
  return /already|exists/i.test(await res.text().catch(() => ""));
}

/**
 * Make Resend match our record for one address (PER-266). Our database is the
 * source of truth; this only copies it.
 *
 * `subscribed`: the contact exists, is on the updates list and is not
 * unsubscribed. Otherwise: the contact, if Resend has one, is unsubscribed
 * (Resend's flag is global, so no Broadcast reaches them). No contact is made
 * just to unsubscribe it.
 *
 * Resend's flag is also where the person's own unsubscribe (the link Resend
 * puts in a Broadcast) lives, including for people our record has never
 * heard of. So the contact is looked at before anything is written, and one
 * that is unsubscribed there is only turned back on when `mayClearUnsubscribe`
 * says this yes was given by someone who proved the address is theirs.
 * Otherwise nothing is changed and the answer is `unsubscribed_at_resend`,
 * for the caller to record as a withdrawal.
 *
 * Throws on any failure so the caller keeps the change queued. Messages never
 * carry Resend's response body, which can echo the address.
 */
export type SetContactResult = "done" | "unsubscribed_at_resend";

export async function setMarketingContact(
  email: string,
  subscribed: boolean,
  signal?: AbortSignal,
  options: { mayClearUnsubscribe?: boolean } = {},
): Promise<SetContactResult> {
  const apiKey = getResendApiKey();
  const segmentId = getResendUpdatesSegmentId();
  requireConfigured(apiKey, segmentId);
  const contact = `/contacts/${encodeURIComponent(email)}`;

  if (!subscribed) {
    const res = await contactRequest(
      "PATCH",
      contact,
      { unsubscribed: true },
      apiKey,
      signal,
    );
    if (res.ok || res.status === 404) return "done";
    throw new Error(`Resend unsubscribe-contact failed: ${res.status}`);
  }

  // Look first: creating a contact must never be how an existing one's
  // unsubscribe gets overwritten.
  const held = await getMarketingContact(email, signal);
  if (!held) {
    const created = await contactRequest(
      "POST",
      "/contacts",
      { email, unsubscribed: false, segments: [{ id: segmentId }] },
      apiKey,
      signal,
    );
    if (created.ok) return "done";
    // Made by someone else since we looked: the retry looks again.
    throw new Error(`Resend create-contact failed: ${created.status}`);
  }
  if (held.unsubscribed && !options.mayClearUnsubscribe) {
    return "unsubscribed_at_resend";
  }
  const added = await contactRequest(
    "POST",
    `${contact}/segments/${encodeURIComponent(segmentId)}`,
    undefined,
    apiKey,
    signal,
  );
  if (!added.ok && !(await alreadyThere(added))) {
    throw new Error(`Resend add-to-segment failed: ${added.status}`);
  }
  // Last, so a push that stops half way leaves the flag as it was.
  if (held.unsubscribed) {
    const updated = await contactRequest(
      "PATCH",
      contact,
      { unsubscribed: false },
      apiKey,
      signal,
    );
    if (!updated.ok) {
      throw new Error(`Resend resubscribe-contact failed: ${updated.status}`);
    }
  }
  return "done";
}

/**
 * What Resend holds for one address right now: whether its contact is
 * unsubscribed, or null when it has no contact. Used to check a webhook
 * against the present, since webhooks can arrive late or out of order.
 */
export async function getMarketingContact(
  email: string,
  signal?: AbortSignal,
): Promise<{ unsubscribed: boolean } | null> {
  const apiKey = getResendApiKey();
  requireConfigured(apiKey, getResendUpdatesSegmentId());
  const res = await contactRequest(
    "GET",
    `/contacts/${encodeURIComponent(email)}`,
    undefined,
    apiKey,
    signal,
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Resend get-contact failed: ${res.status}`);
  const body = (await res.json().catch(() => null)) as {
    unsubscribed?: unknown;
  } | null;
  if (typeof body?.unsubscribed !== "boolean") {
    throw new Error("Resend get-contact failed: unreadable answer");
  }
  return { unsubscribed: body.unsubscribed };
}
