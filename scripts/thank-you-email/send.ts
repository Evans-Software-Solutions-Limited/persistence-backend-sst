/**
 * One-off thank-you email from Brad, 31 December 2026. Run only through the
 * "Thank-you email (one-off)" workflow, which holds the production keys.
 *
 * It can't go out twice: every inbox has its own idempotency key, which Resend
 * remembers for 24 hours, and scheduling only works in the 24 hours before the
 * send time. It is refused from five minutes before then onwards, for good.
 *
 * The repo's workflow logs can be public, so this prints counts only: never an
 * address, a key or a response body.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { emailMarketingSubscriptions, profiles } from "@persistence/db";
import { createDb } from "@persistence/db/client";
import {
  isRetryableEmailError,
  ResendSendError,
  sendEmail,
  type SendEmailInput,
} from "../../microservices/core/src/application/leads/resendClient";
import {
  pickRecipients,
  type AuthUser,
  type Profile,
  type Recipient,
  type Subscription,
} from "./recipients";

/** 16:00 in the UK, which is on GMT in December. */
export const SEND_AT = "2026-12-31T16:00:00.000Z";
const OPENS_AT = Date.parse(SEND_AT) - 24 * 3_600_000;
const CLOSES_AT = Date.parse(SEND_AT) - 5 * 60_000;
export const SUBJECT = "Thank you";
export const FROM =
  "Brad at Persistence <brad@noreply.evans-software-solutions.com>";
export const REPLY_TO = "admin@evans-software-solutions.com";
const SITE = "https://persistence.evans-software-solutions.com";
const IMAGES = [
  `${SITE}/email/brad-avatar.jpg`,
  `${SITE}/apple-touch-icon.png`,
];
const read = (name: string) =>
  readFileSync(new URL(name, import.meta.url), "utf8");

export function buildEmail(to: string): SendEmailInput {
  return {
    to,
    subject: SUBJECT,
    from: FROM,
    replyTo: REPLY_TO,
    html: read("./email.html"),
    text: read("./email.txt"),
  };
}

export type Send = (input: SendEmailInput) => Promise<void>;
export type Wait = (ms: number) => Promise<void>;
const wait: Wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function sendWithRetry(input: SendEmailInput, send: Send, pause: Wait) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await send({ ...input, signal: AbortSignal.timeout(10_000) });
    } catch (err) {
      if (attempt === 4 || !isRetryableEmailError(err)) throw err;
      await pause(1_000 * 2 ** attempt);
    }
  }
}

/** Schedules one email per person, about four a second (Resend allows ten). */
export async function scheduleAll(
  recipients: Recipient[],
  options: { expected: number; confirm: string; now: number },
  send: Send = sendEmail,
  pause: Wait = wait,
): Promise<{ scheduled: number; failures: string[] }> {
  if (options.confirm !== "send it") {
    throw new Error('Not sent: confirm must be exactly "send it".');
  }
  if (options.now >= CLOSES_AT) {
    throw new Error("Not sent: the send time has passed. This was a one-off.");
  }
  if (options.now < OPENS_AT) {
    throw new Error("Not sent: only possible in the last 24 hours.");
  }
  if (recipients.length === 0 || recipients.length !== options.expected) {
    throw new Error(
      `Not sent: ${options.expected} approved, but there are now ${recipients.length} recipients.`,
    );
  }
  let scheduled = 0;
  const failures: string[] = [];
  for (const { email, mailbox } of recipients) {
    const key = createHash("sha256").update(mailbox).digest("hex");
    try {
      await sendWithRetry(
        {
          ...buildEmail(email),
          scheduledAt: SEND_AT,
          idempotencyKey: `thank-you-2026/${key}`,
        },
        send,
        pause,
      );
      scheduled++;
    } catch (err) {
      // The status only: a message could hold an address.
      failures.push(
        err instanceof ResendSendError ? `Resend ${err.status}` : "no answer",
      );
    }
    await pause(250);
  }
  return { scheduled, failures };
}

/** The site answers a missing file with its own page, so check the type too. */
export async function checkImages(fetchImpl: typeof fetch = fetch) {
  for (const url of IMAGES) {
    const res = await fetchImpl(url);
    const type = res.headers.get("content-type") ?? "";
    if (res.status !== 200 || !type.startsWith("image/")) {
      throw new Error(`Not an image yet: ${url} (${res.status} ${type})`);
    }
  }
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

type OurRecords = { profiles: Profile[]; subscriptions: Subscription[] };

/** Read from the database itself: Supabase's Data API is off on purpose. */
export async function readOurRecords(
  db = createDb(env("DATABASE_URL")),
): Promise<OurRecords> {
  try {
    const people = await db
      .select({ id: profiles.id, deletedAt: profiles.deletedAt })
      .from(profiles);
    const answers = await db
      .select({
        email: emailMarketingSubscriptions.email,
        user_id: emailMarketingSubscriptions.userId,
        status: emailMarketingSubscriptions.status,
      })
      .from(emailMarketingSubscriptions);
    return {
      profiles: people.map((p) => ({
        id: p.id,
        deleted_at: p.deletedAt?.toISOString() ?? null,
      })),
      subscriptions: answers,
    };
  } catch {
    // The driver's own message can name the host and user.
    throw new Error("Reading the database failed.");
  } finally {
    await db.$client.end({ timeout: 5 });
  }
}

export async function loadRecipients(
  options: { leaveOutApple: boolean },
  fetchImpl: typeof fetch = fetch,
  readRecords: () => Promise<OurRecords> = readOurRecords,
) {
  const base = `https://${env("SUPABASE_PROJECT_REF")}.supabase.co`;
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const get = async <T>(path: string): Promise<T> => {
    const res = await fetchImpl(`${base}${path}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    if (!res.ok) throw new Error(`Reading accounts failed: ${res.status}`);
    return (await res.json()) as T;
  };
  const users: AuthUser[] = [];
  for (let page = 1; ; page++) {
    const body = await get<{ users: AuthUser[] }>(
      `/auth/v1/admin/users?page=${page}&per_page=200`,
    );
    users.push(...body.users);
    if (body.users.length < 200) break;
  }
  const records = await readRecords();
  return pickRecipients(
    users,
    records.profiles,
    records.subscriptions,
    options,
  );
}

interface ListedEmail {
  id: string;
  from: string;
  subject: string;
  created_at: string;
  last_event: string;
}

/**
 * Counts of this email at Resend by its latest event ("delivered", "bounced"),
 * tests included. Newest first, so it stops at the first older email.
 */
export async function readResults(
  fetchImpl: typeof fetch = fetch,
  pause: Wait = wait,
) {
  const counts: Record<string, number> = {};
  let after = "";
  for (let page = 0; page < 20; page++) {
    const res = await fetchImpl(
      `https://api.resend.com/emails?limit=100${after}`,
      { headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}` } },
    );
    if (!res.ok) throw new Error(`Reading results failed: ${res.status}`);
    const body = (await res.json()) as {
      data: ListedEmail[];
      has_more: boolean;
    };
    for (const email of body.data) {
      if (Date.parse(email.created_at) < OPENS_AT) return counts;
      if (email.subject !== SUBJECT) continue;
      if (!email.from.includes("brad@noreply.")) continue;
      counts[email.last_event] = (counts[email.last_event] ?? 0) + 1;
    }
    const last = body.data.at(-1);
    if (!body.has_more || !last) return counts;
    after = `&after=${encodeURIComponent(last.id)}`;
    await pause(250);
  }
  throw new Error("Too many emails at Resend to count.");
}

async function main() {
  // Read from the event file, not the environment, which the log would show.
  const { inputs } = JSON.parse(
    readFileSync(env("GITHUB_EVENT_PATH"), "utf8"),
  ) as { inputs: Record<string, string | undefined> };
  const leaveOutApple = String(inputs.leave_out_apple) === "true";
  switch (inputs.mode) {
    case "dry-run":
      console.log((await loadRecipients({ leaveOutApple })).counts);
      return;
    case "test": {
      const to = (inputs.test_address ?? "").trim();
      if (!/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(to)) {
        throw new Error("One test address is needed.");
      }
      await checkImages();
      await sendEmail({
        ...buildEmail(to),
        idempotencyKey: `thank-you-2026-test/${env("GITHUB_RUN_ID")}`,
      });
      console.log("Test sent to the one address given.");
      return;
    }
    case "send": {
      await checkImages();
      const { recipients, counts } = await loadRecipients({ leaveOutApple });
      console.log(counts);
      const { scheduled, failures } = await scheduleAll(recipients, {
        expected: Number(inputs.expected_count),
        confirm: inputs.confirm ?? "",
        now: Date.now(),
      });
      console.log({ scheduledFor: SEND_AT, scheduled, failed: failures });
      if (failures.length > 0) process.exitCode = 1;
      return;
    }
    case "results":
      console.log(await readResults());
      return;
    default:
      throw new Error("Unknown mode.");
  }
}

if (import.meta.main) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : "Failed.");
    process.exit(1);
  });
}
