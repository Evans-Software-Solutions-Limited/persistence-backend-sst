import type { OnePhoneApi, OnePhoneError } from "@/domain/ports/onePhone.port";
import type { OnePhoneSentPartner } from "@/domain/services/onePhoneSession";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";

/** The server's answer is final: this half can never be sent, so it wasn't saved. */
const NEVER = [
  "NOT_PARTNER",
  "NOT_FOUND",
  "EMPTY_WORKOUT",
  "TOO_MANY_PARTNERS",
];

/** What one refused send leaves behind; null for a fault worth another try. */
export function refusedSend(
  error: OnePhoneError,
): Partial<OnePhoneSentPartner> | null {
  const code = error.togetherCode;
  const status = error.status ?? 0;
  if (!code || status >= 500 || status === 401 || status === 429) return null;
  // Access ended, too many waiting, or anything else: it waits on this phone.
  return NEVER.includes(code)
    ? { status: "not_saved", body: null, held: false }
    : { held: true };
}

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
  // Oldest first: the order the workouts happened in.
  const waiting = [...store.getState().sent]
    .reverse()
    .flatMap((w) =>
      w.partners
        .filter((partner) => partner.status === "unsent" && partner.body)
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
    const refused = result && refusedSend(result.error);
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
