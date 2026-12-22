import type { OnePhoneApi, OnePhoneError } from "@/domain/ports/onePhone.port";
import type { OnePhoneSentPartner } from "@/domain/services/onePhoneSession";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";

/**
 * The server's answer is final, so this half wasn't saved: they're no longer
 * partners, there is nothing in it, or its key was used for something else.
 */
const NEVER = ["NOT_PARTNER", "EMPTY_WORKOUT", "IDEMPOTENCY_MISMATCH"];

const MINUTE = 60_000;
/** Clears when someone acts: the athlete subscribes, or the partner reviews. */
const CLEARS_SOONER = ["PAID_REQUIRED", "WAITING_LIMIT"];
const SOONER_MS = 15 * MINUTE;
/**
 * Any other refusal, known or not. INVALID_SCHEMA also means a phone clock
 * running ahead, NOT_FOUND that Train together is switched off on the server,
 * and EXERCISE_UNAVAILABLE an exercise that may be shared again, so none of
 * them is a reason to drop a logged workout.
 */
const LATER_MS = 60 * MINUTE;

/** What one refused send leaves behind; null for a fault worth another try. */
export function refusedSend(
  error: OnePhoneError,
  now: number,
): Partial<OnePhoneSentPartner> | null {
  const code = error.togetherCode;
  const status = error.status ?? 0;
  if (!code || status >= 500 || status === 401 || status === 429) return null;
  if (NEVER.includes(code))
    return { status: "not_saved", body: null, held: false };
  // It waits on this phone, and asks again much less often than a lost send.
  const wait = CLEARS_SOONER.includes(code) ? SOONER_MS : LATER_MS;
  return { held: true, retryAt: now + wait };
}

/** Not yet time to ask again. A wait longer than any we set is a changed clock. */
const resting = ({ retryAt }: OnePhoneSentPartner, now: number) =>
  retryAt !== undefined && retryAt > now && retryAt <= now + LATER_MS;

/** One run per account at a time. */
const runs = new Map<string, { again: boolean; done: Promise<void> }>();

/**
 * Sends every partner's half still in this account's outbox, one at a time.
 * The workout and the partner identify a send, so a repeat after a lost answer
 * or a restart reads the first one back instead of sending twice.
 */
export function sendOnePhoneWorkouts(p: {
  userId: string;
  api: OnePhoneApi;
  /** Still signed in as this account, asked right before each send. */
  isCurrent(): Promise<boolean>;
}): Promise<void> {
  const running = runs.get(p.userId);
  if (running) {
    running.again = true;
    return running.done;
  }
  const run = { again: false, done: Promise.resolve() };
  runs.set(p.userId, run);
  run.done = (async () => {
    do {
      run.again = false;
      await drain(p);
    } while (run.again);
  })().finally(() => runs.delete(p.userId));
  return run.done;
}

async function drain({
  userId,
  api,
  isCurrent,
}: Parameters<typeof sendOnePhoneWorkouts>[0]) {
  const store = useOnePhoneSessionStore;
  if (store.getState().userId !== userId) return;
  const now = Date.now();
  // Oldest first: the order the workouts happened in.
  const waiting = [...store.getState().sent]
    .reverse()
    .flatMap((w) =>
      w.partners
        .filter(
          (partner) =>
            partner.status === "unsent" &&
            partner.body &&
            !resting(partner, now),
        )
        .map((partner) => ({ id: w.clientWorkoutId, partner })),
    );
  for (const { id, partner } of waiting) {
    if (!(await isCurrent()) || store.getState().userId !== userId) return;
    const result = await api.send(partner.key, partner.body!).catch(() => null);
    if (result?.ok) {
      const { id: serverId, ...status } = result.value;
      await store.getState().settle(userId, id, partner.userId, {
        ...status,
        serverId,
        body: null,
        held: false,
      });
      continue;
    }
    const refused = result && refusedSend(result.error, Date.now());
    // No answer from the server: the rest would fare no better now.
    if (!refused) {
      if (partner.held)
        await store
          .getState()
          .settle(userId, id, partner.userId, { held: false });
      return;
    }
    await store.getState().settle(userId, id, partner.userId, refused);
  }
}
