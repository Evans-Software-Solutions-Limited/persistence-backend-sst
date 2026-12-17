import { markLoggedSetsCompleted } from "../../domain/services/sessionService";
import type {
  TogetherCloudApi,
  TogetherCloudPort,
  TogetherCloudState,
  CloudDraft,
  CloudJoin,
  CloudCommand,
  CloudExecution,
  CloudSnapshot,
} from "../../domain/ports/togetherCloud.port";
import {
  EXERCISE_CATEGORIES,
  type ExerciseCategory,
} from "../../domain/models/exercise";
import type { WorkoutSession } from "../../domain/models/session";
import type { TogetherJournalDatabase } from "../storage/togetherJournal";
import {
  cloudTime,
  mergeCloudExecution,
  cloudProjection,
  cloudOperations,
  promoteCloudDraft,
  type CloudMapping,
} from "./cloudDraft";
import { cloudSnapshot } from "./cloudSchema";
import { requestHash } from "./security/identity";
import { uuid } from "./security/schema";
import type { Result } from "../../shared/errors/result";
import type { TogetherOfflineApiError } from "../../domain/ports/togetherOfflineApi.port";
type Mutation =
  | "remove"
  | "create"
  | "join"
  | "cancelJoin"
  | "decide"
  | "command"
  | "delegation"
  | "consent"
  | "visibility"
  | "finish"
  | "close"
  | "stopSharing"
  | "review"
  | "invite"
  | "revokeInvite";
interface Action {
  method: Mutation;
  args: unknown[];
  own?: boolean;
  admissionAttempted?: boolean;
}
interface Durable {
  detached?: boolean;
  discarded?: boolean;
  retirementKey?: string;
  retired?: boolean;
  /**
   * The server reported this account's session over for sharing: closed,
   * expired, stopped or left (PER-250). The workout carries on solo; a new
   * Start hosts afresh instead of retrying it.
   */
  sessionEnded?: boolean;
  retainedLocalChanges?: boolean;
  projectionConflict?: boolean;
  desiredPlanHash?: string;
  draft?: CloudDraft;
  personal?: WorkoutSession;
  mapping: CloudMapping;
  desired?: CloudExecution;
  sessionId?: string;
  requestId?: string;
  joinStatus?: "pending" | "approved" | "rejected" | "unavailable";
  pending: Action[];
  own?: CloudSnapshot;
  error?: string;
}
/** The subset of WebSocket the sync-hint client needs; React Native's global satisfies it. */
export interface CloudSocketLike {
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  close(): void;
}
export interface CloudControllerOptions {
  api: TogetherCloudApi;
  db: TogetherJournalDatabase;
  randomUUID: () => string;
  now?: () => number;
  /** Poll interval while no sync-hint socket is open. */
  pollMs?: number;
  /** Backstop poll interval while the socket is open (PER-64: idle ≤ 2 req/min/device). */
  socketPollMs?: number;
  /** Socket factory; defaults to the global WebSocket. */
  socket?: (url: string) => CloudSocketLike;
}
const SOCKET_POLL_MS = 45_000;
const SOCKET_RETRY_MAX_MS = 30_000;
interface SocketEntry {
  connection?: CloudSocketLike;
  open: boolean;
}
/** Detach handlers first so closing never re-enters the reconnect path. */
function closeEntry(entry: SocketEntry) {
  const connection = entry.connection;
  entry.connection = undefined;
  entry.open = false;
  if (!connection) return;
  connection.onopen = null;
  connection.onmessage = null;
  connection.onclose = null;
  connection.onerror = null;
  try {
    connection.close();
  } catch {
    /* Already closed. */
  }
}
function defaultSocket(url: string): CloudSocketLike {
  const Ctor = (
    globalThis as { WebSocket?: new (url: string) => CloudSocketLike }
  ).WebSocket;
  if (!Ctor) throw new Error("cloud-socket-unavailable");
  return new Ctor(url);
}
/** The server sends content-free hints only; anything else is ignored. */
function isSyncRequired(data: unknown): boolean {
  if (typeof data !== "string") return false;
  try {
    const parsed: unknown = JSON.parse(data);
    return (
      typeof parsed === "object" &&
      parsed !== null &&
      (parsed as { type?: unknown }).type === "sync_required"
    );
  } catch {
    return false;
  }
}
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const unwrap = <T>(result: Result<T, TogetherOfflineApiError>): T => {
  if (!result.ok)
    throw new Error(result.error.togetherCode ?? result.error.code);
  return result.value;
};
/**
 * A 4xx the server will answer the same way on retry, as opposed to a network
 * fault or a throttle. Used only for sharing changes, where dropping the
 * intent is safe: nothing else in the outbox depends on a consent write.
 */
const definitiveRejection = (error: TogetherOfflineApiError): boolean => {
  const status = error.status ?? 0;
  if (status === 408 || status === 429) return false;
  if (status >= 400 && status < 500) return true;
  return [
    "VERSION_CONFLICT",
    "FORBIDDEN",
    "INVALID_STATE",
    "NOT_FOUND",
    "INVALID_SCHEMA",
  ].includes(error.togetherCode ?? "");
};
/**
 * The server ended this join for good ("rejected", "unavailable", or any
 * outcome but waiting or approved): this account was never admitted.
 */
const joinEnded = (stored: Durable): boolean =>
  !!stored.joinStatus &&
  stored.joinStatus !== "pending" &&
  stored.joinStatus !== "approved";
/**
 * A personal workout whose admission ended for good, with nothing left to
 * send: it is released back to the athlete, private, by detachDraft.
 */
const releasable = (stored: Durable | null): boolean =>
  !!stored?.personal &&
  !stored.own &&
  !stored.pending.length &&
  joinEnded(stored);
const empty = (): TogetherCloudState => ({
  phase: "idle",
  requests: [],
  previous: {},
  pendingCount: 0,
});
/** Server-authoritative remote collaboration. No automatic LAN/cloud authority switching. */
export class TogetherCloudController implements TogetherCloudPort {
  private state = empty();
  private listeners = new Set<() => void>();
  private account: string | null = null;
  private generation = 0;
  private active = true;
  private disposed = false;
  private timer?: ReturnType<typeof setTimeout>;
  private socket?: SocketEntry;
  private socketTimer?: ReturnType<typeof setTimeout>;
  private socketAttempts = 0;
  private draining?: Promise<unknown>;
  private refreshing?: Promise<void>;
  private retiring?: Promise<void>;
  private mutationResults = new Map<
    string,
    { done: boolean; value?: unknown; error?: string }
  >();
  constructor(private readonly options: CloudControllerOptions) {
    options.db.execSync(
      "CREATE TABLE IF NOT EXISTS together_cloud_workout(account_id TEXT PRIMARY KEY,payload TEXT NOT NULL); CREATE TABLE IF NOT EXISTS together_cloud_workout_archive(account_id TEXT NOT NULL,local_session_id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(account_id,local_session_id))",
    );
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(change: Partial<TogetherCloudState>) {
    const stored = this.load();
    const next = { ...this.state, ...change };
    this.state = {
      ...next,
      snapshot: this.withIntent(next.snapshot, stored),
      canDetachDraft: !stored?.detached && releasable(stored),
    };
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        /* UI cannot interrupt durable state. */
      }
    }
  }
  private load(account = this.account): Durable | null {
    if (!account) return null;
    const row = this.options.db.getFirstSync<{ payload: string }>(
      "SELECT payload FROM together_cloud_workout WHERE account_id = ?",
      [account],
    );
    return row ? JSON.parse(row.payload) : null;
  }
  /**
   * The published snapshot shows the athlete's own sharing choices as they
   * intend them, not as the server last acknowledged them. The outbox is the
   * record of intent: pending consent and delegation actions are overlaid on
   * the acknowledged values so a switch moves on tap and stays put through the
   * acknowledgement and the refresh that follows. Acknowledged values come
   * from the durable `own` checkpoint, which the drain updates before the
   * refreshed snapshot arrives, so nothing flickers in between. Versions stay
   * acknowledged: only the server advances them (PER-60, 16 Oct 2026).
   */
  private withIntent(
    snapshot: CloudSnapshot | undefined,
    stored: Durable | null,
  ): CloudSnapshot | undefined {
    if (!snapshot || !stored || !this.account) return snapshot;
    // An older server leaves `audience` out; keep the one it accepted.
    if (
      snapshot.audience === undefined &&
      stored.own?.sessionId === snapshot.sessionId &&
      stored.own.audience
    )
      snapshot = { ...snapshot, audience: stored.own.audience };
    const acknowledged =
      stored.own?.sessionId === snapshot.sessionId
        ? stored.own.participants.find((p) => p.userId === this.account)
        : undefined;
    const intents = stored.pending.filter(
      (action) =>
        (action.method === "consent" || action.method === "delegation") &&
        action.args[0] === snapshot.sessionId,
    );
    if (!acknowledged && !intents.length) return snapshot;
    return {
      ...snapshot,
      participants: snapshot.participants.map((participant) => {
        if (participant.userId !== this.account) return participant;
        const own = { ...participant };
        if (acknowledged) {
          for (const key of ["numbersConsent", "previousConsent"] as const) {
            const known = acknowledged[key];
            if (known && known.version >= (own[key]?.version ?? 0))
              own[key] = copy(known);
          }
          if (acknowledged.delegationGeneration >= own.delegationGeneration) {
            own.allowPartnerLogging = acknowledged.allowPartnerLogging;
            own.delegationGeneration = acknowledged.delegationGeneration;
          }
        }
        for (const action of intents) {
          if (action.method === "delegation") {
            own.allowPartnerLogging = action.args[2] as boolean;
            continue;
          }
          const key =
            action.args[2] === "numbers" ? "numbersConsent" : "previousConsent";
          own[key] = {
            version: own[key]?.version ?? 0,
            recipientIds: copy(
              (action.args[3] as { recipientIds: string[] }).recipientIds,
            ),
          };
        }
        return own;
      }),
    };
  }
  private persist(value: Durable) {
    if (!this.account) throw new Error("cloud-account");
    this.options.db.runSync(
      "INSERT INTO together_cloud_workout(account_id,payload) VALUES (?,?) ON CONFLICT(account_id) DO UPDATE SET payload=excluded.payload",
      [this.account, JSON.stringify(value)],
    );
    const visibility = value.pending
      .filter((a) => a.method === "visibility")
      .at(-1);
    this.publish({
      pendingCount: value.pending.length,
      pendingVisibility: visibility
        ? (visibility.args[2] as { audience: "private" | "friends" }).audience
        : undefined,
    });
  }
  private context() {
    if (!this.account || !this.active || this.disposed)
      throw new Error("cloud-unavailable");
    return { account: this.account, generation: this.generation };
  }
  private guard(context: ReturnType<TogetherCloudController["context"]>) {
    if (
      context.account !== this.account ||
      context.generation !== this.generation ||
      !this.active ||
      this.disposed
    )
      throw new Error("cloud-cancelled");
  }
  private reset() {
    ++this.generation;
    clearTimeout(this.timer);
    this.closeSocket();
    this.state = empty();
    this.draining = undefined;
    this.refreshing = undefined;
    this.retiring = undefined;
    this.mutationResults.clear();
    this.publish({});
  }
  setAccount(userId: string | null) {
    if (this.account === userId) return;
    this.account = userId;
    this.reset();
  }
  setActive(active: boolean) {
    if (this.active === active) return;
    this.active = active;
    this.reset();
  }
  async cancelJoin() {
    const stored = this.load();
    if (!stored?.requestId || stored.joinStatus !== "pending")
      throw new Error("cloud-not-pending");
    await this.queue("cancelJoin", [
      stored.requestId,
      this.options.randomUUID(),
    ]);
  }
  cancel() {
    this.reset();
  }
  dispose() {
    this.disposed = true;
    this.reset();
    this.listeners.clear();
  }
  discardDraft(userId: string, localSessionId: string) {
    if (userId !== this.account) throw new Error("cloud-account");
    const stored = this.load();
    if (!stored?.personal || stored.personal.id !== localSessionId)
      throw new Error("cloud-missing-draft");
    stored.discarded = true;
    stored.retirementKey ??= this.options.randomUUID();
    stored.personal.status = "cancelled";
    stored.personal.completedAt = new Date().toISOString();
    const payload = JSON.stringify(stored);
    // Archive before releasing the single current-session slot. The tombstone
    // also prevents an old personal mirror from reviving across a crash.
    this.options.db.withTransactionSync(() => {
      this.options.db.runSync(
        "INSERT OR IGNORE INTO together_cloud_workout_archive(account_id,local_session_id,payload) VALUES (?,?,?)",
        [userId, localSessionId, payload],
      );
      this.options.db.runSync(
        "UPDATE together_cloud_workout SET payload = ? WHERE account_id = ?",
        [payload, userId],
      );
    });
    this.cancel();
  }
  /** Resolve only admission, never replay discarded workout edits or Finish. */
  private async retireDiscarded() {
    if (this.retiring) return this.retiring;
    const operation = this.performRetirement();
    this.retiring = operation;
    try {
      await operation;
    } finally {
      if (this.retiring === operation) this.retiring = undefined;
    }
  }
  private async performRetirement() {
    const context = this.context();
    const stored = this.load();
    if (!stored?.discarded || stored.retired) return;
    stored.retirementKey ??= this.options.randomUUID();
    this.persist(stored);
    const admission = stored.pending.find(
      (a) => a.method === "create" || a.method === "join",
    );
    if (
      !stored.sessionId &&
      admission &&
      admission.admissionAttempted !== false
    ) {
      if (admission.method === "create") {
        const result = unwrap(
          await this.options.api.create(
            ...(admission.args as Parameters<TogetherCloudApi["create"]>),
          ),
        );
        this.guard(context);
        stored.sessionId = result.sessionId;
      } else {
        const result = unwrap(
          await this.options.api.join(
            ...(admission.args as Parameters<TogetherCloudApi["join"]>),
          ),
        );
        this.guard(context);
        stored.sessionId = result.sessionId;
        stored.requestId = result.requestId;
        stored.joinStatus = result.status;
      }
      this.persist(stored);
    }
    let admitted = !!stored.sessionId;
    if (stored.requestId && stored.joinStatus !== "approved") {
      const result = await this.options.api.cancelJoin(
        stored.requestId,
        stored.retirementKey,
      );
      this.guard(context);
      if (result.ok) admitted = false;
      else if (result.error.togetherCode !== "ALREADY_ADMITTED") unwrap(result);
    }
    if (admitted) {
      unwrap(
        await this.options.api.discard(stored.sessionId!, stored.retirementKey),
      );
      this.guard(context);
    }
    stored.retired = true;
    stored.pending = [];
    this.persist(stored);
  }
  /**
   * A record still worth resending or reconnecting to: something waits in
   * the outbox, or this account holds a session whose workout is still in
   * progress. A discarded, detached or finished record, or one the server
   * refused or ended for good with nothing left to send, is dead: Start hosts afresh
   * instead of retrying it (PER-248, PERSISTENCE-MOBILE-K).
   */
  private live(stored: Durable | null): boolean {
    if (!stored || stored.detached || stored.discarded) return false;
    // Queued actions are sent (or refused for good) before anything else,
    // even for a session known to be over (PER-250).
    if (stored.pending.length) return true;
    if (stored.sessionId && this.ended(stored)) return false;
    // A join the server ended for good never admitted this account: there
    // is no session to reconnect to.
    if (joinEnded(stored)) return false;
    if (stored.personal && stored.personal.status !== "in_progress")
      return false;
    return !!stored.sessionId;
  }
  /** Over for sharing as last reported, or past its end on this clock. */
  private ended(stored: Durable): boolean {
    if (stored.sessionEnded) return true;
    const endsAt =
      stored.own?.sessionId === stored.sessionId
        ? Date.parse(stored.own?.endsAt ?? "")
        : NaN;
    return endsAt <= (this.options.now ?? Date.now)();
  }
  hasLiveAttempt(userId: string) {
    return userId === this.account && this.live(this.load());
  }
  /**
   * hasLiveAttempt, confirmed with the server for a hosted session (PER-250):
   * a session the server reports closed, expired, gone or without this
   * account as an active member is marked ended, so Start hosts afresh. A
   * slow or failed read changes nothing and is never surfaced.
   */
  async checkLiveAttempt(userId: string, timeoutMs = 2500) {
    if (!this.hasLiveAttempt(userId)) return false;
    const stored = this.load()!;
    const id = stored.sessionId;
    if (!id || !stored.draft) return true;
    if (this.ended(stored)) return this.settleEnded(userId);
    const { generation } = this.context();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const result = await Promise.race([
      this.options.api.snapshot(id).catch(() => null),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    clearTimeout(timer);
    if (!result || generation !== this.generation || userId !== this.account)
      return true;
    const own = result.ok
      ? result.value.participants.find((p) => p.userId === userId)
      : undefined;
    const over = result.ok
      ? result.value.state === "closed" ||
        !result.value.sharingActive ||
        own?.status !== "active"
      : result.error.status === 404 ||
        result.error.togetherCode === "NOT_FOUND" ||
        result.error.code === "not_found";
    if (!over) return true;
    const fresh = this.load();
    if (fresh?.sessionId !== id) return this.hasLiveAttempt(userId);
    fresh.sessionEnded = true;
    this.persist(fresh);
    return this.settleEnded(userId);
  }
  /**
   * An ended session is let go only once its queued actions are sent or
   * refused for good (drain drops those); offline they stay, and so does the
   * session, for today's retry.
   */
  private async settleEnded(userId: string) {
    if (this.load()?.pending.length) await this.drain().catch(() => {});
    return this.hasLiveAttempt(userId);
  }
  readDraft(userId: string) {
    if (userId !== this.account) return null;
    const stored = this.load();
    return stored?.detached
      ? null
      : stored?.discarded && stored.personal
        ? { ...stored.personal, status: "cancelled" as const }
        : (stored?.personal ?? null);
  }
  detachDraft(
    userId: string,
    persistPersonal: (draft: WorkoutSession) => void,
  ) {
    const context = this.context();
    if (userId !== this.account) throw new Error("cloud-account");
    const stored = this.load();
    if (!stored?.personal || stored.detached || !releasable(stored))
      throw new Error("cloud-cannot-detach");
    stored.detached = true;
    delete stored.personal.together;
    try {
      this.options.db.withTransactionSync(() => {
        this.persist(stored);
        this.guard(context);
        persistPersonal(copy(stored.personal!));
        this.guard(context);
      });
    } catch (error) {
      this.publish({});
      throw error;
    }
    this.publish({ phase: "idle", snapshot: undefined, error: undefined });
    return copy(stored.personal);
  }
  private own() {
    const s = this.state.snapshot,
      p = s?.participants.find((p) => p.userId === this.account);
    if (!s || !p) throw new Error("cloud-not-admitted");
    return { s, p };
  }
  private schedule() {
    clearTimeout(this.timer);
    if (
      this.account &&
      this.active &&
      !this.disposed &&
      this.state.phase !== "idle"
    ) {
      this.ensureSocket();
      this.timer = setTimeout(
        () => {
          void this.refresh().catch(() => {});
        },
        this.socket?.open
          ? (this.options.socketPollMs ?? SOCKET_POLL_MS)
          : (this.options.pollMs ?? 5000),
      );
    } else this.closeSocket();
  }
  /**
   * Online realtime (PER-64): one ticket per admission, the deployed socket
   * carries `sync_required` hints only, and the poll stays as the backstop.
   * Nothing here grants permission or carries session data.
   */
  private ensureSocket() {
    if (this.socket || this.socketTimer) return;
    if (!this.options.api.realtimeTicket || !this.load()?.sessionId) return;
    void this.openSocket();
  }
  private async openSocket() {
    const entry: SocketEntry = { open: false };
    this.socket = entry;
    try {
      const context = this.context();
      const id = this.load()?.sessionId;
      if (!id) throw new Error("cloud-not-admitted");
      const result = await this.options.api.realtimeTicket!(
        id,
        this.options.randomUUID(),
      );
      this.guard(context);
      if (this.socket !== entry) return;
      if (!result.ok)
        throw new Error(result.error.togetherCode ?? result.error.code);
      const { endpoint, ticket } = result.value;
      const url = `${endpoint}${endpoint.includes("?") ? "&" : "?"}ticket=${encodeURIComponent(ticket)}`;
      const connection = (this.options.socket ?? defaultSocket)(url);
      entry.connection = connection;
      connection.onopen = () => {
        if (this.socket !== entry) return;
        entry.open = true;
        this.socketAttempts = 0;
        this.schedule();
      };
      connection.onmessage = (event) => {
        if (this.socket !== entry || !isSyncRequired(event.data)) return;
        void this.refresh().catch(() => {});
      };
      connection.onclose = () => this.socketLost(entry);
      connection.onerror = () => this.socketLost(entry);
    } catch {
      this.socketLost(entry);
    }
  }
  private socketLost(entry: SocketEntry) {
    if (this.socket !== entry) return;
    const wasOpen = entry.open;
    this.socket = undefined;
    closeEntry(entry);
    if (
      !this.account ||
      !this.active ||
      this.disposed ||
      this.state.phase === "idle"
    )
      return;
    const delay = Math.min(
      SOCKET_RETRY_MAX_MS,
      1000 * 2 ** Math.min(this.socketAttempts++, 5),
    );
    this.socketTimer = setTimeout(() => {
      this.socketTimer = undefined;
      this.ensureSocket();
    }, delay);
    // Back to the short poll until the socket is open again. A ticket that
    // never produced an open socket left the short poll in place; restarting
    // it on every quick retry would starve polling.
    if (wasOpen) this.schedule();
  }
  private closeSocket() {
    clearTimeout(this.socketTimer);
    this.socketTimer = undefined;
    this.socketAttempts = 0;
    const entry = this.socket;
    this.socket = undefined;
    if (entry) closeEntry(entry);
  }
  private accept(snapshot: CloudSnapshot) {
    if (!cloudSnapshot(snapshot)) throw new Error("cloud-invalid-response");
    const own = snapshot.participants.find((p) => p.userId === this.account);
    if (!own || !own.execution) throw new Error("cloud-invalid-response");
    const stored = this.load();
    if (!stored) throw new Error("cloud-missing-draft");
    if (stored.sessionId && stored.sessionId !== snapshot.sessionId)
      throw new Error("cloud-authority-conflict");
    if (
      this.state.snapshot &&
      this.state.snapshot.sessionId === snapshot.sessionId &&
      snapshot.revision <
        Math.max(this.state.snapshot.revision, stored.own?.revision ?? 0)
    )
      return;
    // Private execution advances independently of the shared roster revision.
    // A poll begun before an acknowledged write must not restore its old values.
    const acknowledgedOwnRevision = Math.max(
      ...[stored.own, this.state.snapshot].map((current) =>
        current?.sessionId === snapshot.sessionId
          ? (current.participants.find((p) => p.userId === this.account)
              ?.ownRevision ?? 0)
          : 0,
      ),
    );
    if (own.ownRevision < acknowledgedOwnRevision) return;
    const acknowledgedOwner =
      stored.own?.sessionId === snapshot.sessionId
        ? stored.own.participants.find((p) => p.userId === this.account)
        : undefined;
    for (const key of ["numbersConsent", "previousConsent"] as const) {
      if ((own[key]?.version ?? 0) < (acknowledgedOwner?.[key]?.version ?? 0))
        return;
    }
    stored.sessionId = snapshot.sessionId;
    const createdPersonal = !stored.personal;
    if (!stored.personal) {
      const id = this.options.randomUUID();
      stored.personal = {
        id,
        userId: this.account!,
        workoutId: null,
        name: snapshot.plan.name,
        status: "in_progress",
        startedAt: new Date((this.options.now ?? Date.now)()).toISOString(),
        completedAt: null,
        notes: null,
        exercises: snapshot.plan.exercises.map((p) => {
          const eid = this.options.randomUUID();
          stored.mapping.exercises[eid] = p.planExerciseId;
          const definition = own.exerciseCatalog[p.exerciseId];
          return {
            id: eid,
            sessionId: id,
            exerciseId: p.exerciseId,
            exerciseName:
              typeof definition?.name === "string"
                ? definition.name
                : "Exercise",
            category: EXERCISE_CATEGORIES.includes(
              definition?.category as ExerciseCategory,
            )
              ? (definition.category as ExerciseCategory)
              : undefined,
            sortOrder: p.order,
            supersetGroup: null,
            isSubstituted: false,
            originalExerciseId: null,
            notes: null,
            // One empty row per planned set, as a Nearby guest's adopted plan
            // and a template start have, unless the server already holds this
            // athlete's sets for it (a rejoin): those are merged below.
            sets: own.execution!.exercises.some(
              (e) => e.planExerciseId === p.planExerciseId && e.sets.length,
            )
              ? []
              : Array.from({ length: p.targetSets }, (_, index) => ({
                  id: this.options.randomUUID(),
                  sessionExerciseId: eid,
                  setNumber: index + 1,
                  weightKg: null,
                  reps: null,
                  rpe: null,
                  durationSeconds: null,
                  distanceMeters: null,
                  isCompleted: false,
                  completedAt: null,
                })),
          };
        }),
      };
    }
    // Planned rows not on the server yet are projected and sent below, so
    // partners see them and a fill-in lands on the row it names (PER-60).
    const plannedRows =
      createdPersonal &&
      stored.personal.exercises.some((e) =>
        e.sets.some((set) => !Object.hasOwn(stored.mapping.sets, set.id)),
      );
    if (createdPersonal) {
      mergeCloudExecution(
        stored.personal!,
        own.execution,
        stored.mapping,
        this.options.randomUUID,
        snapshot.plan,
        own.exerciseCatalog,
      );
      if (!plannedRows) {
        stored.desired = copy(own.execution);
        stored.desiredPlanHash = requestHash(snapshot.plan);
      }
    }
    if (
      stored.desired &&
      !stored.pending.length &&
      !stored.error &&
      !stored.retainedLocalChanges
    ) {
      mergeCloudExecution(
        stored.personal,
        own.execution,
        stored.mapping,
        this.options.randomUUID,
        snapshot.plan,
        own.exerciseCatalog,
      );
      stored.desired = copy(own.execution);
      stored.desiredPlanHash = requestHash(snapshot.plan);
    }

    if (stored.personal && !stored.desired && !stored.error) {
      try {
        const desired = cloudProjection(
          stored.personal,
          snapshot.plan,
          stored.mapping,
          this.options.randomUUID,
        );
        let revision = own.ownRevision;
        for (const operation of cloudOperations(own.execution, desired)) {
          const commandId = this.options.randomUUID();
          stored.pending.push({
            method: "command",
            args: [
              snapshot.sessionId,
              commandId,
              {
                commandId,
                expectedVersion: revision++,
                target: { kind: "execution", athleteId: this.account },
                operation,
              },
            ],
            own: true,
          });
        }
        stored.desired = desired;
        stored.desiredPlanHash = requestHash(snapshot.plan);
      } catch (error) {
        stored.error =
          error instanceof Error ? error.message : "cloud-workout-unsupported";
      }
    }
    // An older server leaves `audience` out: keep the one it last accepted.
    const audience =
      snapshot.audience ??
      (stored.own?.sessionId === snapshot.sessionId
        ? stored.own.audience
        : undefined);
    if (!snapshot.sharingActive) stored.sessionEnded = true;
    stored.own = {
      ...copy(snapshot),
      ...(audience ? { audience } : {}),
      participants: [copy(own)],
      sharingActive: false,
    };
    if (stored.personal) {
      stored.personal.together = {
        sessionId: snapshot.sessionId,
        executionId: stored.draft?.clientDraftId ?? snapshot.sessionId,
        transport: "cloud",
        ...(own.historyId ? { historyId: own.historyId } : {}),
      };
      if (
        ["saved", "finished_empty"].includes(own.status) &&
        !stored.pending.length &&
        !stored.error &&
        !stored.retainedLocalChanges
      ) {
        const completedAt =
          stored.personal.completedAt ??
          new Date((this.options.now ?? Date.now)()).toISOString();
        stored.personal = {
          ...markLoggedSetsCompleted(stored.personal, completedAt),
          status: own.status === "saved" ? "completed" : "cancelled",
          completedAt,
        };
      }
    }
    this.persist(stored);
    // All partner-derived data is replaced, never merged across consent changes.
    this.publish({
      snapshot: copy(snapshot),
      previous: {},
      phase:
        own.status === "saved" || own.status === "finished_empty"
          ? "finished"
          : snapshot.sharingActive
            ? "active"
            : "private",
      error: stored.error,
    });
  }
  async hostWorkout(session: WorkoutSession) {
    if (session.userId !== this.account) throw new Error("cloud-account");
    if (session.together) {
      // Only the in-progress workout of a dead host attempt (refused for
      // good, nothing pending, no session) may be hosted again; its stale
      // marker is replaced by the new attempt's. A dead join is never turned
      // into a hosted session: it is released with detachDraft instead.
      const old = this.load();
      if (
        this.live(old) ||
        !old?.draft ||
        old.detached ||
        old.discarded ||
        old?.personal?.id !== session.id ||
        old.personal.status !== "in_progress"
      )
        throw new Error("cloud-authority-conflict");
      session = copy(session);
      delete session.together;
    }
    // PER-250: the same workout restarting keeps its set identities, so the
    // server settles the old session unrecorded only when every set it holds
    // is carried over.
    const old = this.load();
    const restart =
      !!old?.draft &&
      !!old.sessionId &&
      !old.detached &&
      !old.discarded &&
      old.personal?.id === session.id;
    const { draft, mapping } = promoteCloudDraft(
      session,
      this.options.randomUUID,
      restart ? old!.mapping.sets : {},
    );
    await this.host(draft, mapping);
  }
  async host(
    draft: CloudDraft,
    mapping: CloudMapping = { exercises: {}, sets: {} },
  ) {
    const context = this.context();
    if (this.load()?.discarded) await this.retireDiscarded();
    this.guard(context);
    const old = this.load();
    // A live attempt is retried, never replaced. A dead host attempt is
    // replaced, but only by the same workout while it is still in progress,
    // so its logged sets travel into the new attempt rather than being
    // dropped. A dead join's open workout is released, never hosted.
    if (
      this.live(old) ||
      (old &&
        !old.detached &&
        !old.discarded &&
        old.personal?.status === "in_progress" &&
        (!old.draft || old.personal.id !== draft.personalDraft?.id))
    )
      throw new Error("cloud-workout-exists");
    if (draft.personalDraft && draft.personalDraft.userId !== this.account)
      throw new Error("cloud-account");
    // PER-250: the same workout restarting after its session ended names that
    // session, so the server settles it without recording: the new session
    // carries every set and records them once.
    const replacesSessionId =
      old &&
      !old.detached &&
      !old.discarded &&
      old.draft &&
      old.sessionId &&
      old.personal?.status === "in_progress" &&
      old.personal.id === draft.personalDraft?.id
        ? old.sessionId
        : undefined;
    const { personalDraft, ...rest } = copy(draft);
    const body = replacesSessionId ? { ...rest, replacesSessionId } : rest;
    const record: Durable = {
      draft: copy(draft),
      personal: personalDraft,
      mapping,
      desired: copy(draft.ownExecution),
      desiredPlanHash: requestHash(draft.plan),
      pending: [
        {
          method: "create",
          args: [this.options.randomUUID(), body],
          admissionAttempted: false,
        },
      ],
    };
    if (record.personal)
      record.personal.together = {
        sessionId: draft.clientDraftId,
        executionId: draft.clientDraftId,
        transport: "cloud",
      };
    this.persist(record);
    this.publish({ phase: "preparing", error: undefined });
    await this.drain();
  }
  async join(target: CloudJoin, personalDraft?: WorkoutSession) {
    const context = this.context();
    if (this.load()?.discarded) await this.retireDiscarded();
    this.guard(context);
    if (
      personalDraft &&
      (personalDraft.userId !== this.account || personalDraft.together)
    )
      throw new Error("cloud-authority-conflict");
    const old = this.load();
    if (
      old &&
      !old.detached &&
      !old.discarded &&
      (old.pending.length || old.personal?.status === "in_progress")
    )
      throw new Error("cloud-workout-exists");
    const stored: Durable = {
      personal: personalDraft ? copy(personalDraft) : undefined,
      mapping: { exercises: {}, sets: {} },
      pending: [
        {
          method: "join",
          admissionAttempted: false,
          args: [
            this.options.randomUUID(),
            {
              ...copy(target),
              ...(personalDraft
                ? { startedAt: cloudTime(personalDraft.startedAt) }
                : {}),
            },
          ],
        },
      ],
    };
    if (stored.personal) {
      const id = this.options.randomUUID();
      stored.personal.together = {
        sessionId: id,
        executionId: id,
        transport: "cloud",
      };
    }
    this.persist(stored);
    this.publish({ phase: "preparing", error: undefined });
    await this.drain();
  }
  async resume(sessionId: string) {
    this.context();
    if (!uuid(sessionId)) throw new Error("cloud-invalid-session");
    const existing = this.load();
    if (
      existing?.sessionId &&
      existing.sessionId !== sessionId &&
      existing.personal?.status === "in_progress"
    )
      throw new Error("cloud-authority-conflict");
    const stored = existing ?? {
      pending: [],
      mapping: { exercises: {}, sets: {} },
    };
    stored.sessionId = sessionId;
    this.persist(stored);
    this.publish({ phase: "reconnecting", error: undefined });
    await this.retry();
  }
  async retry() {
    if (this.load()?.discarded) {
      await this.retireDiscarded();
      return;
    }
    await this.drain();
    await this.refresh();
  }
  private fail(error: unknown) {
    const code = error instanceof Error ? error.message : "cloud-unavailable";
    const stored = this.load();
    const transient = ["network", "timeout"].includes(code);
    // Preserve last-known membership without retaining permission-sensitive
    // partner values when authority cannot be refreshed.
    const snapshot =
      transient && this.state.snapshot
        ? {
            ...copy(this.state.snapshot),
            participants: this.state.snapshot.participants.map((p) =>
              p.userId === this.account
                ? copy(p)
                : {
                    ...copy(p),
                    execution: null,
                    numbersAvailable: false,
                    previousValuesAvailable: false,
                    allowPartnerLogging: false,
                    exerciseCatalog: {},
                  },
            ),
          }
        : stored?.own;
    this.publish({
      phase: transient ? "reconnecting" : "unavailable",
      snapshot,
      previous: {},
      requests: [],
      error: code,
    });
  }
  async refresh() {
    if (this.load()?.discarded) return;
    if (this.refreshing) return this.refreshing;
    const context = this.context();
    const operation = (async () => {
      try {
        const stored = this.load();
        if (!stored) return;
        if (stored.requestId && stored.joinStatus !== "approved") {
          const result = unwrap(
            await this.options.api.joinStatus(stored.requestId),
          );
          this.guard(context);
          const fresh = this.load()!;
          fresh.joinStatus = result.status;
          fresh.sessionId = result.sessionId;
          this.persist(fresh);
          if (result.status === "pending") {
            this.publish({ phase: "pending-approval" });
            return;
          }
          if (result.status !== "approved")
            throw new Error(`cloud-join-${result.status}`);
        }
        const id = this.load()?.sessionId;
        if (!id) return;
        const snapshot = unwrap(await this.options.api.snapshot(id));
        this.guard(context);
        this.accept(snapshot);
        if (snapshot.hostId === this.account && snapshot.sharingActive) {
          const requests = unwrap(await this.options.api.requests(id));
          this.guard(context);
          if (this.state.snapshot?.revision === snapshot.revision)
            this.publish({ requests: requests.data });
        }
      } catch (error) {
        if (context.generation === this.generation) this.fail(error);
        throw error;
      } finally {
        if (context.generation === this.generation) this.schedule();
      }
    })();
    this.refreshing = operation;
    try {
      await operation;
    } finally {
      if (this.refreshing === operation) this.refreshing = undefined;
    }
  }
  private async drain() {
    if (this.draining) return this.draining;
    const context = this.context();
    const operation = (async () => {
      let latest: unknown;
      try {
        for (;;) {
          const stored = this.load();
          const next = stored?.pending[0];
          if (!stored || !next || stored.discarded) break;
          if (next.method === "command" && next.args[0] === null) {
            if (!stored.sessionId) throw new Error("cloud-awaiting-plan");
            next.args[0] = stored.sessionId;
            this.persist(stored);
          }
          const initialAdmission =
            next.method === "create" || next.method === "join";
          // Persist before sending: a crash or lost response may hide a committed
          // admission. Legacy outboxes are deliberately treated as ambiguous.
          const firstAdmissionAttempt =
            initialAdmission && next.admissionAttempted === false;
          if (initialAdmission) {
            next.admissionAttempted = true;
            this.persist(stored);
            this.guard(context);
          }
          const method = this.options.api[next.method] as (
            ...args: never[]
          ) => Promise<Result<unknown, TogetherOfflineApiError>>;
          const response = await method(...(next.args as never[]));
          this.guard(context);
          // PER-248: the server refuses a second unfinished session before
          // writing anything, and a create or join it did commit replays its
          // receipt instead, so this refusal is final on any attempt. Resending
          // it would only fail the same way for as long as the other session
          // lasts.
          const stillInAnotherSession =
            initialAdmission &&
            !response.ok &&
            response.error.togetherCode === "ACTIVE_SESSION_EXISTS";
          if (
            stillInAnotherSession ||
            (firstAdmissionAttempt &&
              !response.ok &&
              ([401, 402, 403, 404, 422].includes(response.error.status ?? 0) ||
                ["unauthorized", "entitlement_denied", "not_found"].includes(
                  response.error.code,
                ) ||
                [
                  "SESSION_FULL",
                  "NOT_FOUND",
                  "INVALID_SCHEMA",
                  "FORBIDDEN",
                  "INVITE_EXPIRED",
                  "PAID_REQUIRED",
                  "INVALID_STATE",
                ].includes(response.error.togetherCode ?? "")))
          ) {
            const rejected = this.load()!;
            if (requestHash(rejected.pending[0]) !== requestHash(next))
              throw new Error("cloud-outbox-conflict");
            rejected.pending.shift();
            // Local edits can queue while admission is in flight. Their full
            // checkpoint survives; unsent commands have no server execution.
            rejected.pending = rejected.pending.filter(
              (action) =>
                !(
                  action.method === "command" &&
                  action.own &&
                  action.args[0] === null
                ),
            );
            rejected.joinStatus = "rejected";
            this.persist(rejected);
          }
          if (
            !response.ok &&
            (next.method === "consent" ||
              next.method === "delegation" ||
              next.method === "visibility" ||
              next.method === "decide" ||
              // PER-250: once the session is over, anything it refuses for
              // good is dropped, so nothing queued for it can hold Start
              // forever. Own edits stay in the full workout, which the next
              // session carries. A version conflict keeps its own handling.
              (!initialAdmission &&
                next.method !== "cancelJoin" &&
                !!stored.sessionId &&
                this.ended(stored) &&
                response.error.togetherCode !== "VERSION_CONFLICT")) &&
            definitiveRejection(response.error)
          ) {
            // The server will never take this sharing change or admission
            // decision. Drop it so the switch returns to the acknowledged
            // value (an admit leaves the request waiting), hand the code to
            // the caller for a notice, and keep the session usable: nothing
            // queued behind it is held back, and the refresh at the end of
            // the loop restores server truth (PER-60).
            const dropped = this.load()!;
            if (requestHash(dropped.pending[0]) !== requestHash(next))
              throw new Error("cloud-outbox-conflict");
            dropped.pending.shift();
            // A refused own edit stays in the full personal workout: the
            // server's older values must never be merged back over it.
            if (next.method === "command" && next.own)
              dropped.retainedLocalChanges = true;
            this.persist(dropped);
            const droppedKey = requestHash(next);
            if (this.mutationResults.has(droppedKey))
              this.mutationResults.set(droppedKey, {
                done: true,
                error:
                  next.method === "visibility"
                    ? "cloud-visibility-refused"
                    : (response.error.togetherCode ?? response.error.code),
              });
            continue;
          }
          if (
            !response.ok &&
            response.error.togetherCode === "VERSION_CONFLICT"
          ) {
            const conflicted = this.load()!;
            if (requestHash(conflicted.pending[0]) !== requestHash(next))
              throw new Error("cloud-outbox-conflict");
            conflicted.pending.shift();
            if (
              next.own ||
              ["finish", "close", "review"].includes(next.method)
            ) {
              // Subsequent owner versions and completion requests depend on the
              // rejected write. Preserve the full draft for explicit review.
              conflicted.pending = conflicted.pending.filter(
                (action) =>
                  !action.own &&
                  !["finish", "close", "review"].includes(action.method),
              );
              conflicted.projectionConflict = true;
              conflicted.error = "cloud-own-version-conflict";
            }
            this.persist(conflicted);
          }
          latest = unwrap(response);
          const resultKey = requestHash(next);
          if (this.mutationResults.has(resultKey))
            this.mutationResults.set(resultKey, { done: true, value: latest });
          const fresh = this.load()!;
          if (requestHash(fresh.pending[0]) !== requestHash(next))
            throw new Error("cloud-outbox-conflict");
          fresh.pending.shift();
          if (next.method === "create") {
            const created = latest as {
              sessionId: string;
              snapshot: CloudSnapshot;
            };
            fresh.sessionId = created.sessionId;
            const owner = created.snapshot.participants.find(
              (p) => p.userId === this.account,
            );
            if (!owner) throw new Error("cloud-invalid-response");
            fresh.own = {
              ...created.snapshot,
              participants: [owner],
              sharingActive: false,
            };
          }
          if (next.method === "join") {
            const joined = latest as {
              requestId: string;
              sessionId: string;
              status: "pending" | "approved";
            };
            fresh.requestId = joined.requestId;
            fresh.sessionId = joined.sessionId;
            fresh.joinStatus = joined.status;
          }
          if (next.method === "command" && next.own) {
            const own = fresh.own?.participants.find(
              (p) => p.userId === this.account,
            );
            if (own) {
              own.ownRevision =
                (next.args[2] as CloudCommand).expectedVersion + 1;
              fresh.own!.revision = (latest as { revision: number }).revision;
            }
          }
          if (next.method === "consent") {
            const key =
              next.args[2] === "numbers" ? "numbersConsent" : "previousConsent";
            const acknowledged = latest as {
              version: number;
              recipientIds: string[];
            };
            const owner = fresh.own?.participants.find(
              (p) => p.userId === this.account,
            );
            if (owner)
              owner[key] = {
                version: acknowledged.version,
                recipientIds: copy(acknowledged.recipientIds),
              };
          }
          if (next.method === "delegation") {
            const acknowledged = latest as {
              generation: number;
              allowed: boolean;
            };
            const owner = fresh.own?.participants.find(
              (p) => p.userId === this.account,
            );
            if (owner) {
              owner.allowPartnerLogging = acknowledged.allowed;
              owner.delegationGeneration = acknowledged.generation;
            }
          }
          if (next.method === "visibility" && fresh.own) {
            // No version to compare, so the accepted audience is recorded as
            // acknowledged and shown now; a later snapshot that reports one
            // wins (PER-60).
            const { audience } = next.args[2] as {
              audience: "private" | "friends";
            };
            fresh.own.audience = audience;
            if (this.state.snapshot?.sessionId === fresh.own.sessionId)
              this.state = {
                ...this.state,
                snapshot: { ...this.state.snapshot, audience },
              };
          }
          if (next.method === "cancelJoin") fresh.joinStatus = "rejected";
          this.persist(fresh);
          if (next.method === "create")
            this.accept((latest as { snapshot: CloudSnapshot }).snapshot);
        }
        if (this.load()?.joinStatus === "rejected") {
          this.publish({ phase: "unavailable", error: "cloud-join-rejected" });
          return latest;
        }
        await this.refresh();
        return latest;
      } catch (error) {
        if (context.generation === this.generation) this.fail(error);
        throw error;
      }
    })();
    this.draining = operation;
    try {
      return await operation;
    } finally {
      if (this.draining === operation) {
        this.draining = undefined;
        if (
          this.load()?.pending.length &&
          !this.load()?.discarded &&
          !this.state.error
        )
          void this.drain().catch(() => {});
      }
    }
  }
  private async queue(
    method: Mutation,
    args: unknown[],
    own = false,
    retainedLocalChanges?: boolean,
  ) {
    const context = this.context();
    const stored = this.load();
    if (!stored) throw new Error("cloud-not-admitted");
    if (retainedLocalChanges !== undefined)
      stored.retainedLocalChanges = retainedLocalChanges;
    const action = { method, args, own };
    const resultKey = requestHash(action);
    stored.pending.push(action);
    this.persist(stored);
    this.mutationResults.set(resultKey, { done: false });
    try {
      // A running drain may already be refreshing after its outbox loop. Its
      // completion does not acknowledge an action appended during that refresh.
      for (;;) {
        try {
          await this.drain();
        } catch (error) {
          // A later step failed (the closing refresh, or an action queued
          // after this one); if this action already settled, its own result
          // stands rather than the drain's error.
          if (!this.mutationResults.get(resultKey)?.done) throw error;
        }
        this.guard(context);
        const result = this.mutationResults.get(resultKey);
        if (result?.done) {
          if (result.error) throw new Error(result.error);
          return result.value;
        }
        if (!this.load()?.pending.some((p) => requestHash(p) === resultKey))
          throw new Error("cloud-outbox-conflict");
      }
    } finally {
      this.mutationResults.delete(resultKey);
    }
  }
  saveDraft(userId: string, session: WorkoutSession) {
    if (userId !== this.account || session.userId !== userId)
      throw new Error("cloud-account");
    const stored = this.load();
    if (!stored?.personal || stored.personal.id !== session.id)
      throw new Error("cloud-missing-draft");
    if (stored.discarded || stored.personal.status !== "in_progress")
      throw new Error("cloud-workout-finished");
    stored.personal = {
      ...copy(session),
      ...(stored.personal.together
        ? { together: stored.personal.together }
        : {}),
    };
    if (!stored.own && joinEnded(stored)) {
      // A definitive non-admission stays personal until explicit detachment.
      // Keep new local edits without rebuilding an impossible cloud outbox.
      this.persist(stored);
      return;
    }
    try {
      const plan = stored.own?.plan ?? stored.draft?.plan;
      if (!plan) throw new Error("cloud-awaiting-plan");
      const desired = cloudProjection(
          session,
          plan,
          stored.mapping,
          this.options.randomUUID,
        ),
        previous = stored.desired ?? { exercises: [] };
      // Allocate durable canonical IDs even while sending is paused. Review reads
      // must never invent fresh IDs for the same retained personal set.
      if (stored.projectionConflict)
        throw new Error("cloud-own-version-conflict");
      stored.error = undefined;
      stored.retainedLocalChanges = false;
      const operations = cloudOperations(previous, desired);
      let revision = Math.max(
        stored.own?.participants.find((p) => p.userId === userId)
          ?.ownRevision ?? 0,
        ...stored.pending
          .filter((p) => p.method === "command" && p.own)
          .map((p) => (p.args[2] as CloudCommand).expectedVersion + 1),
      );
      for (const operation of operations) {
        const commandId = this.options.randomUUID();
        stored.pending.push({
          method: "command",
          args: [
            stored.sessionId ?? null,
            commandId,
            {
              commandId,
              expectedVersion: revision++,
              target: { kind: "execution", athleteId: userId },
              operation,
            },
          ],
          own: true,
        });
      }
      stored.desired = desired;
      stored.desiredPlanHash = requestHash(plan);
    } catch (error) {
      stored.error =
        error instanceof Error && error.message === "cloud-awaiting-plan"
          ? undefined
          : error instanceof Error
            ? error.message
            : "cloud-workout-unsupported";
    }
    this.persist(stored);
    this.publish({ error: stored.error });
    if (!stored.error && this.active && !this.disposed)
      void this.drain().catch(() => {});
  }
  async publishOwnDraft() {
    const stored = this.load();
    if (!stored?.personal) throw new Error("cloud-missing-draft");
    if (stored.error) throw new Error(stored.error);
    this.saveDraft(this.account!, stored.personal);
    await this.drain();
  }
  async invite() {
    const { s } = this.own();
    return (await this.queue("invite", [
      s.sessionId,
      this.options.randomUUID(),
    ])) as { tokenId: string; token: string; expiresAt: string };
  }
  async revokeInvite(tokenId: string) {
    const { s } = this.own();
    await this.queue("revokeInvite", [
      s.sessionId,
      tokenId,
      this.options.randomUUID(),
    ]);
  }
  async decide(requestId: string, decision: "approve" | "reject") {
    const { s } = this.own();
    await this.queue("decide", [
      s.sessionId,
      requestId,
      this.options.randomUUID(),
      { decision, expectedRevision: s.revision },
    ]);
  }
  async remove(userId: string) {
    const { s } = this.own();
    await this.queue("remove", [
      s.sessionId,
      userId,
      this.options.randomUUID(),
      s.revision,
    ]);
  }
  async command(input: Omit<CloudCommand, "commandId">) {
    const { s } = this.own();
    const commandId = this.options.randomUUID();
    await this.queue(
      "command",
      [s.sessionId, commandId, { ...copy(input), commandId }],
      input.target.kind === "execution" &&
        (!input.target.athleteId || input.target.athleteId === this.account),
    );
  }
  async delegation(allowed: boolean) {
    const { s } = this.own();
    await this.queue("delegation", [
      s.sessionId,
      this.options.randomUUID(),
      allowed,
    ]);
  }
  private async setConsent(
    kind: "numbers" | "previous",
    recipientIds: string[],
  ) {
    const { s, p } = this.own();
    const key = kind === "numbers" ? "numbersConsent" : "previousConsent";
    const current = p[key];
    const acknowledged = this.load()?.own?.participants.find(
      (p) => p.userId === this.account,
    )?.[key];
    if (!current) throw new Error("cloud-invalid-response");
    await this.queue("consent", [
      s.sessionId,
      this.options.randomUUID(),
      kind,
      {
        expectedVersion: Math.max(
          current.version,
          acknowledged?.version ?? 0,
          ...this.load()!
            .pending.filter(
              (action) =>
                action.method === "consent" && action.args[2] === kind,
            )
            .map(
              (action) =>
                (action.args[3] as { expectedVersion: number })
                  .expectedVersion + 1,
            ),
        ),
        recipientIds: copy(recipientIds),
      },
    ]);
  }
  numbersConsent(recipientIds: string[]) {
    return this.setConsent("numbers", recipientIds);
  }
  previousConsent(recipientIds: string[]) {
    return this.setConsent("previous", recipientIds);
  }
  async previous(ownerId: string) {
    const context = this.context(),
      { s } = this.own();
    const owner = s.participants.find((p) => p.userId === ownerId);
    if (!owner?.previousValuesAvailable)
      throw new Error("cloud-previous-forbidden");
    const result = unwrap(
      await this.options.api.previous(s.sessionId, ownerId),
    );
    this.guard(context);
    const current = this.state.snapshot?.participants.find(
      (p) => p.userId === ownerId,
    );
    if (
      !current?.previousValuesAvailable ||
      this.state.snapshot?.revision !== s.revision ||
      result.sessionId !== s.sessionId ||
      result.ownerId !== ownerId ||
      result.planVersion !== s.planVersion ||
      result.ownRevision !== owner.ownRevision
    )
      throw new Error("cloud-previous-stale");
    this.publish({ previous: { ...this.state.previous, [ownerId]: result } });
  }
  /**
   * Rejects with `cloud-visibility-refused` when the server refused it for
   * good (the action is dropped, as consent is); any other rejection leaves
   * it queued for reconnect (PER-60).
   */
  async visibility(audience: "private" | "friends", expiresAt: string) {
    const { s } = this.own();
    await this.queue("visibility", [
      s.sessionId,
      this.options.randomUUID(),
      { audience, expiresAt },
    ]);
  }
  async friends(cursor?: string) {
    const context = this.context();
    const result = await this.options.api.friends(cursor);
    this.guard(context);
    return result;
  }
  async preview(selector: { inviteToken?: string; code?: string }) {
    const context = this.context();
    const result = await this.options.api.preview(selector);
    this.guard(context);
    return result;
  }
  async prepareReview() {
    return this.buildReview();
  }
  private buildReview() {
    const { s, p } = this.own();
    const stored = this.load()!;
    let execution = p.execution;
    if (!execution) throw new Error("cloud-invalid-response");
    const omissions: string[] = [];
    let retainedLocalChanges = false;
    if (stored.personal) {
      try {
        execution = cloudProjection(
          { ...stored.personal, status: "in_progress" },
          s.plan,
          copy(stored.mapping),
          this.options.randomUUID,
        );
      } catch {
        retainedLocalChanges = true;
        execution =
          stored.desired && stored.desiredPlanHash === requestHash(s.plan)
            ? stored.desired
            : p.execution!;
        omissions.push(
          "Only the last supported own sets shown here will be saved. Unsupported exercise, RPE, cardio or plan changes remain in your full personal draft on this device.",
        );
      }
    }
    if (stored.personal) {
      const p = stored.personal;
      if (
        p.notes ||
        p.locationName ||
        p.activityEnvironment ||
        p.exercises.some((e) => e.notes)
      )
        omissions.push("Notes and location remain on this device.");
      if (
        p.exercises.some((e) =>
          e.sets.some((set) => set.weightKg === null || set.reps === null),
        )
      )
        omissions.push("Incomplete sets remain on this device.");
    }
    return {
      plan: copy(s.plan),
      execution: copy(execution),
      token: this.reviewToken(),
      omissions,
      retainedLocalChanges,
    };
  }
  reviewToken() {
    const { s } = this.own();
    return requestHash({
      snapshot: s,
      personal: this.load()?.personal,
      pending: this.load()?.pending,
    });
  }
  private checkReview(token: string) {
    if (token !== this.reviewToken()) throw new Error("cloud-review-stale");
  }
  private requireAcknowledged(retainedLocalChanges: boolean) {
    const { s, p } = this.own();
    const stored = this.load()!;
    if (
      stored.pending.length ||
      (stored.error && !retainedLocalChanges) ||
      !p.execution
    )
      throw new Error("cloud-unsaved-work");
    if (
      stored.personal &&
      cloudOperations(
        p.execution,
        retainedLocalChanges
          ? stored.desired && stored.desiredPlanHash === requestHash(s.plan)
            ? stored.desired
            : p.execution
          : cloudProjection(
              stored.personal,
              s.plan,
              copy(stored.mapping),
              this.options.randomUUID,
            ),
      ).length
    )
      throw new Error("cloud-unsaved-work");
  }
  private async finishOwn(leave: boolean, token: string) {
    this.checkReview(token);
    const { s, p } = this.own();
    const reviewed = this.buildReview();
    if (this.load()?.projectionConflict) {
      await this.commitConflictReview(reviewed, "finish", leave);
      return;
    }
    this.requireAcknowledged(reviewed.retainedLocalChanges);
    await this.queue(
      "finish",
      [s.sessionId, this.options.randomUUID(), p.ownRevision, leave],
      false,
      reviewed.retainedLocalChanges,
    );
  }
  finish(token: string) {
    return this.finishOwn(false, token);
  }
  leave(token: string) {
    return this.finishOwn(true, token);
  }
  async close(mode: "finish_all" | "save_own", token: string) {
    this.checkReview(token);
    const { s, p } = this.own();
    const reviewed = this.buildReview();
    if (this.load()?.projectionConflict) {
      await this.commitConflictReview(reviewed, "close", mode);
      return;
    }
    this.requireAcknowledged(reviewed.retainedLocalChanges);
    await this.queue(
      "close",
      [
        s.sessionId,
        this.options.randomUUID(),
        {
          mode,
          expectedRevision: s.revision,
          expectedOwnRevision: p.ownRevision,
        },
      ],
      false,
      reviewed.retainedLocalChanges,
    );
  }
  async stopSharing() {
    const { s } = this.own();
    if (!this.options.api.stopSharing)
      throw new Error("stop-sharing-unavailable");
    await this.queue("stopSharing", [s.sessionId, this.options.randomUUID()]);
  }
  private async commitConflictReview(
    reviewed: ReturnType<TogetherCloudController["buildReview"]>,
    method: "finish" | "close",
    choice: boolean | "finish_all" | "save_own",
  ) {
    await this.refreshConflictAuthority(reviewed.token);
    const { s, p } = this.own(),
      stored = this.load()!;
    if (stored.pending.length || this.draining || !p.execution)
      throw new Error("cloud-unsaved-work");
    const operations = cloudOperations(p.execution, reviewed.execution);
    let revision = p.ownRevision;
    for (const operation of operations) {
      const commandId = this.options.randomUUID();
      stored.pending.push({
        method: "command",
        own: true,
        args: [
          s.sessionId,
          commandId,
          {
            commandId,
            expectedVersion: revision++,
            target: { kind: "execution", athleteId: this.account },
            operation,
          },
        ],
      });
    }
    stored.pending.push({
      method,
      args:
        method === "finish"
          ? [s.sessionId, this.options.randomUUID(), revision, choice]
          : [
              s.sessionId,
              this.options.randomUUID(),
              {
                mode: choice,
                expectedRevision: s.revision + operations.length,
                expectedOwnRevision: revision,
              },
            ],
    });
    stored.projectionConflict = false;
    stored.error = undefined;
    stored.retainedLocalChanges = reviewed.retainedLocalChanges;
    stored.desired = copy(reviewed.execution);
    stored.desiredPlanHash = requestHash(s.plan);
    this.persist(stored);
    await this.drain();
  }
  private async refreshConflictAuthority(token: string) {
    const context = this.context();
    // A poll already in flight can predate the conflict; do not reuse it as
    // proof that this explicit commit has refreshed its authority.
    if (this.refreshing) {
      await this.refreshing;
      this.guard(context);
    }
    await this.refresh();
    this.guard(context);
    // A changed authority must be shown again before any reviewed writes.
    this.checkReview(token);
  }
  async reviewOwn(execution: CloudExecution, token: string) {
    this.checkReview(token);
    if (this.load()?.projectionConflict)
      await this.refreshConflictAuthority(token);
    const { s, p } = this.own();
    if (s.sharingActive) throw new Error("cloud-sharing-active");
    const reviewed = await this.prepareReview();
    this.checkReview(token);
    if (requestHash(execution) !== requestHash(reviewed.execution))
      throw new Error("cloud-review-stale");
    const stored = this.load()!;
    stored.pending = [];
    if (!reviewed.retainedLocalChanges) stored.error = undefined;
    stored.retainedLocalChanges = reviewed.retainedLocalChanges;
    stored.projectionConflict = false;
    stored.desired = copy(execution);
    stored.desiredPlanHash = requestHash(s.plan);
    if (this.draining) throw new Error("cloud-request-in-flight");
    if (p.status === "active") {
      let revision = p.ownRevision;
      for (const operation of cloudOperations(p.execution!, execution)) {
        const commandId = this.options.randomUUID();
        stored.pending.push({
          method: "command",
          args: [
            s.sessionId,
            commandId,
            {
              commandId,
              expectedVersion: revision++,
              target: { kind: "execution", athleteId: this.account },
              operation,
            },
          ],
          own: true,
        });
      }
      stored.pending.push({
        method: "finish",
        args: [s.sessionId, this.options.randomUUID(), revision, false],
      });
      this.persist(stored);
      await this.drain();
      return;
    }
    if (p.status === "finalizing") throw new Error("cloud-finalizing");
    this.persist(stored);
    await this.queue("review", [
      s.sessionId,
      this.options.randomUUID(),
      { expectedOwnRevision: p.ownRevision, execution: copy(execution) },
    ]);
  }
}
