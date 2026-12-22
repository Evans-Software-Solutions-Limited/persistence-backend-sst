import { TogetherWorkoutCheckpoint } from "./workoutCheckpoint";
import { TogetherSharedSession } from "./sharedSession";
import type {
  TogetherSharedPort,
  TogetherSharedExerciseDefinition,
  TogetherSharedSnapshot,
  TogetherSharingConsent,
} from "../../domain/ports/togetherShared.port";
import type { TogetherRecoveryApi } from "../../domain/ports/togetherOfflineApi.port";
import { encode64 } from "./security/encoding";
import {
  TogetherLobbyBrowser,
  friendsHint,
  signSummary,
  type DiscoveredSummary,
} from "./lobbyDiscovery";
import type {
  TogetherHostDetails,
  TogetherLobbyAudience,
  TogetherLobbyPort,
  TogetherLobbySnapshot,
  TogetherTransport,
  TogetherRadioStart,
} from "../../domain/ports/togetherLobby.port";
import { newSessionCode, normaliseSessionCode } from "./planDetails";
import type {
  ReadyIdentity,
  TogetherProvisioningPort,
} from "../../domain/ports/togetherProvisioning.port";
import type { TogetherLanNative } from "../../../modules/together-lan";
import type { TogetherLobbyNative } from "./nearbyPermissions";
import {
  TogetherJournal,
  type TogetherJournalDatabase,
} from "../storage/togetherJournal";
import { TogetherLocalStore, type HostPin } from "./localStore";
import type { TogetherSdkError, TogetherSdkErrors } from "./sdkErrors";
import { TogetherLocalLobby, type LocalJoinRequest } from "./localLobby";
import { TogetherLanSession, type LanSessionEvent } from "./lanSession";
import { LocalSecureChannel } from "./security/channel";
import {
  requestHash,
  signPayload,
  verifyCredential,
  verifyFriendship,
  type FriendshipEvidence,
  type JoinConsent,
  type Signed,
} from "./security/identity";
import {
  createLobbyInvitation,
  readLobbyInvitation,
  type LobbyInvitation,
} from "./lobbyInvitation";
import { togetherErrorCode, togetherErrorMessage } from "./errorCode";
import { ok } from "../../shared/errors/result";
import { FriendsHostExchange } from "./friendsDiscovery";
import type { TogetherLogSink } from "@/diagnostics/together/togetherLog";

export interface TogetherLobbyControllerOptions {
  enabled?: boolean;
  provisioning: TogetherProvisioningPort;
  native: TogetherLanNative | null;
  nearby?: TogetherLobbyNative | null;
  /**
   * Transport the "Nearby" button starts with. Defaults to Nearby when its
   * module is present, LAN otherwise. Composition passes no default: its
   * "nearby" runs the LAN module and Google Nearby together on every phone
   * (`dualTransport`), so iPhones and Android phones find each other.
   */
  defaultTransport?: TogetherTransport;
  /** Composition supplies an environment-specific database; rows are account-scoped. */
  database: TogetherJournalDatabase;
  randomBytes(length: number): Uint8Array;
  randomUUID(): string;
  now?: () => number;
  deniedPairs?: () => readonly (readonly [string, string])[];
  recovery?: TogetherRecoveryApi;
  /**
   * The account's accepted training partners (social API). Lets search find
   * a Training partners host; without it, or offline, only open hosts list.
   */
  friendIds?: (account: string) => Promise<readonly string[]>;
  /** Phase transitions, failures with their real codes and session events. */
  diagnostics?: TogetherLogSink;
  /** A Nearby/LAN failure with its stage, for error reporting (Sentry). */
  report?: (failure: TogetherFailure) => void;
  /** What the native SDKs said about recent failures, for `report`. */
  sdkErrors?: TogetherSdkErrors;
  /**
   * The account's own custom exercises among `ids`, from its library. A host
   * shares these with admitted guests (PER-60).
   */
  customExercises?: (
    ownerId: string,
    ids: readonly string[],
  ) => Record<string, TogetherSharedExerciseDefinition>;
}
export type TogetherFailureStage =
  | "discover"
  | "connect"
  | "handshake"
  | "admission"
  | "join"
  | "readmit"
  | "rejoin"
  | "host";
export interface TogetherFailure {
  mode: TogetherTransport;
  stage: TogetherFailureStage;
  code: string;
  /** The native SDKs' own errors since this attempt began, oldest first. */
  sdk?: readonly TogetherSdkError[];
}
interface Resources {
  shared?: TogetherSharedSession;
  identity: ReadyIdentity;
  lobby: TogetherLocalLobby;
  journal: TogetherJournal;
  session?: TogetherLanSession;
  request?: LocalJoinRequest;
}
/** Foreground, explicit-action coordinator. Discovery routes bytes only after a signed pin. */
/** Time to find the host after a join starts; BLE scanning can take well over 10 s (PER-64). */
export const SEARCH_DEADLINE_MS = 30_000;
/** Pause before a host that could not be connected is tried again, while the search deadline runs (PER-249). */
export const CONNECT_RETRY_MS = 2_000;
/**
 * Pause between searches for a host this athlete is already in a session
 * with. Its phone going to the background or locking closes the link and
 * withdraws the advert until it is opened again, which can take far longer
 * than one search (the 9 Dec drop, PER-249).
 */
export const REJOIN_RETRY_MS = 5_000;
/** How long the search that found a picked session keeps its connection while the athlete reads the join card. */
export const SELECTED_DEADLINE_MS = 60_000;
/** Join a session searches on open and stops by itself after this long, keeping what it found (PER-60). */
export const BROWSE_DEADLINE_MS = 30_000;
export class TogetherLobbyController implements TogetherLobbyPort {
  readonly workout: TogetherWorkoutCheckpoint;
  /** `defaultTransport` when installed; else Nearby when present, LAN otherwise. */
  private transport: TogetherTransport;
  get transports(): readonly TogetherTransport[] {
    return ["lan", ...(this.options.nearby ? ["nearby" as const] : [])];
  }
  /**
   * A scanned link may name a transport this phone lacks (a build without the
   * Nearby module). LAN is the silent fallback rather than a dead end; only a
   * change outside idle is refused.
   */
  selectTransport(transport: TogetherTransport) {
    if (this.snapshot.phase !== "idle")
      throw new Error("transport-unavailable");
    this.transport = this.transports.includes(transport) ? transport : "lan";
    this.log("transport", { requested: transport, selected: this.transport });
    this.publish({ transport: this.transport });
  }
  private native(): TogetherLobbyNative | null {
    return this.transport === "nearby"
      ? (this.options.nearby ?? null)
      : this.options.native;
  }
  readonly shared: TogetherSharedPort = {
    getSnapshot: () => this.resources?.shared?.getSnapshot() ?? EMPTY_SHARED,
    subscribe: (listener) => this.subscribe(listener),
    setOwnPlan: (plan) => this.sharedEngine().setOwnPlan(plan),
    publishOwnActivity: () => this.sharedEngine().publishOwnActivity(),
    publishPlan: (plan) => this.sharedEngine().publishPlan(plan),
    publishProfile: (name) => this.sharedEngine().publishProfile(name),
    setConsent: async (recipient, consent) => {
      await this.sharedEngine().setConsent(recipient, consent);
      this.consents.set(recipient, consent);
    },
    publishPrevious: (recipient, rows, startedAt) =>
      this.sharedEngine().publishPrevious(recipient, rows, startedAt),
    requestDelegatedSet: (owner, operation, observedRevision) =>
      this.sharedEngine().requestDelegatedSet(
        owner,
        operation,
        observedRevision,
      ),
    consumeDelegated: (id) => this.sharedEngine().consumeDelegated(id),
    close: (mode) => this.sharedEngine().close(mode),
  };
  private sharedEngine() {
    if (!this.resources?.shared) throw new Error("sharing-unavailable");
    return this.resources.shared;
  }
  private snapshot: TogetherLobbySnapshot;
  private listeners = new Set<() => void>();
  private account: string | null = null;
  private active = true;
  private online = false;
  private disposed = false;
  /** Backgrounded with intact membership (PER-80): radios off, roster, seeds and engine kept. */
  private suspended = false;
  /** Own consent per recipient, re-issued as a fresh revision after an authenticated reconnect. */
  private readonly consents = new Map<string, TogetherSharingConsent>();
  private generation = 0;
  private resources?: Resources;
  private selected?: LobbyInvitation;
  /**
   * A session from an invitation has had no search, so Join is the athlete's
   * first radio start for it. One a search found has: a late join only
   * repeats that start.
   */
  private joinStart: TogetherRadioStart = "automatic";
  /** The friendship proof that found a selected Training partners host; Join reuses it. */
  private selectedFriendship?: Signed<FriendshipEvidence>;
  /** What this host advertises besides the workout name (PER-60). */
  private hostDetails?: TogetherHostDetails & { code: string };
  private browser?: TogetherLobbyBrowser;
  private discovered = new Map<string, DiscoveredSummary>();
  private identity?: ReadyIdentity;
  private nativeQueue: Promise<void> = Promise.resolve();
  private timer?: ReturnType<typeof setTimeout>;
  private browseTimer?: ReturnType<typeof setTimeout>;
  /** After the radio stops, drops listed rows as their summaries expire (PER-60). */
  private pruneTimer?: ReturnType<typeof setInterval>;
  private expiry?: ReturnType<typeof setTimeout>;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private connectRetry?: ReturnType<typeof setTimeout>;
  /** This guest's search for its host: past its deadline a failure is final. */
  private search: { expired: boolean; failure?: unknown } = { expired: true };
  constructor(private readonly options: TogetherLobbyControllerOptions) {
    this.workout = new TogetherWorkoutCheckpoint(
      options.database,
      () => this.account,
      () => {
        const resources = this.resources;
        if (
          !this.allowed() ||
          !resources?.session ||
          resources.identity.credential.payload.expiresAt <= this.now()
        )
          return;
        const member = resources.lobby.store
          .current(resources.lobby.pin.sessionId)
          ?.payload.members.find(
            (m) =>
              requestHash(m.credential) ===
              requestHash(resources.identity.credential),
          );
        if (!member) return;
        const shared = resources.shared?.getSnapshot();
        if (
          shared?.closures.some(
            (c) =>
              c.userId === this.account ||
              c.userId === resources.lobby.pin.hostUserId,
          )
        )
          return;
        return {
          sessionId: resources.lobby.pin.sessionId,
          executionId: member.consent.payload.executionId,
          credential: resources.identity.credential,
          ...(shared?.exerciseShare
            ? { exerciseShare: shared.exerciseShare }
            : {}),
          seed: resources.identity.seed,
          sharing:
            this.snapshot.phase === "reconnecting" ||
            this.snapshot.phase === "searching"
              ? "reconnecting"
              : "active",
          send: async (command) => {
            if (!this.allowed() || this.resources !== resources) return;
            const draft = this.workout.getActive(
              resources.lobby.store.accountId,
            );
            const plan = draft && this.workout.getPlan(draft.userId, draft.id);
            if (plan) resources.shared?.setOwnPlan(plan);
            await resources.session!.sendOwn(command);
          },
        };
      },
      options.randomUUID,
      options.recovery
        ? {
            api: options.recovery,
            now: options.now,
            sign: async (credential, commands) => {
              const result = await options.provisioning.signRecovery?.(
                credential,
                commands,
              );
              if (!result?.ok)
                throw new Error(result?.error.code ?? "key-unavailable");
              return result.value;
            },
          }
        : undefined,
    );
    this.transport =
      options.defaultTransport &&
      this.transports.includes(options.defaultTransport)
        ? options.defaultTransport
        : options.nearby
          ? "nearby"
          : "lan";
    this.snapshot = {
      phase: options.enabled ? "idle" : "disabled",
      transport: this.transport,
      members: [],
      pending: [],
    };
  }
  getSnapshot = (): TogetherLobbySnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private log(message: string, data?: Record<string, unknown>) {
    this.options.diagnostics?.record("lobby", message, data);
  }
  /** Where in the journey a failure happened, read before the failure is published. */
  private stage(code: string): TogetherFailureStage {
    if (code === "session-left") return "rejoin";
    if (/handshake|authentication|channel_failed|protocol_failed/i.test(code))
      return "handshake";
    switch (this.snapshot.phase) {
      case "browsing":
        return "discover";
      case "searching":
        // Found, but no connection to it ever opened.
        return this.search.failure ? "connect" : "discover";
      case "connecting":
        return "connect";
      case "pending-approval":
        return "admission";
      case "joined":
      case "reconnecting":
        return "readmit";
      case "hosting":
        return "host";
      default:
        return this.snapshot.role === "host" ? "host" : "join";
    }
  }
  private report(code: string) {
    const sdk = this.options.sdkErrors?.recent() ?? [];
    try {
      this.options.report?.({
        mode: this.transport,
        stage: this.stage(code),
        code,
        ...(sdk.length ? { sdk } : {}),
      });
    } catch {
      /* Reporting can never break the lobby. */
    }
  }
  private publish(change: Partial<TogetherLobbySnapshot>) {
    const previous = this.snapshot;
    this.snapshot = {
      ...this.snapshot,
      ...change,
      sessionId: this.resources?.lobby.pin.sessionId,
    };
    if (
      previous.phase !== this.snapshot.phase ||
      previous.error !== this.snapshot.error
    )
      this.log(`phase ${this.snapshot.phase}`, {
        error: this.snapshot.error,
        role: this.snapshot.role,
        transport: this.snapshot.transport,
        audience: this.snapshot.audience,
      });
    this.workout.changed();
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        /* UI cannot prevent teardown. */
      }
    }
  }
  private now() {
    return this.options.now?.() ?? Date.now();
  }
  private current(generation: number) {
    return generation === this.generation && !this.disposed && this.active;
  }
  private enqueue(action: () => Promise<void>) {
    const next = this.nativeQueue.then(action);
    this.nativeQueue = next.catch(() => {});
    return next;
  }
  private allowed() {
    return (
      !!this.options.enabled && !!this.account && this.active && !this.disposed
    );
  }
  invalidateAuthorization(code: string): void {
    if (this.options.enabled && this.account)
      this.failure(new Error(code), this.generation);
  }
  setOnline(online: boolean): void {
    this.online = online;
  }
  setAccount(userId: string | null): void {
    if (this.account === userId) return;
    this.account = userId;
    void this.cancel();
  }
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (!active) {
      if (this.admitted()) void this.suspend();
      else void this.cancel();
    } else if (this.suspended) void this.resume();
  }
  /** Own account is in the durable roster, so membership must survive a background transition. */
  private admitted(): boolean {
    const resources = this.resources;
    if (!resources || !this.account) return false;
    try {
      return !!resources.lobby.store
        .current(resources.lobby.pin.sessionId)
        ?.payload.members.some(
          (member) => member.credential.payload.userId === this.account,
        );
    } catch {
      return false;
    }
  }
  /**
   * Background: stop discovery and transport but keep the signed roster, the
   * local store open, the signing seed and the shared engine. Peer links drop,
   * so peers' private caches are purged by `suspendPeer` and every owner
   * re-issues its grants after the authenticated reconnect (D15 fresh-grant rule).
   */
  private async suspend(): Promise<void> {
    const resources = this.resources;
    if (!resources || this.suspended) return;
    const generation = ++this.generation;
    this.options.nearby?.abandonStart?.();
    this.clearTimers();
    const browser = this.browser;
    this.browser = undefined;
    this.discovered.clear();
    this.suspended = true;
    this.publish({
      phase: "reconnecting",
      error: undefined,
      pending: [],
      discovered: undefined,
    });
    await this.enqueue(async () => {
      await browser?.stop();
      await resources.session?.stop();
    }).catch(() => {
      if (this.generation === generation)
        this.publish({ error: "stop-failed" });
    });
  }
  /** Foreground after suspend: a fresh authenticated transport over the same roster and consent. */
  private async resume(): Promise<void> {
    this.suspended = false;
    const resources = this.resources;
    if (!resources || !this.allowed()) return;
    const generation = ++this.generation;
    this.publish({ phase: "reconnecting", error: undefined });
    await this.restart(resources, generation);
  }
  private async restart(resources: Resources, generation: number) {
    try {
      await this.enqueue(async () => {
        await resources.session?.stop();
      });
      if (!this.current(generation)) return;
      await this.start(resources, generation, "automatic");
      if (this.current(generation) && resources.lobby.isHost) {
        this.publish({ phase: "hosting", error: undefined });
        this.roster();
      }
    } catch (error) {
      this.recoverable(error, generation);
    }
  }
  /**
   * A transport failure while membership is intact leaves the lobby
   * reconnectable instead of retiring the roster; protocol and authorization
   * failures remain terminal.
   */
  private recoverable(error: unknown, generation: number) {
    if (!this.current(generation)) return;
    const code = togetherErrorCode(error);
    this.log("recoverable", {
      code,
      message: togetherErrorMessage(error),
      phase: this.snapshot.phase,
    });
    const resources = this.resources;
    if (!resources || !this.admitted() || TERMINAL.has(code))
      return this.failure(error, generation);
    this.report(code);
    this.clearTimers();
    this.publish({ phase: "reconnecting", error: code });
    void this.enqueue(async () => {
      await resources.session?.stop();
    }).catch(() => {});
    // The athletes are still in the session: keep looking for each other
    // while this app is open, not for one search only.
    const shared = resources.shared?.getSnapshot();
    if (
      shared?.closures.some((c) => c.userId === resources.lobby.pin.hostUserId)
    )
      return;
    this.rejoinAfter(REJOIN_RETRY_MS, resources, generation);
  }
  private rejoinAfter(ms: number, resources: Resources, generation: number) {
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      if (
        this.current(generation) &&
        this.resources === resources &&
        this.snapshot.phase === "reconnecting"
      )
        void this.reconnect();
    }, ms);
  }
  /** Re-issue this owner's current grants to reconnected members as fresh revisions. */
  private async regrant(
    resources: Resources,
    generation: number,
    recipientId?: string,
  ) {
    const shared = resources.shared;
    if (!shared) return;
    const members = new Set(this.snapshot.members.map((m) => m.userId));
    for (const [recipient, consent] of this.consents) {
      if (!members.has(recipient) || (recipientId && recipient !== recipientId))
        continue;
      if (!consent.numbers && !consent.prev && !consent.logging) continue;
      try {
        if (this.current(generation) && this.resources === resources)
          await shared.setConsent(recipient, consent);
      } catch {
        if (this.current(generation)) this.publish({ error: "regrant-failed" });
      }
    }
  }
  private clearTimers() {
    clearTimeout(this.timer);
    clearTimeout(this.browseTimer);
    clearInterval(this.pruneTimer);
    clearTimeout(this.expiry);
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    clearTimeout(this.connectRetry);
  }
  async cancel(): Promise<void> {
    const cancelledGeneration = ++this.generation;
    this.options.nearby?.abandonStart?.();
    this.clearTimers();
    this.suspended = false;
    this.consents.clear();
    const resources = this.resources;
    this.resources = undefined;
    const browser = this.browser;
    this.browser = undefined;
    this.discovered.clear();
    this.selected = undefined;
    this.selectedFriendship = undefined;
    this.identity?.seed.fill(0);
    this.identity = undefined;
    resources?.identity.seed.fill(0);
    resources?.shared?.dispose();
    resources?.lobby.dispose();
    this.snapshot = {
      phase: this.options.enabled ? "idle" : "disabled",
      transport: this.transport,
      members: [],
      pending: [],
    };
    this.publish({});
    // Closing is durable, but owner journal data is deliberately retained.
    try {
      if (resources) {
        const { store, pin } = resources.lobby;
        // A failed discovery is retryable; terminal closure starts at own admission.
        if (
          store
            .current(pin.sessionId)
            ?.payload.members.some(
              (member) => member.credential.payload.userId === store.accountId,
            )
        )
          store.close(pin.sessionId);
      }
    } catch {
      this.publish({ phase: "unavailable", error: "storage" });
    }
    await this.enqueue(async () => {
      await browser?.stop();
      await resources?.session?.stop();
    }).catch(() => {
      if (this.generation === cancelledGeneration)
        this.publish({ phase: "unavailable", error: "stop-failed" });
    });
  }
  async dispose(): Promise<void> {
    this.disposed = true;
    await this.cancel();
    this.listeners.clear();
  }
  private async prepare(
    generation: number,
  ): Promise<ReadyIdentity | undefined> {
    const result = await this.options.provisioning.prepare({
      online: this.online,
    });
    if (!result.ok) {
      if (this.current(generation))
        this.publish({ phase: "unavailable", error: result.error.code });
      return;
    }
    if (!this.current(generation)) {
      result.value.seed.fill(0);
      return;
    }
    if (result.value.credential.payload.userId !== this.account) {
      result.value.seed.fill(0);
      this.publish({ phase: "unavailable", error: "signed-out" });
      return;
    }
    this.identity = result.value;
    return result.value;
  }
  private async begin(): Promise<number | undefined> {
    const cleanup = this.cancel();
    const generation = this.generation;
    await cleanup;
    if (!this.allowed() || !this.current(generation)) return;
    this.options.sdkErrors?.clear();
    this.publish({ phase: "preparing", error: undefined });
    return generation;
  }
  async host(
    workoutName: string,
    audience: TogetherLobbyAudience = "invite-only",
    details?: TogetherHostDetails,
  ): Promise<void> {
    const generation = await this.begin();
    if (generation === undefined) return;
    try {
      const identity = await this.prepare(generation);
      if (!identity) return;
      this.hostDetails = {
        startedAt: details?.startedAt ?? this.now(),
        plan: details?.plan ?? [],
        code: newSessionCode(this.options.randomBytes),
      };
      const pin = {
        sessionId: this.options.randomUUID(),
        hostUserId: identity.credential.payload.userId,
        hostDeviceId: identity.deviceId,
      };
      const invitationToken =
        audience === "invite-only"
          ? encode64(this.options.randomBytes(32), true)
          : undefined;
      const invitation = createLobbyInvitation(
        pin,
        workoutName,
        identity.credential,
        identity.seed,
        { audience, ...(invitationToken ? { invitationToken } : {}) },
        this.hostDetails,
      );
      const resources = this.createResources(
        pin,
        identity,
        audience,
        invitationToken,
      );
      resources.lobby.start(this.consent(pin, identity));
      this.publish({
        role: "host",
        audience,
        invitation,
        invitationCode: this.hostDetails.code,
        selection: {
          hostUserId: pin.hostUserId,
          workoutName: workoutName.trim(),
          startedAt: this.hostDetails.startedAt,
          plan: this.hostDetails.plan,
        },
      });
      await this.start(resources, generation, "person");
      if (this.current(generation)) {
        this.publish({ phase: "hosting" });
        this.roster();
      }
    } catch (error) {
      this.failure(error, generation);
    }
  }
  private deniedHost(hostUserId: string) {
    const pairs = [
      ...(this.options.deniedPairs?.() ?? []),
      ...(this.options.provisioning.deniedPairs?.([
        this.account!,
        hostUserId,
      ]) ?? []),
    ];
    return (
      hostUserId === this.account ||
      pairs.some(
        ([a, b]) =>
          (a === this.account && b === hostUserId) ||
          (b === this.account && a === hostUserId),
      )
    );
  }
  async browse(start: TogetherRadioStart = "person"): Promise<void> {
    const generation = await this.begin();
    if (generation === undefined) return;
    try {
      const identity = await this.prepare(generation);
      if (!identity) return;
      const native = this.native();
      if (!native)
        throw new Error("Together requires a compatible native build");
      const account = this.account!;
      const friendIds = this.options.friendIds;
      const browser = new TogetherLobbyBrowser({
        native,
        trustedKeys: identity.trustedKeys,
        randomBytes: this.options.randomBytes,
        now: () => this.now(),
        ...(friendIds
          ? {
              friends: {
                ids: () => friendIds(account),
                proof: async (friendId) => {
                  if (!this.current(generation) || this.deniedHost(friendId))
                    return null;
                  const result = await this.options.provisioning.friendship(
                    friendId,
                    { online: this.online },
                  );
                  return result.ok ? result.value : null;
                },
              },
            }
          : {}),
        onChange: (summaries) => {
          if (!this.current(generation)) return;
          this.discovered.clear();
          for (const summary of summaries)
            if (!this.deniedHost(summary.hostUserId))
              this.discovered.set(summary.sessionId, summary);
          // Once a session is picked its card no longer depends on the search.
          if (this.snapshot.phase === "browsing")
            this.publish({ discovered: this.discoveredRows() });
        },
        onUnreachable: () => {
          if (this.current(generation)) this.report("unreachable-host");
        },
        onError: (code) => {
          if (this.snapshot.phase === "browsing")
            this.failure(new Error(code), generation);
          // Picked already: the join searches again by itself.
          else if (this.browser === browser) this.stopBrowser(browser);
        },
      });
      this.browser = browser;
      this.publish({
        phase: "browsing",
        role: "guest",
        discovered: [],
        searching: true,
      });
      this.watchExpiry(identity, Infinity, generation);
      await this.enqueue(async () => {
        if (this.current(generation)) await browser.start(start);
      });
      if (!this.current(generation) || this.browser !== browser) return;
      // The radio stops by itself; verified results stay listed while their
      // summaries are fresh and drop off as they expire, so the list never
      // offers a session that can no longer be joined.
      this.browseTimer = setTimeout(() => {
        if (!this.current(generation) || this.browser !== browser) return;
        this.browser = undefined;
        this.log("browse deadline", { found: this.discovered.size });
        this.publish({ searching: false });
        void this.enqueue(() => browser.stop()).catch(() => {});
        clearInterval(this.pruneTimer);
        this.pruneTimer = setInterval(() => {
          if (!this.current(generation)) {
            clearInterval(this.pruneTimer);
            return;
          }
          const now = this.now();
          let changed = false;
          for (const [sessionId, summary] of this.discovered)
            if (summary.expiresAt <= now) {
              this.discovered.delete(sessionId);
              changed = true;
            }
          if (changed) this.publish({ discovered: this.discoveredRows() });
          if (!this.discovered.size) clearInterval(this.pruneTimer);
        }, 1000);
      }, BROWSE_DEADLINE_MS);
    } catch (error) {
      this.failure(error, generation);
    }
  }
  private stopBrowser(browser: TogetherLobbyBrowser) {
    this.browser = undefined;
    void this.enqueue(() => browser.stop()).catch(() => {});
  }
  private discoveredRows() {
    return [...this.discovered.values()].map(
      ({
        sessionId,
        hostUserId,
        workoutName,
        memberCount,
        startedAt,
        plan,
        code,
      }) => ({
        sessionId,
        hostUserId,
        workoutName,
        memberCount,
        ...(startedAt !== undefined ? { startedAt } : {}),
        ...(plan ? { plan } : {}),
        ...(code ? { code } : {}),
      }),
    );
  }
  async selectDiscovered(sessionId: string): Promise<void> {
    const summary = this.discovered.get(sessionId);
    if (
      !this.allowed() ||
      this.snapshot.phase !== "browsing" ||
      !summary ||
      !this.identity
    )
      return;
    const generation = this.generation;
    try {
      if (summary.expiresAt <= this.now()) throw new Error("discovery-expired");
      if (this.deniedHost(summary.hostUserId))
        throw new Error("host-unavailable");
      verifyCredential(
        summary.credential,
        this.identity.trustedKeys,
        this.now(),
      );
      // The search keeps this host's connection for the join (PER-249).
      const browser = this.browser;
      if (browser) {
        browser.select(sessionId);
        clearTimeout(this.browseTimer);
        this.browseTimer = setTimeout(() => {
          if (this.current(generation) && this.browser === browser)
            this.stopBrowser(browser);
        }, SELECTED_DEADLINE_MS);
      }
      this.selected = {
        kind: "together-invitation-v2",
        audience: summary.audience,
        sessionId: summary.sessionId,
        hostUserId: summary.hostUserId,
        hostDeviceId: summary.hostDeviceId,
        credential: summary.credential,
        workoutName: summary.workoutName,
        ...(summary.startedAt !== undefined
          ? { startedAt: summary.startedAt }
          : {}),
        ...(summary.plan ? { plan: summary.plan } : {}),
        ...(summary.code ? { code: summary.code } : {}),
      };
      this.joinStart = "automatic";
      this.selectedFriendship = summary.friendship;
      this.discovered.clear();
      this.publish({
        phase: "selected",
        audience: summary.audience,
        discovered: [],
        selection: {
          hostUserId: summary.hostUserId,
          workoutName: summary.workoutName,
          ...(summary.startedAt !== undefined
            ? { startedAt: summary.startedAt }
            : {}),
          ...(summary.plan ? { plan: summary.plan } : {}),
        },
      });
      this.watchExpiry(
        this.identity,
        summary.credential.payload.expiresAt,
        generation,
      );
    } catch (error) {
      this.failure(error, generation);
    }
  }
  async selectInvite(text: string): Promise<void> {
    const generation = await this.begin();
    if (generation === undefined) return;
    try {
      const identity = await this.prepare(generation);
      if (!identity) return;
      const selected = readLobbyInvitation(
        text,
        identity.trustedKeys,
        this.now(),
      );
      if (selected.hostUserId === this.account)
        throw new Error("own-invitation");
      if (this.deniedHost(selected.hostUserId))
        throw new Error("host-unavailable");
      this.assertNotLeft(selected.sessionId);
      this.selected = selected;
      this.joinStart = "person";
      this.publish({
        phase: "selected",
        audience: selected.audience ?? "open",
        role: "guest",
        selection: {
          hostUserId: selected.hostUserId,
          workoutName: selected.workoutName,
          ...(selected.startedAt !== undefined
            ? { startedAt: selected.startedAt }
            : {}),
          ...(selected.plan ? { plan: selected.plan } : {}),
        },
      });
      this.watchExpiry(
        identity,
        selected.credential.payload.expiresAt,
        generation,
      );
    } catch (error) {
      this.failure(error, generation);
    }
  }
  /** A typed code resolves against what the search found; nothing leaves the phone (PER-60). */
  async selectCode(code: string): Promise<void> {
    const wanted = normaliseSessionCode(code);
    const hit = wanted
      ? [...this.discovered.values()].find((s) => s.code === wanted)
      : undefined;
    if (!hit) throw new Error("code-not-found");
    await this.selectDiscovered(hit.sessionId);
  }
  async join(): Promise<void> {
    if (
      !this.allowed() ||
      this.snapshot.phase !== "selected" ||
      !this.selected ||
      !this.identity
    )
      return;
    const generation = this.generation;
    const identity = this.identity,
      selected = this.selected;
    this.publish({ phase: "preparing", error: undefined });
    try {
      this.assertNotLeft(selected.sessionId);
      // Blocked since the session was picked.
      if (this.deniedHost(selected.hostUserId))
        throw new Error("host-unavailable");
      verifyCredential(selected.credential, identity.trustedKeys, this.now());
      const friendship =
        this.reusableFriendship(selected.hostUserId, identity) ??
        (await this.options.provisioning.friendship(selected.hostUserId, {
          online: this.online,
        }));
      if (!this.current(generation)) return;
      if (!friendship.ok) throw new Error(friendship.error.code);
      if (selected.audience === "friends" && !friendship.value)
        throw new Error("friendship-required");
      const resources = this.createResources(
        selected,
        identity,
        selected.audience ?? "open",
      );
      resources.request = {
        credential: identity.credential,
        consent: this.consent(selected, identity),
        ...(friendship.value ? { friendship: friendship.value } : {}),
        ...(selected.invitationToken
          ? { invitationToken: selected.invitationToken }
          : {}),
      };
      await this.start(resources, generation, this.joinStart);
    } catch (error) {
      this.failure(error, generation);
    }
  }
  /** The proof that found this partner's host in search, while it is still valid for the pair. */
  private reusableFriendship(hostUserId: string, identity: ReadyIdentity) {
    const proof = this.selectedFriendship;
    if (!proof) return;
    try {
      verifyFriendship(
        proof,
        identity.trustedKeys,
        hostUserId,
        identity.credential.payload.userId,
        this.now(),
      );
      return ok(proof);
    } catch {
      return;
    }
  }
  /**
   * Leaving is terminal for that session on this phone: the local store is
   * closed for it, and the host keeps the seat under the first consent, so a
   * second join can never be admitted. Without this the join died inside the
   * restored shared session with "Local sharing closed", which had no copy
   * ("Could not connect securely", TestFlight 31 Oct, PER-60).
   */
  private assertNotLeft(sessionId: string) {
    try {
      new TogetherLocalStore(this.options.database, this.account!).assertOpen(
        sessionId,
      );
    } catch {
      throw new Error("session-left");
    }
  }
  private consent(pin: HostPin, identity: ReadyIdentity) {
    return signPayload<JoinConsent>(
      {
        kind: "together-consent-v1",
        sessionId: pin.sessionId,
        hostUserId: pin.hostUserId,
        hostDeviceId: pin.hostDeviceId,
        userId: identity.credential.payload.userId,
        deviceId: identity.deviceId,
        executionId: this.options.randomUUID(),
        nonce: this.options.randomUUID(),
        consentVersion: "together-v1",
        consentAccepted: true,
      },
      identity.seed,
    );
  }
  private createResources(
    pin: HostPin,
    identity: ReadyIdentity,
    audience: TogetherLobbyAudience = "open",
    invitationToken?: string,
  ): Resources {
    const store = new TogetherLocalStore(this.options.database, this.account!);
    const lobby = new TogetherLocalLobby(store, {
      ...pin,
      ...identity,
      audience,
      ...(invitationToken
        ? { invitationTokenHash: requestHash(invitationToken) }
        : {}),
      invitedUserIds: [],
      deniedPairs: (users) => [
        ...(this.options.deniedPairs?.() ?? []),
        ...(this.options.provisioning.deniedPairs?.(users) ?? []),
      ],
      now: () => this.now(),
    });
    const resources: Resources = {
      identity,
      lobby,
      journal: new TogetherJournal(this.options.database, this.account!),
    };
    resources.shared = new TogetherSharedSession({
      lobby,
      seed: identity.seed,
      randomBytes: this.options.randomBytes,
      randomUUID: this.options.randomUUID,
      now: () => this.now(),
      send: async (envelope) => {
        if (this.resources !== resources || !resources.session)
          throw new Error("sharing-unavailable");
        await resources.session.sendShared(envelope);
      },
      customExercises: (ids) =>
        this.account
          ? (this.options.customExercises?.(this.account, ids) ?? {})
          : {},
    });
    let applyingDelegation = false;
    let storedShare: string | null = null;
    resources.shared.subscribe(() => {
      if (this.resources !== resources) return;
      if (!applyingDelegation && this.account) {
        applyingDelegation = true;
        try {
          const account = this.account;
          const generation = this.generation;
          const draft = this.workout.getActive(account);
          for (const intent of resources.shared!.getSnapshot().delegated) {
            try {
              if (!draft) throw new Error("workout-unavailable");
              // Give account/lifecycle observers a chance to invalidate this scope
              // before committing; consumption itself now follows the durable write.
              this.publish({});
              resources.shared!.consumeDelegated(intent.id, (accepted) => {
                if (
                  this.account !== account ||
                  this.resources !== resources ||
                  !this.current(generation)
                )
                  throw new Error("workout-unavailable");
                this.workout.applyOwnOperation(
                  account,
                  draft.id,
                  accepted.expectedVersion,
                  accepted.operation,
                );
              });
            } catch {
              if (
                this.account === account &&
                this.resources === resources &&
                this.current(generation)
              )
                this.publish({ error: "delegation-conflict" });
            }
          }
        } finally {
          applyingDelegation = false;
        }
      }
      // A share from the host goes into the guest's workout for its recovery
      // upload (PER-60); one that can't be stored yet is stored next time.
      const share = resources.shared!.exerciseShareId();
      if (this.resources === resources && this.account && share !== storedShare)
        try {
          if (this.workout.syncExerciseShare(this.account)) storedShare = share;
        } catch {
          /* Retried on the next shared change or at promotion. */
        }
      if (this.resources === resources) this.publish({});
    });
    this.resources = resources;
    return resources;
  }
  private async start(
    resources: Resources,
    generation: number,
    start: TogetherRadioStart,
  ) {
    await this.enqueue(async () => {
      if (!this.current(generation)) return;
      const session = new TogetherLanSession({
        enabled: this.options.enabled,
        native: this.native(),
        lobby: resources.lobby,
        journal: resources.journal,
        shared: resources.shared,
        channelFactory: (role) =>
          new LocalSecureChannel({
            role,
            ...resources.lobby.pin,
            ...resources.identity,
            randomBytes: this.options.randomBytes,
            now: () => this.now(),
          }),
        probeSummary: (nonce) => {
          if (!this.current(generation) || this.snapshot.audience !== "open")
            return;
          return signSummary(
            resources.lobby.pin,
            resources.identity,
            this.snapshot.selection!.workoutName,
            resources.lobby.store.current(resources.lobby.pin.sessionId)!
              .payload.members.length,
            nonce,
            this.now(),
            this.hostDetails,
          );
        },
        probeFriends: (nonce) => {
          if (!this.current(generation) || this.snapshot.audience !== "friends")
            return;
          const pin = resources.lobby.pin;
          return new FriendsHostExchange({
            hint: friendsHint(nonce, pin.hostUserId),
            nonce,
            sessionId: pin.sessionId,
            hostUserId: pin.hostUserId,
            credential: resources.identity.credential,
            seed: resources.identity.seed,
            trustedKeys: resources.identity.trustedKeys,
            randomBytes: this.options.randomBytes,
            now: () => this.now(),
            // Called only for a partner whose sealed proof verified.
            summary: (guest) => {
              if (
                !this.current(generation) ||
                this.snapshot.audience !== "friends" ||
                this.deniedHost(guest)
              )
                return;
              return signSummary(
                pin,
                resources.identity,
                this.snapshot.selection!.workoutName,
                resources.lobby.store.current(pin.sessionId)!.payload.members
                  .length,
                nonce,
                this.now(),
                this.hostDetails,
                "friends",
              );
            },
          });
        },
        onEvent: (event) => {
          if (this.current(generation))
            this.event(event, resources, generation);
        },
      });
      resources.session = session;
      this.watchExpiry(
        resources.identity,
        this.selected?.credential.payload.expiresAt ?? Infinity,
        generation,
      );
      if (resources.lobby.isHost) {
        await session.startHost(start);
        return;
      }
      const search: typeof this.search = { expired: false };
      this.search = search;
      this.publish({ phase: "searching" });
      const deadline = () => {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => {
          search.expired = true;
          // A connect still under way has its own deadline.
          if (this.snapshot.phase === "searching")
            this.recoverable(
              search.failure ?? new Error("unreachable-host"),
              generation,
            );
        }, SEARCH_DEADLINE_MS);
      };
      // A prompt the athlete is still reading is not time spent searching.
      if (start === "automatic") deadline();
      const browser = this.browser;
      if (browser) {
        await browser.whenIdle();
        // Overtaken: `cancel` holds this browser and stops it next.
        if (!this.current(generation)) return;
        this.browser = undefined;
        const handoff = browser.handOver();
        if (handoff) {
          this.log("continuing the search's discovery", {
            ready: !!handoff.peerId,
          });
          if (handoff.peerId) this.publish({ phase: "connecting" });
          await session.resume(handoff, resources.request!);
          return;
        }
        await browser.stop();
        if (!this.current(generation)) return;
      }
      await session.startDiscovery(start);
      if (start === "person" && this.current(generation) && !search.expired)
        deadline();
    });
  }
  private connectTo(
    endpointId: string,
    resources: Resources,
    generation: number,
  ) {
    this.publish({ phase: "connecting" });
    // A resuming guest commonly reaches the host before its accept is up.
    void resources
      .session!.connect(endpointId, resources.request!)
      .catch((error) => this.connectFailed(error, resources, generation));
  }
  /**
   * No transport could open a connection. The search is still running, so it
   * goes on until its deadline: a new endpoint is connected as soon as it is
   * found, and a known one is tried again after a pause (PER-249).
   */
  private connectFailed(
    error: unknown,
    resources: Resources,
    generation: number,
  ) {
    if (!this.current(generation)) return;
    // The same failure told again, by the native event after the rejection:
    // the next try is already waiting.
    if (
      !this.search.expired &&
      this.snapshot.phase === "searching" &&
      !TERMINAL.has(togetherErrorCode(error))
    )
      return;
    if (
      this.search.expired ||
      this.snapshot.phase !== "connecting" ||
      TERMINAL.has(togetherErrorCode(error))
    ) {
      this.recoverable(error, generation);
      return;
    }
    this.log("connect failed; still searching", {
      code: togetherErrorCode(error),
    });
    this.search.failure = error;
    this.publish({ phase: "searching" });
    clearTimeout(this.connectRetry);
    this.connectRetry = setTimeout(() => {
      if (!this.current(generation) || this.snapshot.phase !== "searching")
        return;
      const endpointId = resources.session?.knownEndpoint;
      if (endpointId) this.connectTo(endpointId, resources, generation);
    }, CONNECT_RETRY_MS);
  }
  private watchExpiry(
    identity: ReadyIdentity,
    hostExpiry: number,
    generation: number,
  ) {
    clearTimeout(this.expiry);
    this.expiry = setTimeout(
      () => this.failure(new Error("expired"), generation),
      Math.max(
        0,
        Math.min(identity.credential.payload.expiresAt, hostExpiry) -
          this.now(),
      ),
    );
  }
  private roster() {
    const resources = this.resources;
    if (!resources) return;
    const roster = resources.lobby.store.current(resources.lobby.pin.sessionId);
    const members =
      roster?.payload.members.map((member) => ({
        userId: member.credential.payload.userId,
        host: member.admission === "host",
      })) ?? [];
    this.publish({
      members,
      pending: this.snapshot.pending.filter(
        (p) => !members.some((m) => m.userId === p.userId),
      ),
    });
  }
  private event(
    event: LanSessionEvent,
    resources: Resources,
    generation: number,
  ) {
    if (event.type !== "receipt" && event.type !== "command")
      this.log(`session ${event.type}`, {
        peerId: "peerId" in event ? event.peerId : undefined,
        endpointId: "endpointId" in event ? event.endpointId : undefined,
        code: "code" in event ? event.code : undefined,
        phase: this.snapshot.phase,
      });
    if (event.type === "receipt") this.workout.changed();
    if (event.type === "discovered" && this.snapshot.phase === "searching") {
      clearTimeout(this.connectRetry);
      this.connectTo(event.endpointId, resources, generation);
    } else if (event.type === "authenticated") {
      clearTimeout(this.timer);
      this.search.expired = true;
    } else if (event.type === "approval-required") {
      if (resources.lobby.isHost && event.request)
        this.publish({
          pending: [
            ...this.snapshot.pending.filter((p) => p.peerId !== event.peerId),
            {
              peerId: event.peerId,
              userId: event.request.credential.payload.userId,
            },
          ],
        });
      else this.publish({ phase: "pending-approval" });
    } else if (event.type === "admitted" || event.type === "roster") {
      const wasMember = this.snapshot.members.some(
        (m) => m.userId === this.account,
      );
      this.roster();
      if (event.type === "admitted")
        void this.regrant(
          resources,
          generation,
          resources.lobby.isHost
            ? resources.session?.peerUserId(event.peerId)
            : undefined,
        );
      if (
        !resources.lobby.isHost &&
        wasMember &&
        !this.snapshot.members.some((m) => m.userId === this.account)
      ) {
        this.failure(new Error("removed-from-session"), generation);
        return;
      }
      if (
        !resources.lobby.isHost &&
        this.snapshot.members.some((m) => m.userId === this.account)
      )
        this.publish({ phase: "joined", error: undefined });
    } else if (
      event.type === "disconnected" &&
      !resources.lobby.isHost &&
      !this.search.expired
    ) {
      // Closed before the host proved itself. After an error the search is
      // already going again; a bare closure is a failed connect.
      if (this.snapshot.phase === "connecting")
        this.connectFailed(new Error("disconnected"), resources, generation);
    } else if (event.type === "disconnected") {
      const admitted = ["joined", "reconnecting"].includes(this.snapshot.phase);
      const cause = this.snapshot.error;
      this.publish({
        pending: this.snapshot.pending.filter((p) => p.peerId !== event.peerId),
      });
      if (
        !resources.lobby.isHost &&
        !["unavailable", "full"].includes(this.snapshot.phase)
      ) {
        // A host that drops a guest before admission (e.g. it refused the
        // request) leaves no other trace on the guest's phone.
        if (!admitted) this.report(cause ?? "disconnected");
        this.publish({ phase: "reconnecting", error: cause ?? "disconnected" });
        if (admitted && !this.reconnectTimer)
          this.rejoinAfter(1_000, resources, generation);
      }
    } else if (event.type === "full" || event.type === "declined") {
      if (!resources.lobby.isHost)
        this.failure(new Error(event.type), generation);
    } else if (event.type === "error") {
      if (resources.lobby.isHost && event.peerId)
        this.publish({
          pending: this.snapshot.pending.filter(
            (p) => p.peerId !== event.peerId,
          ),
        });
      else if (
        event.peerId &&
        !resources.lobby.isHost &&
        ["joined", "reconnecting"].includes(this.snapshot.phase) &&
        [
          "read_timeout",
          "read_failed",
          "write_timeout",
          "write_failed",
          "heartbeat_failed",
        ].includes(event.code)
      )
        this.publish({ error: event.code });
      else if (
        event.peerId &&
        !resources.lobby.isHost &&
        !/handshake|channel|protocol/.test(event.code)
      )
        this.connectFailed(new Error(event.code), resources, generation);
      else this.recoverable(new Error(event.code), generation);
    }
  }
  private failure(error: unknown, generation: number) {
    if (!this.current(generation)) return;
    const code = togetherErrorCode(error);
    this.report(code);
    this.log("failure", {
      code,
      message: togetherErrorMessage(error),
      phase: this.snapshot.phase,
    });
    // Invalidate handlers before stopping; keep durable logs, never keep signing seeds on failure.
    const cleanup = this.cancel();
    const failedGeneration = this.generation;
    this.publish({
      phase: code === "full" ? "full" : "unavailable",
      error: code === "CREDENTIAL_EXPIRED" ? "expired" : code,
    });
    void cleanup.then(() => {
      if (this.generation === failedGeneration) this.publish({});
    });
  }
  async removeParticipant(userId: string): Promise<void> {
    if (
      !this.allowed() ||
      !this.resources?.lobby.isHost ||
      !this.resources.session
    )
      throw new Error("host-required");
    await this.resources.session.removeParticipant(userId);
  }
  async approve(peerId: string): Promise<void> {
    const generation = this.generation;
    try {
      await this.resources?.session?.approve(peerId);
      if (this.current(generation)) this.roster();
    } catch {
      if (this.current(generation)) this.publish({ error: "approval-failed" });
    }
  }
  async decline(peerId: string): Promise<void> {
    const generation = this.generation;
    try {
      await this.resources?.session?.decline(peerId);
    } catch {
      if (this.current(generation)) this.publish({ error: "decline-failed" });
    }
  }
  async reconnect(): Promise<void> {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    const resources = this.resources;
    if (
      !this.allowed() ||
      !resources ||
      this.suspended ||
      this.snapshot.phase !== "reconnecting"
    )
      return;
    const generation = ++this.generation;
    this.publish({ phase: "reconnecting", error: undefined });
    await this.restart(resources, generation);
  }
}

/** Failure codes that end collaboration even when the roster is intact. */
const TERMINAL = new Set([
  "CREDENTIAL_EXPIRED",
  "expired",
  "removed-from-session",
  "full",
  "declined",
  "signed-out",
  "friendship-required",
  "FORBIDDEN",
  "INVALID_PROOF",
  "INVALID_ROSTER",
  "VERSION_CONFLICT",
  "Together LAN is disabled",
  "Together LAN requires a compatible native build",
]);

const EMPTY_SHARED: TogetherSharedSnapshot = {
  progress: [],
  profiles: {},
  deliveries: [],
  plan: null,
  planHash: null,
  athletes: [],
  athletePlans: {},
  previous: {},
  grants: [],
  closures: [],
  delegated: [],
  exerciseShare: null,
  exerciseDefinitions: {},
};
