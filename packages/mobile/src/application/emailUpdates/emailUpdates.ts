import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  EMAIL_WORDING,
  type AppEmailSurface,
  type EmailAnswerInput,
} from "@/domain/models/emailUpdates";
import type { ApiPort } from "@/domain/ports/api.port";

/**
 * The app's side of "Email updates" (PER-266).
 *
 * An answer given on the sign-up form or in the one-time pop-up is kept on the
 * phone until the server has it: at sign-up there is often no session yet (the
 * address still needs confirming), and a yes needs a confirmed address.
 * `sendPendingAnswer` sends it once the same address is signed in.
 *
 * Nothing here throws: an answer about email must never stop a sign-up or a
 * screen.
 */

const PENDING = "persistence.email-updates.pending.v1:";
const ASKED = "persistence.email-updates.asked.v1:";
const SHOWN = "persistence.email-updates.on.v1:";

/** Accounts made before this joined before the app asked about email. */
export const ASKING_SINCE = "2026-12-29T00:00:00.000Z";

export const answerFor = (
  wants: boolean,
  surface: AppEmailSurface,
): EmailAnswerInput => ({ wants, surface, wording: EMAIL_WORDING[surface] });

/** Which one-time question an account gets (canvas 3a or 3b). */
export function promptSurface(
  accountCreatedAt: string,
): "app_prompt_existing" | "app_prompt_new" {
  // An unreadable date gets 3b, which claims nothing about when they joined.
  return Date.parse(accountCreatedAt) < Date.parse(ASKING_SINCE)
    ? "app_prompt_existing"
    : "app_prompt_new";
}

const pendingKey = (email: string) => PENDING + email.trim().toLowerCase();

const read = (key: string) => AsyncStorage.getItem(key).catch(() => null);

async function write(key: string, value: string | null): Promise<void> {
  try {
    if (value === null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, value);
  } catch {
    // Best effort: the worst case is being asked again.
  }
}

/**
 * Keep an answer for this address until it can be sent. Returns the call that
 * puts back whatever was there before, for a sign-up that didn't happen.
 */
export async function holdEmailAnswer(
  email: string,
  answer: EmailAnswerInput,
): Promise<() => Promise<void>> {
  const key = pendingKey(email);
  const before = await read(key);
  await write(key, JSON.stringify(answer));
  return () => write(key, before);
}

export async function hasPendingAnswer(email: string): Promise<boolean> {
  return Boolean(await read(pendingKey(email)));
}

export async function dropPendingAnswer(email: string): Promise<void> {
  await write(pendingKey(email), null);
}

type EmailApi = Pick<ApiPort, "getEmailUpdates" | "setEmailUpdates">;

function parseAnswer(raw: string): EmailAnswerInput | null {
  try {
    const answer = JSON.parse(raw) as Partial<EmailAnswerInput> | null;
    return answer &&
      typeof answer.wants === "boolean" &&
      typeof answer.surface === "string" &&
      typeof answer.wording === "string"
      ? (answer as EmailAnswerInput)
      : null;
  } catch {
    return null;
  }
}

/**
 * The address signed in right now, as the root keeps it (`useEmailUpdatesSync`).
 * A request goes out with whichever account is signed in when it is sent, so
 * an answer is only ever sent while its own address is that account.
 */
let signedInEmail: string | null = null;

export function setSignedInEmail(email: string | null): void {
  signedInEmail = email ? email.trim().toLowerCase() : null;
}

const stillSignedIn = (email: string) =>
  signedInEmail === email.trim().toLowerCase();

/** An answer given under wording the app no longer shows can't be sent. */
const wordingIsCurrent = (answer: EmailAnswerInput) =>
  EMAIL_WORDING[answer.surface as AppEmailSurface] === answer.wording;

async function send(api: EmailApi, email: string): Promise<void> {
  // Someone else may have signed in while this waited its turn. Their token
  // would carry this answer, so it stays on the phone for its own account.
  if (!stillSignedIn(email)) return;
  const key = pendingKey(email);
  const raw = await read(key);
  if (!raw) return;
  const answer = parseAnswer(raw);
  if (answer && !wordingIsCurrent(answer)) {
    // The server refuses it for good. Dropped, so they are asked again in
    // today's words instead of never.
    if ((await read(key)) === raw) await write(key, null);
    return;
  }
  if (answer) {
    if (!answer.wants) {
      // A no must never undo a yes given somewhere else (an unticked box is
      // not an unsubscribe), so it is only sent when there is no answer yet.
      const current = await api.getEmailUpdates();
      if (!current.ok || !stillSignedIn(email)) return;
      if (current.value.status !== "not_asked") {
        await write(key, null);
        return;
      }
    }
    if (!stillSignedIn(email)) return;
    const saved = await api.setEmailUpdates(answer);
    // Sent or not, the answer is only cleared for the account it belongs to.
    if (!saved.ok || !stillSignedIn(email)) return;
  }
  // Unless a newer answer was given while this one was on its way.
  if ((await read(key)) === raw) await write(key, null);
}

let sending: Promise<void> = Promise.resolve();

/** Send the answer waiting for this signed-in address, if there is one. */
export function sendPendingAnswer(api: EmailApi, email: string): Promise<void> {
  // One at a time, so two callers can't send the same answer twice.
  sending = sending.then(() => send(api, email)).catch(() => undefined);
  return sending;
}

/** Whether this account has had the one-time question on this phone. */
export async function wasAsked(userId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(ASKED + userId)) !== null;
  } catch {
    // Unknown: don't risk asking twice.
    return true;
  }
}

export const markAsked = (userId: string): Promise<void> =>
  write(ASKED + userId, "1");

/** The switch's last known position, for the moment before the server answers. */
export async function lastKnownEmailOn(
  userId: string,
): Promise<boolean | null> {
  const value = await read(SHOWN + userId);
  return value === "1" ? true : value === "0" ? false : null;
}

export const rememberEmailOn = (userId: string, on: boolean): Promise<void> =>
  write(SHOWN + userId, on ? "1" : "0");
