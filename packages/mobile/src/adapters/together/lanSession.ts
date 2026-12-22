import type { TogetherSharedSession, SharedEnvelope } from "./sharedSession";
import { readProbe, type DiscoveryHandoff } from "./lobbyDiscovery";
import type { TogetherLanEvent } from "../../../modules/together-lan";
import type { TogetherLobbyNative } from "./nearbyPermissions";
import type { TogetherRadioStart } from "@/domain/ports/togetherLobby.port";
import { TogetherJournal } from "../storage/togetherJournal";
import { TogetherLocalLink } from "./localLink";
import { TogetherLocalLobby, type LocalJoinRequest } from "./localLobby";
import { readOwnerCommand } from "./localCommand";
import type { LocalCommand } from "./localStore";
import { LocalSecureChannel } from "./security/channel";
import { requestHash } from "./security/identity";

export type LanSessionEvent =
  | Extract<TogetherLanEvent, { type: "discovered" | "lost" }>
  | {
      type:
        | "connected"
        | "authenticated"
        | "admitted"
        | "disconnected"
        | "command"
        | "receipt"
        | "full"
        | "declined";
      peerId: string;
    }
  | { type: "roster"; peerId?: string }
  | { type: "approval-required"; peerId: string; request?: LocalJoinRequest }
  | { type: "error"; code: string; peerId?: string };
interface Connection {
  channel: LocalSecureChannel;
  link: TogetherLocalLink;
  authenticated: boolean;
  received: boolean;
  /** Probes answered on this connection; it stays open between them for a join. */
  probes: number;
  /** A Training partners hint was sent: the remaining frames belong to its exchange. */
  friends?: FriendsProbe;
  admitted: boolean;
  frames: number;
  processing: Promise<void>;
  deadline: ReturnType<typeof setTimeout>;
  heartbeat?: ReturnType<typeof setInterval>;
}
export interface LanSessionOptions {
  native: TogetherLobbyNative | null;
  lobby: TogetherLocalLobby;
  journal: TogetherJournal;
  channelFactory: (role: "host" | "guest") => LocalSecureChannel;
  enabled?: boolean;
  onEvent: (event: LanSessionEvent) => void;
  shared?: TogetherSharedSession;
  probeSummary?: (nonce: string) => string | undefined;
  /** A Training partners host's anonymous hint for a probe, and the exchange that may follow it. */
  probeFriends?: (nonce: string) => FriendsProbe | undefined;
}
/** Host side of one partners exchange (friendsDiscovery.ts). */
export interface FriendsProbe {
  hint: string;
  /** The reply, or undefined to close with nothing. */
  receive(frame: string): string | undefined;
  readonly finished: boolean;
  dispose(): void;
}

/** Foreground LAN lifecycle only. No UI mounting, account switching or cloud fallback. */
/**
 * Guest connect deadline, from `connect()` until the native `connected` event.
 * Sits above every native pre-ready deadline (30 s in all four modules) so a
 * native failure surfaces with its real code before this generic one; the
 * natives themselves sit above the Nearby SDK's 12 s BLE connect plus its
 * UKEY2 handshake and the host's accept (PER-64, 19 Oct 2026).
 */
export const CONNECT_DEADLINE_MS = 35_000;
/** From `connected` until the authenticated handshake completes; the credential exchange is a few KB, slow over BLE GATT. */
export const AUTHENTICATION_DEADLINE_MS = 20_000;
/**
 * Probes one anonymous connection may make before the host closes it. A guest
 * refreshes every 10 s, so this covers a full search and the time to read the
 * join card; after it the guest connects again.
 */
export const MAX_PROBES_PER_CONNECTION = 12;
export class TogetherLanSession {
  private mode?: "host" | "guest";
  private generation = 0;
  private subscription?: { remove(): void };
  private readonly endpoints = new Map<string, string>();
  private readonly links = new Map<string, Connection>();
  private connecting = false;
  private connectDeadline?: ReturnType<typeof setTimeout>;
  private stopping = false;
  private stopPromise?: Promise<void>;
  private request?: LocalJoinRequest;
  private readonly options: Readonly<LanSessionOptions>;
  constructor(options: LanSessionOptions) {
    if (options.journal.accountId !== options.lobby.store.accountId)
      throw new Error("Wrong journal account");
    this.options = { ...options };
  }

  private begin(mode: "host" | "guest"): TogetherLobbyNative {
    if (!this.options.enabled) throw new Error("Together LAN is disabled");
    if (!this.options.native)
      throw new Error("Together LAN requires a compatible native build");
    if (
      this.mode ||
      this.stopping ||
      (mode === "host") !== this.options.lobby.isHost
    )
      throw new Error("Wrong LAN lifecycle");
    this.mode = mode;
    const generation = ++this.generation;
    try {
      this.subscription = this.options.native.addListener(
        "onEvent",
        (event) => {
          if (generation === this.generation) this.handle(event);
        },
      );
    } catch (error) {
      this.mode = undefined;
      ++this.generation;
      throw error;
    }
    return this.options.native;
  }

  async startHost(start: TogetherRadioStart): Promise<void> {
    const native = this.begin("host");
    const generation = this.generation;
    try {
      await native.startHost(this.options.lobby.pin.sessionId, start);
    } catch (error) {
      if (generation === this.generation) await this.stop();
      throw error;
    }
  }

  async startDiscovery(start: TogetherRadioStart): Promise<void> {
    const native = this.begin("guest");
    const generation = this.generation;
    try {
      await native.startDiscovery(start);
    } catch (error) {
      if (generation === this.generation) await this.stop();
      throw error;
    }
  }

  /**
   * Continues the search that found this lobby: its discovery is still running
   * and its connection may still be open, so the join needs no second search
   * and, with the connection, no second connect (PER-249).
   */
  async resume(
    handoff: DiscoveryHandoff,
    request: LocalJoinRequest,
  ): Promise<void> {
    const sessionId = this.options.lobby.pin.sessionId;
    try {
      this.begin("guest");
      for (const endpointId of handoff.endpointIds)
        this.endpoints.set(endpointId, sessionId);
      if (handoff.peerId) {
        this.expectOwnIdentity(request);
        this.request = JSON.parse(JSON.stringify(request));
        this.connecting = true;
        this.connected({
          type: "connected",
          peerId: handoff.peerId,
          incoming: false,
        });
      } else
        for (const endpointId of handoff.endpointIds)
          this.emit({ type: "discovered", endpointId, lobbyId: sessionId });
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  /** An endpoint of this lobby that discovery still sees. */
  get knownEndpoint(): string | undefined {
    return this.endpoints.keys().next().value;
  }

  private expectOwnIdentity(request: LocalJoinRequest) {
    if (
      requestHash(request.credential) !==
      requestHash(this.options.lobby.ownCredential)
    )
      throw new Error("Wrong joining identity");
  }

  async connect(endpointId: string, request: LocalJoinRequest): Promise<void> {
    if (
      this.mode !== "guest" ||
      this.connecting ||
      this.links.size ||
      this.endpoints.get(endpointId) !== this.options.lobby.pin.sessionId
    )
      throw new Error("Unknown or busy lobby endpoint");
    this.expectOwnIdentity(request);
    const mine: LocalJoinRequest = JSON.parse(JSON.stringify(request));
    this.request = mine;
    this.connecting = true;
    this.connectDeadline = setTimeout(() => {
      this.emit({ type: "error", code: "connect_timeout" });
      void this.stop().catch(() =>
        this.emit({ type: "error", code: "stop_failed" }),
      );
    }, CONNECT_DEADLINE_MS);
    const generation = this.generation;
    try {
      await this.options.native!.connect(endpointId);
    } catch (error) {
      if (generation === this.generation) {
        // An event already told how this connect ended (it opened, or it
        // failed and may have been followed by another): that stands.
        if (!this.connecting || this.request !== mine) return;
        clearTimeout(this.connectDeadline);
        this.connecting = false;
        this.request = undefined;
      }
      throw error;
    }
  }

  /** Verified identity behind an authenticated link; undefined until the handshake completes. */
  peerUserId(peerId: string): string | undefined {
    return this.links.get(peerId)?.channel.peerCredential?.payload.userId;
  }
  pendingRequest(peerId: string): LocalJoinRequest | undefined {
    return this.links.get(peerId)?.link.pendingRequest;
  }

  async approve(peerId: string): Promise<void> {
    const connection = this.links.get(peerId);
    const request = connection?.link.pendingRequest;
    if (this.mode !== "host" || !connection || !request)
      throw new Error("No pending request");
    try {
      if (!(await connection.link.approve(request))) {
        this.emit({ type: "full", peerId });
        this.drop(peerId);
        await this.disconnect(peerId);
        return;
      }
      if (this.links.get(peerId) !== connection) return;
      await this.admitted(peerId, connection);
      if (this.links.get(peerId) === connection)
        await this.broadcastRoster(peerId);
    } catch (error) {
      this.fail(peerId, "approval_failed", connection);
      throw error;
    }
  }

  async removeParticipant(userId: string): Promise<void> {
    if (this.mode !== "host") throw new Error("Host connection required");
    const roster = this.options.lobby.removeParticipant(userId);
    try {
      this.options.shared?.rosterChanged();
    } catch {
      this.emit({ type: "error", code: "cache_purge_failed" });
    }
    await Promise.all(
      [...this.links].map(async ([peerId, connection]) => {
        if (!connection.admitted) return;
        const removed =
          connection.channel.peerCredential?.payload.userId === userId;
        try {
          await connection.link.sendRemovalRoster(roster);
        } catch {
          this.fail(peerId, "roster_failed", connection);
        } finally {
          if (removed) {
            this.drop(peerId);
            await this.disconnect(peerId);
          }
        }
      }),
    );
    this.emit({ type: "roster" });
  }

  async decline(peerId: string): Promise<void> {
    const connection = this.links.get(peerId);
    if (!connection) throw new Error("No pending request");
    await connection.link.decline();
    this.drop(peerId);
    await this.disconnect(peerId);
  }

  async sendOwn(command: LocalCommand): Promise<void> {
    const own = this.options.lobby.ownCredential;
    const payload = readOwnerCommand(command, own);
    const roster = this.options.lobby.store.current(
      this.options.lobby.pin.sessionId,
    );
    const member = roster?.payload.members.find(
      (value) => requestHash(value.credential) === requestHash(own),
    );
    if (
      !member ||
      payload.sessionId !== this.options.lobby.pin.sessionId ||
      payload.executionId !== member.consent.payload.executionId
    )
      throw new Error("Wrong owner execution");
    // Keep valid own work even offline or after credential expiry; sharing still revalidates.
    this.options.journal.append(command);
    if (this.options.shared) {
      await this.options.shared.publishProgress(command);
      return;
    }
    const connections = [...this.links].filter(([, value]) => value.admitted);
    await Promise.all(
      connections.map(async ([peerId, connection]) => {
        try {
          await connection.link.sendOwn(command);
        } catch (error) {
          this.fail(peerId, "send_failed", connection);
          throw error;
        }
      }),
    );
  }

  async sendShared(
    envelope: SharedEnvelope,
    exceptUserId?: string,
  ): Promise<void> {
    const p = envelope.payload;
    for (const [peerId, connection] of this.links) {
      const peer = connection.channel.peerCredential?.payload.userId;
      if (!connection.admitted || peer === exceptUserId) continue;
      // A guest sends to its pinned host relay; the host forwards only the intended recipient.
      if (
        this.mode === "host" &&
        p.recipientId !== "all" &&
        p.recipientId !== peer
      )
        continue;
      try {
        await connection.link.sendShared(envelope);
      } catch (error) {
        this.fail(peerId, "send_failed", connection);
        throw error;
      }
    }
  }

  private emit(event: LanSessionEvent): void {
    try {
      this.options.onEvent(event);
    } catch {
      /* UI callbacks cannot interrupt teardown. */
    }
  }

  private handle(event: TogetherLanEvent): void {
    // SDK detail belongs to the Together log, which records it before us.
    if (event.type === "log") return;
    if (event.type === "discovered") {
      if (
        this.mode !== "guest" ||
        event.lobbyId !== this.options.lobby.pin.sessionId ||
        (!this.endpoints.has(event.endpointId) && this.endpoints.size >= 64)
      )
        return;
      this.endpoints.set(event.endpointId, event.lobbyId);
      this.emit(event);
      return;
    }
    if (event.type === "lost") {
      if (this.endpoints.delete(event.endpointId)) this.emit(event);
      return;
    }
    if (event.type === "connected") {
      this.connected(event);
      return;
    }
    if (event.type === "disconnected") {
      this.drop(event.peerId);
      return;
    }
    if (event.type === "error") {
      if (event.peerId) this.fail(event.peerId, event.code);
      else {
        this.emit(event);
        void this.stop().catch(() =>
          this.emit({ type: "error", code: "stop_failed" }),
        );
      }
      return;
    }
    const connection = this.links.get(event.peerId);
    if (!connection) {
      void this.disconnect(event.peerId);
      return;
    }
    if (++connection.frames > 16) {
      this.fail(event.peerId, "frame_queue_full");
      return;
    }
    connection.processing = connection.processing
      .then(async () => {
        if (this.links.get(event.peerId) !== connection) return;
        if (
          this.mode === "host" &&
          !connection.received &&
          !connection.friends
        ) {
          const nonce = readProbe(event.frame);
          if (nonce && ++connection.probes <= MAX_PROBES_PER_CONNECTION) {
            const summary = this.options.probeSummary?.(nonce);
            const friends = summary
              ? undefined
              : this.options.probeFriends?.(nonce);
            if (friends) {
              connection.friends = friends;
              await this.options.native!.send(event.peerId, friends.hint);
              return;
            }
            if (summary) {
              await this.options.native!.send(event.peerId, summary);
              this.awaitNext(event.peerId, connection);
              return;
            }
          }
          if (nonce) {
            this.drop(event.peerId);
            await this.disconnect(event.peerId);
            return;
          }
          // A guest that found this lobby is joining over the same connection.
          connection.received = true;
          if (connection.probes) this.awaitNext(event.peerId, connection);
        }
        if (connection.friends) {
          // One partners exchange per probe; its frames never reach the secure channel.
          const friends = connection.friends;
          const reply = friends.receive(event.frame);
          if (reply) await this.options.native!.send(event.peerId, reply);
          if (reply && !friends.finished) return;
          if (reply) {
            friends.dispose();
            connection.friends = undefined;
            this.awaitNext(event.peerId, connection);
            return;
          }
          this.drop(event.peerId);
          await this.disconnect(event.peerId);
          return;
        }
        const result = await connection.link.receive(event.frame);
        if (this.links.get(event.peerId) !== connection) return;
        if (!connection.authenticated && connection.link.ready) {
          connection.authenticated = true;
          clearTimeout(connection.deadline);
          connection.deadline = setTimeout(
            () => this.fail(event.peerId, "admission_timeout"),
            60_000,
          );
          connection.heartbeat = setInterval(() => {
            void connection.link
              .heartbeat()
              .catch(() =>
                this.fail(event.peerId, "heartbeat_failed", connection),
              );
          }, 10_000);
          this.emit({ type: "authenticated", peerId: event.peerId });
          if (this.mode === "guest") await connection.link.join(this.request!);
        }
        if (result === "approval-required") {
          this.emit({
            type: "approval-required",
            peerId: event.peerId,
            request: connection.link.pendingRequest,
          });
        } else if (result === "full" || result === "declined") {
          this.emit({ type: result, peerId: event.peerId });
          this.drop(event.peerId);
          await this.disconnect(event.peerId);
        } else if (result === "roster") {
          this.emit({ type: "roster", peerId: event.peerId });
          const roster = this.options.lobby.store.current(
            this.options.lobby.pin.sessionId,
          );
          if (
            connection.admitted &&
            !roster?.payload.members.some(
              (m) =>
                m.credential.payload.userId ===
                this.options.lobby.ownCredential.payload.userId,
            )
          ) {
            this.drop(event.peerId);
            await this.disconnect(event.peerId);
            return;
          }
          await this.admitted(event.peerId, connection);
          if (
            this.links.get(event.peerId) === connection &&
            this.mode === "host"
          )
            await this.broadcastRoster(event.peerId);
        } else if (result === "command" || result === "receipt")
          this.emit({ type: result, peerId: event.peerId });
      })
      .catch(() => this.fail(event.peerId, "protocol_failed", connection))
      .finally(() => {
        connection.frames--;
      });
  }

  /** Restarts the pre-authentication deadline: after a summary, and as a join begins. */
  private awaitNext(peerId: string, connection: Connection): void {
    if (this.links.get(peerId) !== connection) return;
    clearTimeout(connection.deadline);
    connection.deadline = setTimeout(
      () => this.fail(peerId, "authentication_timeout", connection),
      AUTHENTICATION_DEADLINE_MS,
    );
  }

  private connected(
    event: Extract<TogetherLanEvent, { type: "connected" }>,
  ): void {
    if (
      !this.mode ||
      event.incoming !== (this.mode === "host") ||
      this.links.size >= 8 ||
      this.links.has(event.peerId) ||
      (this.mode === "guest" && (!this.connecting || this.links.size > 0))
    ) {
      this.drop(event.peerId);
      void this.disconnect(event.peerId);
      return;
    }
    this.connecting = false;
    clearTimeout(this.connectDeadline);
    let channel: LocalSecureChannel | undefined;
    try {
      channel = this.options.channelFactory(this.mode);
      const link = new TogetherLocalLink(
        channel,
        this.options.lobby,
        this.options.journal,
        (frame) => this.options.native!.send(event.peerId, frame),
        this.options.shared,
        async (envelope, authorId) => {
          if (this.mode === "host") await this.sendShared(envelope, authorId);
        },
      );
      const connection: Connection = {
        channel,
        link,
        authenticated: false,
        received: false,
        probes: 0,
        admitted: false,
        frames: 0,
        processing: Promise.resolve(),
        deadline: setTimeout(
          () => this.fail(event.peerId, "authentication_timeout"),
          AUTHENTICATION_DEADLINE_MS,
        ),
      };
      this.links.set(event.peerId, connection);
      this.emit({ type: "connected", peerId: event.peerId });
      if (this.mode === "guest")
        void link
          .start()
          .catch(() => this.fail(event.peerId, "handshake_failed", connection));
    } catch {
      channel?.close();
      this.fail(event.peerId, "channel_failed");
    }
  }

  private async admitted(
    peerId: string,
    connection: Connection,
  ): Promise<void> {
    if (this.links.get(peerId) !== connection || connection.admitted) return;
    const roster = this.options.lobby.store.current(
      this.options.lobby.pin.sessionId,
    );
    const own = this.options.lobby.ownCredential;
    if (
      !roster?.payload.members.some(
        (member) => requestHash(member.credential) === requestHash(own),
      )
    )
      return;
    this.options.lobby.member(connection.channel.peerCredential!);
    connection.admitted = true;
    clearTimeout(connection.deadline);
    this.emit({ type: "admitted", peerId });
    await connection.link.resendOwn();
  }

  private async broadcastRoster(except: string): Promise<void> {
    await Promise.all(
      [...this.links].map(async ([peerId, connection]) => {
        if (peerId === except || !connection.admitted) return;
        try {
          await connection.link.syncRoster();
        } catch {
          this.fail(peerId, "roster_failed", connection);
        }
      }),
    );
  }

  private drop(peerId: string): void {
    const connection = this.links.get(peerId);
    if (!connection) return;
    this.links.delete(peerId);
    const userId = connection.channel.peerCredential?.payload.userId;
    if (userId) {
      try {
        this.options.shared?.suspendPeer(userId);
      } catch {
        this.emit({ type: "error", code: "cache_purge_failed", peerId });
      }
    }
    clearTimeout(connection.deadline);
    clearInterval(connection.heartbeat);
    connection.friends?.dispose();
    connection.link.close();
    if (this.mode === "guest") {
      this.connecting = false;
      this.request = undefined;
    }
    this.emit({ type: "disconnected", peerId });
  }

  private fail(peerId: string, code: string, expected?: Connection): void {
    if (expected && this.links.get(peerId) !== expected) return;
    this.emit({ type: "error", code, peerId });
    if (this.mode === "guest" && this.connecting) {
      clearTimeout(this.connectDeadline);
      this.connecting = false;
      this.request = undefined;
    }
    this.drop(peerId);
    void this.disconnect(peerId);
  }

  private async disconnect(peerId: string): Promise<void> {
    try {
      await this.options.native!.disconnect(peerId);
    } catch {
      this.emit({ type: "error", code: "disconnect_failed", peerId });
    }
  }

  async stop(): Promise<void> {
    if (this.stopPromise) return this.stopPromise;
    ++this.generation;
    clearTimeout(this.connectDeadline);
    this.subscription?.remove();
    this.subscription = undefined;
    for (const peerId of this.links.keys()) this.drop(peerId);
    this.endpoints.clear();
    this.connecting = false;
    this.request = undefined;
    const wasActive = this.mode !== undefined;
    this.mode = undefined;
    if (wasActive) {
      this.stopping = true;
      try {
        this.stopPromise = this.options.native!.stop();
        await this.stopPromise;
      } finally {
        this.stopping = false;
        this.stopPromise = undefined;
      }
    }
  }
}
