import { eq } from "drizzle-orm";
import { getEnvOrDefault } from "@persistence/api-utils/env";
import type { Db } from "@persistence/db/client";
import { getDb } from "@persistence/db/client";
import { emailMarketingSubscriptions } from "@persistence/db";
import { clientIp, rateLimitExceeded } from "../leads/rateLimit";
import { publicCorsHeaders } from "../../shared/publicCors";
import {
  deletedAccountBehind,
  recordEmailAnswer,
  withoutAddressInErrors,
} from "./emailConsent";
import { pushToResend } from "./emailListSync";

/**
 * The unsubscribe link in a marketing email, with no sign-in (PER-266, frames
 * 6a–6c).
 *
 * A link carries one thing: the address's own random token
 * (`email_marketing_subscriptions.unsubscribe_token`). It is not derived from
 * the address, so a link says nothing about who it belongs to and can't be
 * made up for someone else. Tokens don't expire: an old email's link must
 * still stop the emails.
 *
 * `POST /email-updates/unsubscribe` takes the token in a JSON body (the
 * website's page) or in the query string (a mail app's one-click
 * unsubscribe, RFC 8058, which posts `List-Unsubscribe=One-Click`).
 * `POST /email-updates/resubscribe` is the "Resubscribe" link on that page.
 * Both are mounted on the Hono parent in `api.ts`.
 */

const TOKEN_RE = /^[0-9a-f]{64}$/;
const subs = emailMarketingSubscriptions;

/** Where a person's two unsubscribe links point, or null if we can't build them. */
export function unsubscribeLinks(
  token: string,
): { page: string; oneClick: string } | null {
  const web = getEnvOrDefault("WEB_ORIGIN", "");
  const api = getEnvOrDefault("CORE_API_ORIGIN", "");
  if (
    !TOKEN_RE.test(token) ||
    !/^https:\/\//.test(web) ||
    !/^https:\/\//.test(api)
  )
    return null;
  return {
    page: `${new URL(web).origin}/unsubscribe?token=${token}`,
    oneClick: `${new URL(api).origin}/email-updates/unsubscribe?token=${token}`,
  };
}

/** The token for an address that may be emailed, for building its links. */
export async function unsubscribeTokenOf(
  db: Db,
  email: string,
): Promise<string | null> {
  const [row] = await db
    .select({ token: subs.unsubscribeToken })
    .from(subs)
    .where(eq(subs.email, email));
  return row?.token ?? null;
}

export type LinkOutcome = "off" | "on" | "invalid_link";

/**
 * Turn updates off, or back on, for whoever holds this token. A yes is
 * refused for a deleted account's address: deleting the account withdrew it.
 */
export async function answerByToken(
  db: Db,
  token: string,
  wants: boolean,
): Promise<LinkOutcome> {
  if (!TOKEN_RE.test(token)) return "invalid_link";
  const email = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ email: subs.email, userId: subs.userId })
      .from(subs)
      .where(eq(subs.unsubscribeToken, token))
      .for("update");
    if (!row) return null;
    if (wants && (await deletedAccountBehind(tx, row.email, row.userId)))
      return null;
    await recordEmailAnswer(tx, {
      email: row.email,
      userId: row.userId,
      wants,
      surface: wants ? "resubscribe_link" : "unsubscribe_link",
    });
    return row.email;
  });
  if (!email) return "invalid_link";
  // Never throws; the scheduler retries whatever doesn't reach Resend now.
  await pushToResend(db, email);
  return wants ? "on" : "off";
}

const CORS = publicCorsHeaders("POST, OPTIONS");
const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...CORS },
  });

const RATE_WINDOW_MS = 60_000;
const LINK_RATE_LIMIT = 20;
/**
 * A mail provider's one-click unsubscribe comes from the provider's servers,
 * so thousands of readers share a few addresses. A low limit would lose their
 * unsubscribes. The token can't be guessed (244 random bits), so this only
 * bounds the work one address can ask for.
 */
const UNSUBSCRIBE_RATE_LIMIT = 600;

async function tokenFrom(request: Request): Promise<string> {
  const inAddress = new URL(request.url).searchParams.get("token");
  if (inAddress) return inAddress;
  if (!request.headers.get("content-type")?.includes("application/json"))
    return "";
  const raw = await request.text().catch(() => "");
  if (raw.length > 1024) return "";
  try {
    const body = JSON.parse(raw) as { token?: unknown } | null;
    return typeof body?.token === "string" ? body.token : "";
  } catch {
    return "";
  }
}

async function handle(request: Request, wants: boolean): Promise<Response> {
  const ip = clientIp(request.headers.get("x-forwarded-for") ?? undefined);
  const tooMany = wants
    ? rateLimitExceeded(`email-link-on:${ip}`, LINK_RATE_LIMIT, RATE_WINDOW_MS)
    : rateLimitExceeded(
        `email-link-off:${ip}`,
        UNSUBSCRIBE_RATE_LIMIT,
        RATE_WINDOW_MS,
      );
  if (tooMany) {
    return json(429, { ok: false, error: "rate_limited" });
  }
  const token = await tokenFrom(request);
  try {
    const outcome = await withoutAddressInErrors(() =>
      answerByToken(getDb(), token, wants),
    );
    return outcome === "invalid_link"
      ? json(404, { ok: false, error: "invalid_link" })
      : json(200, { ok: true, status: outcome });
  } catch (err) {
    console.error("[email-updates] link not handled", {
      error: err instanceof Error ? err.message : "unknown error",
    });
    return json(503, { ok: false, error: "unavailable" });
  }
}

export const handleUnsubscribeLink = (request: Request): Promise<Response> =>
  handle(request, false);
export const handleResubscribeLink = (request: Request): Promise<Response> =>
  handle(request, true);
export const emailLinkPreflight = (): Response =>
  new Response(null, { status: 204, headers: CORS });
