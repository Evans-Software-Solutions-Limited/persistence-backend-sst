import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import type { SenderStatus } from "@/domain/ports/onePhone.port";
import type {
  OnePhoneContact,
  OnePhoneLive,
  OnePhoneSentPartner,
  OnePhoneSentWorkout,
} from "@/domain/services/onePhoneSession";

/**
 * One-phone partner logging on this phone (PER-254): the workout being logged,
 * the outbox of partners' halves with how each one stands, and the partners
 * last seen, for the offline list. One record per account, so nothing carries
 * over on a shared phone, and it survives the app being killed.
 */
interface Stored {
  live: OnePhoneLive | null;
  sent: OnePhoneSentWorkout[];
  contacts: OnePhoneContact[];
}
export interface OnePhoneSessionState extends Stored {
  userId: string | null;
  /** This account's record has been read. */
  ready: boolean;
  load: (userId: string) => Promise<void>;
  /** Each resolves once the change is on disk. A stale account changes nothing. */
  begin: (userId: string, live: OnePhoneLive) => Promise<void>;
  update: (
    userId: string,
    localSessionId: string,
    change: (live: OnePhoneLive) => OnePhoneLive,
  ) => Promise<void>;
  drop: (userId: string, localSessionId: string) => Promise<void>;
  /** The live session becomes outbox entries, in one write. */
  finish: (
    userId: string,
    localSessionId: string,
    sent: OnePhoneSentWorkout | null,
  ) => Promise<void>;
  settle: (
    userId: string,
    clientWorkoutId: string,
    partnerId: string,
    change: Partial<OnePhoneSentPartner>,
  ) => Promise<void>;
  /** The server's statuses for one workout. */
  receive: (
    userId: string,
    clientWorkoutId: string,
    rows: readonly SenderStatus[],
  ) => Promise<void>;
  saveContacts: (userId: string, contacts: OnePhoneContact[]) => Promise<void>;
  reset: () => void;
}

export const onePhoneSessionKey = (userId: string) =>
  `together.one-phone.v1:${userId}`;
/** Sent workouts whose statuses this phone keeps. Unsent ones are always kept. */
const KEEP = 100;
const EMPTY: Stored = { live: null, sent: [], contacts: [] };

const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
function parse(raw: string | null): Stored {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<Stored> | null;
    if (!v || typeof v !== "object") return EMPTY;
    const live = v.live;
    return {
      live:
        live && Array.isArray(live.partners) && Array.isArray(live.exercises)
          ? live
          : null,
      sent: list<OnePhoneSentWorkout>(v.sent).filter((w) =>
        Array.isArray(w?.partners),
      ),
      contacts: list(v.contacts),
    };
  } catch {
    return EMPTY;
  }
}
const isUnsent = (w: OnePhoneSentWorkout) =>
  w.partners.some((p) => p.status === "unsent");
function trim(sent: OnePhoneSentWorkout[]) {
  const settled = sent.filter((w) => !isUnsent(w)).slice(0, KEEP);
  return sent.filter((w) => isUnsent(w) || settled.includes(w));
}

/** Writes go one at a time, newest value last; a burst of typing writes once. */
let tail: Promise<void> = Promise.resolve();
const queued = new Map<string, string>();
function save(userId: string, value: Stored): Promise<void> {
  const key = onePhoneSessionKey(userId);
  const first = !queued.has(key);
  queued.set(key, JSON.stringify(value));
  if (first)
    tail = tail.then(async () => {
      const text = queued.get(key)!;
      queued.delete(key);
      // A failed write leaves the value in memory; the next change retries it.
      await AsyncStorage.setItem(key, text).catch(() => undefined);
    });
  return tail;
}
let loading: { userId: string; done: Promise<void> } | null = null;
let runs = 0;

export const useOnePhoneSessionStore = create<OnePhoneSessionState>(
  (set, get) => {
    const change = async (
      userId: string,
      next: (state: Stored) => Partial<Stored> | null,
    ) => {
      // Only the signed-in account's record is ever open; a late answer for
      // someone who has left must not open theirs again.
      const owner = get().userId;
      if (owner !== null && owner !== userId) return;
      await get().load(userId);
      const state = get();
      if (state.userId !== userId || !state.ready) return;
      const patch = next(state);
      if (!patch) return;
      set(patch);
      const { live, sent, contacts } = get();
      await save(userId, { live, sent, contacts });
    };
    const changeSent = (
      userId: string,
      clientWorkoutId: string,
      next: (partner: OnePhoneSentPartner) => OnePhoneSentPartner,
    ) =>
      change(userId, ({ sent }) => ({
        sent: sent.map((w) =>
          w.clientWorkoutId === clientWorkoutId
            ? { ...w, partners: w.partners.map(next) }
            : w,
        ),
      }));
    return {
      ...EMPTY,
      userId: null,
      ready: false,
      load: (userId) => {
        if (get().userId === userId && get().ready) return Promise.resolve();
        if (loading?.userId === userId && get().userId === userId)
          return loading.done;
        set({ ...EMPTY, userId, ready: false });
        const run = ++runs;
        const done = (async () => {
          // A write still queued for this account lands before it is read back.
          await tail;
          try {
            const raw = await AsyncStorage.getItem(onePhoneSessionKey(userId));
            if (get().userId === userId && runs === run)
              set({ ...parse(raw), ready: true });
          } catch {
            // Unread is not empty: stay closed, so nothing is written over it.
            if (runs === run) loading = null;
          }
        })();
        loading = { userId, done };
        return done;
      },
      begin: (userId, live) => change(userId, () => ({ live })),
      update: (userId, localSessionId, next) =>
        change(userId, ({ live }) => {
          if (live?.localSessionId !== localSessionId) return null;
          const value = next(live);
          return value === live ? null : { live: value };
        }),
      drop: (userId, localSessionId) =>
        change(userId, ({ live }) =>
          live?.localSessionId === localSessionId ? { live: null } : null,
        ),
      finish: (userId, localSessionId, workout) =>
        change(userId, ({ live, sent }) =>
          live?.localSessionId === localSessionId
            ? { live: null, sent: workout ? trim([workout, ...sent]) : sent }
            : null,
        ),
      settle: (userId, clientWorkoutId, partnerId, patch) =>
        changeSent(userId, clientWorkoutId, (p) =>
          p.userId === partnerId ? { ...p, ...patch } : p,
        ),
      receive: (userId, clientWorkoutId, rows) =>
        changeSent(userId, clientWorkoutId, (p) => {
          const row = rows.find((r) => r.id === p.serverId);
          return row
            ? {
                ...p,
                status: row.status,
                declined:
                  p.declined ||
                  (p.status === "waiting" && row.status === "not_saved"),
                expiresAt: row.expiresAt,
                resolvedAt: row.resolvedAt,
              }
            : p;
        }),
      saveContacts: (userId, contacts) => change(userId, () => ({ contacts })),
      reset: () => {
        loading = null;
        runs++;
        set({ ...EMPTY, userId: null, ready: false });
      },
    };
  },
);
