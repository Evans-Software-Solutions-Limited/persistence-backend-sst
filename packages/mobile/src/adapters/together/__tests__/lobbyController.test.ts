import { AppState } from "react-native";
import { nearbyPermissionPrompt } from "../nearbyPermissions";
import { togetherAppState } from "../promptLifecycle";
import type { WorkoutSession } from "../../../domain/models/session";
import { bindTogetherLobby } from "../bindTogetherLobby";
import { TogetherProvisioning } from "../provisioning/togetherProvisioning";
import type {
  TogetherOfflineApi,
  TogetherRecoveryApi,
} from "../../../domain/ports/togetherOfflineApi.port";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomUUID } from "node:crypto";
import {
  dualTransport,
  FALLBACK_AFTER_MS,
  SECONDARY_DISCOVERY_DELAY_MS,
} from "../dualTransport";
import {
  BROWSE_DEADLINE_MS,
  CONNECT_RETRY_MS,
  REJOIN_RETRY_MS,
  SELECTED_DEADLINE_MS,
  SEARCH_DEADLINE_MS,
  TogetherLobbyController,
  type TogetherLobbyControllerOptions,
} from "../lobbyController";
import { withNativeDiagnostics } from "../nativeDiagnostics";
import { createLobbyInvitation, readLobbyInvitation } from "../lobbyInvitation";
import type { TogetherJournalDatabase } from "../../storage/togetherJournal";
import type {
  TogetherLanNative,
  TogetherLanEvent,
} from "../../../../modules/together-lan";
import type {
  ReadyIdentity,
  TogetherProvisioningPort,
} from "../../../domain/ports/togetherProvisioning.port";
import {
  publicKeyPem,
  signPayload,
  type Credential,
  type FriendshipEvidence,
  type Signed,
} from "../security/identity";
import { FriendsGuestExchange } from "../friendsDiscovery";
import { ok, fail } from "../../../shared/errors/result";
const id = (n: number) =>
  `${n.toString(16).padStart(8, "0")}-1111-4111-8111-111111111111`;
const now = 1700000000000;
const authority = new Uint8Array(32).fill(77);
const trusted = { v1: publicKeyPem(authority) };
function person(n: number): ReadyIdentity {
  const seed = new Uint8Array(32).fill(n);
  return {
    seed,
    trustedKeys: trusted,
    deviceId: id(n + 10),
    credential: signPayload<Credential>(
      {
        kind: "together-device-v1",
        keyId: "v1",
        userId: id(n),
        deviceId: id(n + 10),
        publicKey: publicKeyPem(seed),
        issuedAt: now - 100,
        expiresAt: now + 60000,
      },
      authority,
    ),
  };
}
function adapter(db: DatabaseSync): TogetherJournalDatabase {
  return {
    execSync: (sql) => db.exec(sql),
    runSync: (sql, p) => db.prepare(sql).run(...p),
    getFirstSync: <T>(sql: string, p: (string | number | null)[]) =>
      (db.prepare(sql).get(...p) as T | undefined) ?? null,
    getAllSync: <T>(sql: string, p: (string | number | null)[]) =>
      db.prepare(sql).all(...p) as T[],
    withTransactionSync(action) {
      db.exec("BEGIN IMMEDIATE");
      try {
        action();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
class Native implements TogetherLanNative {
  listener?: (event: TogetherLanEvent) => void;
  targets = new Map<string, { native: Native; peerId: string }>();
  startHost = jest.fn(async (_id: string) => {});
  startDiscovery = jest.fn(async () => {});
  connect = jest.fn(async (_id: string) => {});
  stop = jest.fn(async () => {});
  disconnect = jest.fn(async (_id: string) => {});
  send = jest.fn(async (peerId: string, frame: string) => {
    const target = this.targets.get(peerId);
    target?.native.emit({ type: "frame", peerId: target.peerId, frame });
  });
  addListener = jest.fn(
    (_name: "onEvent", listener: (event: TogetherLanEvent) => void) => {
      this.listener = listener;
      return {
        remove: () => {
          this.listener = undefined;
        },
      };
    },
  );
  emit(event: TogetherLanEvent) {
    this.listener?.(event);
  }
}
const settle = async () => {
  for (let i = 0; i < 400; i++) await Promise.resolve();
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
describe("reviewed lobby coordinator, real cryptography and SQLite, simulated native LAN", () => {
  const databases: DatabaseSync[] = [];
  const controllers: TogetherLobbyController[] = [];
  function setup(
    n = 1,
    overrides: Partial<TogetherLobbyControllerOptions> = {},
  ) {
    const db = new DatabaseSync(":memory:");
    databases.push(db);
    const native = new Native();
    const identity = person(n);
    const provisioning: TogetherProvisioningPort = {
      setAccount: jest.fn(),
      dispose: jest.fn(),
      prepare: jest.fn(async () =>
        ok({ ...identity, seed: identity.seed.slice() }),
      ),
      friendship: jest.fn(async () => ok(null)),
    };
    const controller = new TogetherLobbyController({
      enabled: true,
      provisioning,
      native,
      database: adapter(db),
      randomBytes,
      randomUUID,
      now: () => now,
      ...overrides,
    });
    controllers.push(controller);
    controller.setAccount(id(n));
    return { controller, native, provisioning, db, identity };
  }
  describe("Android's permission prompt pauses the app (PER-249)", () => {
    /** The real binding, prompt and transports; only the phone is simulated. */
    async function android() {
      const lan = new Native(),
        google = new Native();
      const answer: ((granted: boolean) => void)[] = [];
      const callbacks: ((state: never) => void)[] = [];
      jest
        .spyOn(AppState, "addEventListener")
        .mockImplementation((_, callback) => {
          callbacks.push(callback as never);
          return { remove: () => {} };
        });
      const prompt = nearbyPermissionPrompt({
        granted: async () => false,
        request: () => new Promise((resolve) => answer.push(resolve)),
      });
      const value = setup(1, {
        nearby: prompt.before(
          dualTransport(
            { name: "nearby", native: prompt.googleOnly(google) },
            { name: "lan", native: lan },
          ),
        ),
      });
      const session = { userId: id(1) } as never;
      const unbind = bindTogetherLobby(
        {
          getPersistedSession: async () => session,
          getSession: jest.fn(),
          onAuthStateChange: () => () => {},
        },
        { isConnected: async () => true, subscribe: () => () => {} },
        {
          currentState: "active",
          addEventListener: togetherAppState.addEventListener,
        },
        value.controller,
      );
      await settle();
      return {
        ...value,
        lan,
        google,
        unbind,
        answer: (granted: boolean) => answer.shift()!(granted),
        app: (state: string) =>
          callbacks.forEach((callback) => callback(state as never)),
        radio: () =>
          [lan, google].flatMap((n) => [
            ...n.startDiscovery.mock.calls,
            ...n.startHost.mock.calls,
          ]).length,
      };
    }
    it("a grant carries on with the same search", async () => {
      const phone = await android();
      const browsing = phone.controller.browse();
      await settle();
      phone.app("background");
      await settle();
      // Nothing is on the air while Android asks.
      expect(phone.radio()).toBe(0);
      phone.app("active");
      phone.answer(true);
      await browsing;
      expect(phone.google.startDiscovery).toHaveBeenCalledTimes(1);
      expect(phone.lan.startDiscovery).toHaveBeenCalledTimes(1);
      expect(phone.controller.getSnapshot()).toMatchObject({
        phase: "browsing",
        searching: true,
      });
      // With no prompt open, leaving the app cancels as before.
      phone.app("background");
      await settle();
      expect(phone.controller.getSnapshot().phase).toBe("idle");
      expect(phone.google.stop).toHaveBeenCalled();
      phone.unbind();
    });
    it("a grant carries on with the same host start", async () => {
      const phone = await android();
      const hosting = phone.controller.host("Strength A");
      await settle();
      phone.app("background");
      phone.app("active");
      phone.answer(true);
      await hosting;
      expect(phone.google.startHost).toHaveBeenCalledTimes(1);
      expect(phone.controller.getSnapshot().phase).toBe("hosting");
      phone.unbind();
    });
    describe.each(["browse", "host"] as const)("a refusal (%s)", (what) => {
      const refuse = async (phone: Awaited<ReturnType<typeof android>>) => {
        const work =
          what === "host"
            ? phone.controller.host("Strength A")
            : phone.controller.browse();
        await settle();
        phone.app("background");
        phone.app("active");
        phone.answer(false);
        await work;
        await settle();
      };
      it("carries on over the same Wi-Fi without Google Nearby", async () => {
        const phone = await android();
        await refuse(phone);
        const snapshot = phone.controller.getSnapshot();
        expect(snapshot.phase).toBe(what === "host" ? "hosting" : "browsing");
        expect(snapshot.error).toBeUndefined();
        expect(phone.radio()).toBe(1);
        expect(
          phone.google.startHost.mock.calls.length +
            phone.google.startDiscovery.mock.calls.length,
        ).toBe(0);
        phone.unbind();
      });
      it("says so when Wi-Fi cannot start either", async () => {
        const phone = await android();
        phone.lan.startHost.mockRejectedValue(new Error("lan_unavailable"));
        phone.lan.startDiscovery.mockRejectedValue(
          new Error("lan_unavailable"),
        );
        await refuse(phone);
        expect(phone.controller.getSnapshot()).toMatchObject({
          phase: "unavailable",
          error: "permission_denied",
        });
        phone.unbind();
      });
    });
    it("leaving the app for real with the prompt up never starts the radio", async () => {
      const phone = await android();
      const browsing = phone.controller.browse();
      await settle();
      phone.app("background");
      await settle();
      expect(phone.radio()).toBe(0);
      // Answered with the app still away: the pause was real after all.
      phone.answer(true);
      await browsing;
      await settle();
      expect(phone.radio()).toBe(0);
      expect(phone.controller.getSnapshot().phase).toBe("idle");
      phone.unbind();
    });
  });
  const invitation = (n = 1) => {
    const identity = person(n);
    return createLobbyInvitation(
      {
        sessionId: id(100),
        hostUserId: id(n),
        hostDeviceId: identity.deviceId,
      },
      "Strength A",
      identity.credential,
      identity.seed,
    );
  };
  function friendship(n: number) {
    return signPayload(
      {
        kind: "together-friendship-v1" as const,
        keyId: "v1",
        users: [id(1), id(n)] as [string, string],
        issuedAt: now - 100,
        expiresAt: now + 60000,
      },
      authority,
    );
  }
  async function join(
    host: ReturnType<typeof setup>,
    guest: ReturnType<typeof setup>,
    friend = false,
  ) {
    if (friend)
      jest
        .mocked(guest.provisioning.friendship)
        .mockResolvedValue(
          ok(
            friendship(
              Number.parseInt(
                guest.identity.credential.payload.userId.slice(0, 8),
                16,
              ),
            ),
          ),
        );
    await guest.controller.selectInvite(
      host.controller.getSnapshot().invitation!,
    );
    expect(guest.native.startDiscovery).not.toHaveBeenCalled();
    await guest.controller.join();
    const sessionId = JSON.parse(host.controller.getSnapshot().invitation!)
      .payload.sessionId;
    const peerId = guest.identity.deviceId;
    host.native.targets.set(peerId, { native: guest.native, peerId: "host" });
    guest.native.targets.set("host", { native: host.native, peerId });
    guest.native.emit({
      type: "discovered",
      endpointId: "nearby",
      lobbyId: sessionId,
    });
    await settle();
    host.native.emit({ type: "connected", peerId, incoming: true });
    guest.native.emit({ type: "connected", peerId: "host", incoming: false });
    await settle();
  }
  function workout(n = 1): WorkoutSession {
    return {
      id: "local-session",
      userId: id(n),
      workoutId: null,
      name: "Strength A",
      status: "in_progress",
      startedAt: new Date(now - 10000).toISOString(),
      completedAt: null,
      notes: "Keep personal",
      exercises: [
        {
          id: "local-exercise",
          sessionId: "local-session",
          exerciseId: id(500),
          exerciseName: "Squat",
          category: "strength",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [
            {
              id: "local-set",
              sessionExerciseId: "local-exercise",
              setNumber: 1,
              weightKg: 20,
              reps: 10,
              rpe: null,
              durationSeconds: null,
              distanceMeters: null,
              isCompleted: false,
              completedAt: null,
            },
          ],
        },
      ],
    };
  }
  it("promotes admitted independent own executions and keeps full journals private instead of claiming projection receipts as journal acknowledgements", async () => {
    const host = setup(),
      guest = setup(2);
    await expect(host.controller.workout.promote(workout())).rejects.toThrow(
      "workout-not-admitted",
    );
    await host.controller.host("Strength A");
    await join(host, guest);
    await expect(guest.controller.workout.promote(workout(2))).rejects.toThrow(
      "workout-not-admitted",
    );
    await host.controller.approve(id(12));
    await settle();
    await host.controller.workout.promote(workout());
    await guest.controller.workout.promote(workout(2));
    await settle();
    const hostStatus = host.controller.workout.status(id(1), "local-session")!;
    const guestStatus = guest.controller.workout.status(
      id(2),
      "local-session",
    )!;
    expect(hostStatus).toMatchObject({
      sharing: "active",
      receivedCount: 0,
      pendingCount: 1,
    });
    expect(guestStatus).toMatchObject({
      sharing: "active",
      receivedCount: 0,
      pendingCount: 1,
    });
    expect(hostStatus.sessionId).toBe(guestStatus.sessionId);
    expect(hostStatus.executionId).not.toBe(guestStatus.executionId);
    expect(host.controller.workout.read(id(2), "local-session")).toBeNull();
    guest.native.emit({ type: "disconnected", peerId: "host" });
    host.native.emit({ type: "disconnected", peerId: id(12) });
    let edited = guest.controller.workout.read(id(2), "local-session")!;
    edited.exercises[0].sets[0].reps = 12;
    guest.controller.workout.save(id(2), edited);
    await settle();
    expect(guest.controller.workout.status(id(2), edited.id)).toMatchObject({
      sharing: "reconnecting",
      pendingCount: 2,
      receivedCount: 0,
    });
    await guest.controller.reconnect();
    expect(guest.controller.workout.status(id(2), edited.id)?.sharing).toBe(
      "reconnecting",
    );
    guest.native.emit({
      type: "discovered",
      endpointId: "back",
      lobbyId: guestStatus.sessionId,
    });
    await settle();
    host.native.emit({ type: "connected", peerId: id(12), incoming: true });
    guest.native.emit({ type: "connected", peerId: "host", incoming: false });
    await settle();
    expect(guest.controller.workout.status(id(2), edited.id)).toMatchObject({
      sharing: "active",
      pendingCount: 2,
      receivedCount: 0,
      executionId: guestStatus.executionId,
    });
    const stale = guest.native.listener;
    guest.controller.setActive(false);
    await settle();
    edited = guest.controller.workout.read(id(2), "local-session")!;
    edited.exercises[0].sets[0].reps = 13;
    guest.controller.workout.save(id(2), edited);
    stale?.({ type: "frame", peerId: "host", frame: "late" });
    await settle();
    expect(guest.controller.workout.status(id(2), edited.id)).toMatchObject({
      sharing: "local-only",
      pendingCount: 3,
      receivedCount: 0,
    });
    expect(
      guest.controller.workout.read(id(2), edited.id)?.exercises[0].sets[0]
        .reps,
    ).toBe(13);
    guest.controller.setAccount(id(3));
    expect(guest.controller.workout.read(id(2), edited.id)).toBeNull();
  });
  it("expired authority cannot sign and cancellation during checkpoint notification cannot send", async () => {
    let time = now;
    const host = setup(1, { now: () => time });
    await host.controller.host("Strength A");
    let cancelled = false;
    const cancel = host.controller.workout.subscribe(() => {
      if (cancelled) return;
      cancelled = true;
      void host.controller.cancel();
    });
    await host.controller.workout.promote(workout());
    cancel();
    expect(host.native.send).not.toHaveBeenCalled();
    expect(
      host.controller.workout.status(id(1), "local-session")?.sharing,
    ).toBe("local-only");
    await host.controller.host("Strength A");
    time = now + 60001;
    const source = workout();
    source.id = "other";
    await expect(host.controller.workout.promote(source)).rejects.toThrow(
      "workout-not-admitted",
    );
  });
  beforeEach(() => jest.useFakeTimers());
  afterEach(async () => {
    await Promise.all(controllers.splice(0).map((c) => c.dispose()));
    databases.splice(0).forEach((db) => db.close());
    jest.useRealTimers();
  });
  it.each([
    ["provisioning", false],
    ["provisioning", true],
    ["policy", false],
    ["policy", true],
  ] as const)(
    "blocked host invitation uses unavailable copy (%s, reversed=%s)",
    async (source, reversed) => {
      const pairs = () =>
        [[id(reversed ? 2 : 1), id(reversed ? 1 : 2)]] as const;
      const guest = setup(2, source === "policy" ? { deniedPairs: pairs } : {});
      if (source === "provisioning") guest.provisioning.deniedPairs = pairs;
      await guest.controller.selectInvite(invitation());
      expect(guest.controller.getSnapshot()).toMatchObject({
        phase: "unavailable",
        error: "host-unavailable",
        members: [],
        pending: [],
      });
      expect(guest.controller.getSnapshot().selection).toBeUndefined();
      await guest.controller.join();
      expect(guest.native.startDiscovery).not.toHaveBeenCalled();
      expect(guest.native.connect).not.toHaveBeenCalled();
    },
  );

  it.each(["invite-only", "friends", "open"] as const)(
    "friend explicitly joins %s offline with no further approval",
    async (audience) => {
      const host = setup(),
        guest = setup(2);
      await host.controller.host("Strength A", audience);
      await join(host, guest, true);
      expect(guest.controller.getSnapshot()).toMatchObject({
        phase: "joined",
        members: [
          { userId: id(1), host: true },
          { userId: id(2), host: false },
        ],
      });
      expect(host.controller.getSnapshot().pending).toEqual([]);
      expect(guest.provisioning.prepare).toHaveBeenCalledWith({
        online: false,
      });
      expect(guest.provisioning.friendship).toHaveBeenCalledWith(id(1), {
        online: false,
      });
      expect(JSON.stringify(guest.controller.getSnapshot())).not.toContain(
        "seed",
      );
    },
  );
  it("strangers remain pending until actual host approval and decline is authenticated", async () => {
    const host = setup(),
      guest = setup(2);
    await host.controller.host("Strength A");
    await join(host, guest);
    expect(guest.controller.getSnapshot().phase).toBe("pending-approval");
    expect(host.controller.getSnapshot().members).toHaveLength(1);
    expect(host.controller.getSnapshot().pending).toEqual([
      { peerId: id(12), userId: id(2) },
    ]);
    await host.controller.approve(id(12));
    await settle();
    expect(guest.controller.getSnapshot().phase).toBe("joined");
    expect(host.controller.getSnapshot().pending).toEqual([]);
    const stranger = setup(3);
    await join(host, stranger);
    await host.controller.decline(id(13));
    await settle();
    expect(stranger.controller.getSnapshot()).toMatchObject({
      phase: "unavailable",
      error: "declined",
    });
  });
  it("enforces four actual athletes and reports authenticated full without stopping host", async () => {
    const host = setup();
    await host.controller.host("Strength A");
    for (let n = 2; n <= 4; n++) {
      const guest = setup(n);
      await join(host, guest, true);
      expect(guest.controller.getSnapshot().phase).toBe("joined");
    }
    const fifth = setup(5);
    await join(host, fifth, true);
    expect(fifth.controller.getSnapshot()).toMatchObject({
      phase: "full",
      error: "full",
    });
    expect(host.controller.getSnapshot()).toMatchObject({
      phase: "hosting",
      members: expect.any(Array),
    });
    expect(host.controller.getSnapshot().members).toHaveLength(4);
  });
  it("approval racing with a final friend admission rejects only the pending peer", async () => {
    const host = setup();
    await host.controller.host("Strength A");
    await join(host, setup(2), true);
    await join(host, setup(3), true);
    const pending = setup(4);
    await join(host, pending);
    await join(host, setup(5), true);
    await host.controller.approve(id(14));
    await settle();
    expect(pending.controller.getSnapshot().phase).toBe("full");
    expect(host.controller.getSnapshot().phase).toBe("hosting");
  });
  it.each(["invite-only", "friends"] as const)(
    "reconnects %s using same signed consent and journal after native disconnect",
    async (audience) => {
      const host = setup(),
        guest = setup(2);
      await host.controller.host("Strength A", audience);
      await join(host, guest, true);
      host.native.emit({ type: "disconnected", peerId: id(12) });
      guest.native.emit({ type: "disconnected", peerId: "host" });
      expect(guest.controller.getSnapshot().phase).toBe("reconnecting");
      await guest.controller.reconnect();
      const sessionId = JSON.parse(host.controller.getSnapshot().invitation!)
        .payload.sessionId;
      guest.native.emit({
        type: "discovered",
        endpointId: "nearby",
        lobbyId: sessionId,
      });
      await settle();
      host.native.emit({ type: "connected", peerId: id(12), incoming: true });
      guest.native.emit({ type: "connected", peerId: "host", incoming: false });
      await settle();
      expect(guest.controller.getSnapshot().phase).toBe("joined");
      expect(guest.controller.getSnapshot().members).toHaveLength(2);
      expect(guest.native.stop).toHaveBeenCalledTimes(1);
    },
  );
  it.each(["continue", "background", "account", "cancel"])(
    "bounds automatic authenticated reconnect and cancels on %s",
    async (action) => {
      const host = setup(),
        guest = setup(2);
      await host.controller.host("Strength A", "friends");
      await join(host, guest, true);
      host.native.emit({ type: "disconnected", peerId: id(12) });
      guest.native.emit({
        type: "error",
        peerId: "host",
        code: "read_timeout",
      });
      guest.native.emit({ type: "disconnected", peerId: "host" });
      expect(guest.controller.getSnapshot()).toMatchObject({
        phase: "reconnecting",
        error: "read_timeout",
      });
      const searches = guest.native.startDiscovery.mock.calls.length;
      if (action === "background") guest.controller.setActive(false);
      if (action === "account") guest.controller.setAccount(id(3));
      if (action === "cancel") await guest.controller.cancel();
      jest.advanceTimersByTime(1_000);
      await settle();
      expect(guest.native.startDiscovery.mock.calls.length).toBe(
        searches + (action === "continue" ? 1 : 0),
      );
      if (action === "continue") {
        jest.advanceTimersByTime(11_000);
        await settle();
        expect(guest.native.startDiscovery.mock.calls.length).toBe(
          searches + 1,
        );
      }
    },
  );
  it("discovery session names cannot select or replace a signed host", async () => {
    const guest = setup(2);
    await guest.controller.selectInvite(invitation());
    await guest.controller.join();
    guest.native.emit({
      type: "discovered",
      endpointId: "attacker",
      lobbyId: id(999),
    });
    expect(guest.native.connect).not.toHaveBeenCalled();
    jest.advanceTimersByTime(SEARCH_DEADLINE_MS + 1);
    await settle();
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "unavailable",
      error: "unreachable-host",
    });
  });
  it.each([
    "expired",
    "offline-unprepared",
    "unauthorized",
    "key-unavailable",
  ] as const)(
    "represents provisioning %s without starting native",
    async (code) => {
      const value = setup();
      jest
        .mocked(value.provisioning.prepare)
        .mockResolvedValue(fail({ kind: "together-provisioning", code }));
      await value.controller.host("A");
      expect(value.controller.getSnapshot()).toMatchObject({
        phase: "unavailable",
        error: code,
      });
      expect(value.native.startHost).not.toHaveBeenCalled();
    },
  );
  it("keeps the admitted roster during iOS interruptions, suspends on true background and resumes on foreground", async () => {
    const host = setup();
    const guest = setup(2);
    const issued = person(1);
    jest.mocked(host.provisioning.prepare).mockResolvedValue(ok(issued));
    let appEvent!: (state: string) => void;
    const unbind = bindTogetherLobby(
      {
        getPersistedSession: async () => null,
        getSession: jest.fn(),
        onAuthStateChange: () => () => {},
      },
      { isConnected: async () => false, subscribe: () => () => {} },
      {
        currentState: "active",
        addEventListener: (_, callback) => {
          appEvent = callback;
          return { remove: () => {} };
        },
      },
      host.controller,
    );
    // Complete auth bootstrap before establishing the real signed lobby.
    await settle();
    host.controller.setAccount(id(1));
    await host.controller.host("A");
    await join(host, guest, true);
    const before = host.controller.getSnapshot();
    expect(before.members).toHaveLength(2);
    appEvent("inactive");
    await settle();
    expect(host.controller.getSnapshot()).toEqual(before);
    expect(host.native.stop).not.toHaveBeenCalled();
    expect(issued.seed.some((n) => n !== 0)).toBe(true);
    appEvent("active");
    expect(host.controller.getSnapshot()).toEqual(before);
    appEvent("background");
    await settle();
    // PER-80: radios stop, but membership, the store and the signing seed are kept.
    expect(host.controller.getSnapshot()).toMatchObject({
      phase: "reconnecting",
      role: "host",
    });
    expect(host.controller.getSnapshot().members).toHaveLength(2);
    expect(host.native.stop).toHaveBeenCalledTimes(1);
    expect(issued.seed.some((n) => n !== 0)).toBe(true);
    appEvent("inactive");
    appEvent("active");
    await settle();
    // Foregrounding re-hosts the same signed roster over a fresh transport.
    expect(host.native.startHost).toHaveBeenCalledTimes(2);
    expect(host.controller.getSnapshot()).toMatchObject({ phase: "hosting" });
    expect(host.controller.getSnapshot().members).toHaveLength(2);
    unbind();
    await settle();
    // Leaving the authenticated surface is still terminal.
    expect(host.controller.getSnapshot().members).toEqual([]);
    expect(issued.seed.every((n) => n === 0)).toBe(true);
  });
  it("a resuming guest keeps its roster when the first reconnect attempt fails and can still reconnect", async () => {
    const host = setup(),
      guest = setup(2);
    await host.controller.host("A");
    await join(host, guest, true);
    expect(guest.controller.getSnapshot().phase).toBe("joined");
    const sessionId = JSON.parse(host.controller.getSnapshot().invitation!)
      .payload.sessionId;
    const closed = () =>
      guest.db
        .prepare(
          "SELECT count(*) AS total FROM together_local_closed WHERE account_id=?",
        )
        .get(id(2));
    const peerId = guest.identity.deviceId;
    guest.controller.setActive(false);
    await settle();
    expect(guest.controller.getSnapshot().phase).toBe("reconnecting");
    // The host's radio sees the guest drop when the guest's transport stops.
    host.native.emit({ type: "disconnected", peerId });
    await settle();
    guest.controller.setActive(true);
    await settle();
    expect(guest.controller.getSnapshot().phase).toBe("searching");
    // The host has re-advertised but its accept is not up yet: connect rejects.
    guest.native.connect.mockRejectedValueOnce(new Error("host_unreachable"));
    guest.native.emit({
      type: "discovered",
      endpointId: "nearby",
      lobbyId: sessionId,
    });
    await settle();
    // The search it belongs to is still running, so it carries on (PER-249).
    expect(guest.controller.getSnapshot().phase).toBe("searching");
    guest.native.connect.mockRejectedValue(new Error("host_unreachable"));
    jest.advanceTimersByTime(SEARCH_DEADLINE_MS);
    await settle();
    guest.native.connect.mockResolvedValue(undefined);
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "reconnecting",
      error: "host_unreachable",
    });
    expect(guest.controller.getSnapshot().members).toHaveLength(2);
    expect(closed()).toEqual({ total: 0 });
    // A native connect timeout while membership is intact is just as recoverable.
    await guest.controller.reconnect();
    guest.native.emit({ type: "error", code: "connect_timeout" });
    await settle();
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "reconnecting",
      error: "connect_timeout",
    });
    expect(guest.controller.getSnapshot().members).toHaveLength(2);
    expect(closed()).toEqual({ total: 0 });
    // Reconnect readmits from the same roster once the host answers.
    await guest.controller.reconnect();
    guest.native.emit({
      type: "discovered",
      endpointId: "nearby",
      lobbyId: sessionId,
    });
    await settle();
    host.native.emit({ type: "connected", peerId, incoming: true });
    guest.native.emit({ type: "connected", peerId: "host", incoming: false });
    await settle();
    expect(guest.controller.getSnapshot().phase).toBe("joined");
    expect(guest.controller.getSnapshot().members).toHaveLength(2);
    // A never-admitted join still fails terminally on the same rejection.
    const stranger = setup(3);
    await stranger.controller.selectInvite(
      host.controller.getSnapshot().invitation!,
    );
    stranger.native.connect.mockRejectedValue(new Error("host_unreachable"));
    await stranger.controller.join();
    stranger.native.emit({
      type: "discovered",
      endpointId: "host",
      lobbyId: sessionId,
    });
    await settle();
    await jest.advanceTimersByTimeAsync(SEARCH_DEADLINE_MS);
    expect(stranger.controller.getSnapshot()).toMatchObject({
      phase: "unavailable",
      error: "host_unreachable",
    });
  });

  it("suspends an admitted host on background, and clears credentials on expiry and account changes", async () => {
    const value = setup();
    const issued = person(1);
    jest.mocked(value.provisioning.prepare).mockResolvedValue(ok(issued));
    await value.controller.host("A");
    value.controller.setActive(false);
    await settle();
    expect(issued.seed.some((n) => n !== 0)).toBe(true);
    expect(value.native.stop).toHaveBeenCalledTimes(1);
    expect(value.controller.getSnapshot().phase).toBe("reconnecting");
    value.controller.setActive(true);
    await settle();
    expect(value.native.startHost).toHaveBeenCalledTimes(2);
    expect(value.controller.getSnapshot().phase).toBe("hosting");
    jest.mocked(value.provisioning.prepare).mockResolvedValue(ok(person(1)));
    await value.controller.host("A");
    value.controller.setAccount(id(2));
    await settle();
    expect(value.controller.getSnapshot().members).toEqual([]);
    expect(value.provisioning.setAccount).not.toHaveBeenCalled();
    await value.controller.host("A");
    expect(value.controller.getSnapshot().error).toBe("signed-out");
    value.controller.setAccount(id(1));
    jest.mocked(value.provisioning.prepare).mockResolvedValue(ok(person(1)));
    await value.controller.host("A");
    jest.advanceTimersByTime(60001);
    await settle();
    expect(value.controller.getSnapshot().error).toBe("expired");
  });
  it("zeroes late provisioning results after cancellation and ignores late friendship", async () => {
    const guest = setup(2);
    const pending = deferred<ReturnType<typeof ok<ReadyIdentity>>>();
    jest.mocked(guest.provisioning.prepare).mockReturnValue(pending.promise);
    const selected = guest.controller.selectInvite(invitation());
    await settle();
    await guest.controller.cancel();
    const identity = person(2);
    pending.resolve(ok(identity));
    await selected;
    expect(identity.seed.every((n) => n === 0)).toBe(true);
    expect(guest.controller.getSnapshot().phase).toBe("idle");
    jest.mocked(guest.provisioning.prepare).mockResolvedValue(ok(person(2)));
    await guest.controller.selectInvite(invitation());
    const proof = deferred<ReturnType<typeof ok<null>>>();
    jest.mocked(guest.provisioning.friendship).mockReturnValue(proof.promise);
    const joining = guest.controller.join();
    await guest.controller.cancel();
    proof.resolve(ok(null));
    await joining;
    expect(guest.native.startDiscovery).not.toHaveBeenCalled();
  });
  it("serializes deferred native start, cancellation, then replacement without stale stop", async () => {
    const value = setup();
    const started = deferred<void>();
    value.native.startHost.mockImplementationOnce(() => started.promise);
    const first = value.controller.host("A");
    await settle();
    const cancelled = value.controller.cancel();
    const replacement = value.controller.host("B");
    await settle();
    expect(value.native.stop).not.toHaveBeenCalled();
    expect(value.native.startHost).toHaveBeenCalledTimes(1);
    started.resolve();
    await Promise.all([first, cancelled, replacement]);
    expect(value.controller.getSnapshot()).toMatchObject({
      phase: "hosting",
      selection: { workoutName: "B" },
    });
    expect(value.native.stop).toHaveBeenCalledTimes(1);
    expect(value.native.startHost).toHaveBeenCalledTimes(2);
  });
  it("guards disabled, signed-out and simultaneous user actions", async () => {
    const disabled = setup(1, { enabled: false });
    await disabled.controller.host("A");
    expect(disabled.controller.getSnapshot().phase).toBe("disabled");
    expect(disabled.provisioning.prepare).not.toHaveBeenCalled();
    const value = setup();
    value.controller.setAccount(null);
    await value.controller.host("A");
    expect(value.native.startHost).not.toHaveBeenCalled();
    value.controller.setAccount(id(1));
    await Promise.all([value.controller.host("A"), value.controller.host("B")]);
    expect(value.native.startHost).toHaveBeenCalledTimes(1);
    expect(value.controller.getSnapshot().selection?.workoutName).toBe("B");
    await value.controller.join();
    await value.controller.reconnect();
    await value.controller.dispose();
    await value.controller.host("C");
    expect(value.native.startHost).toHaveBeenCalledTimes(1);
  });
  it("shows Expo's native code, not its description, and writes phases, events and failures to the Together log", async () => {
    const record = jest.fn();
    const guest = setup(3, { diagnostics: { record } });
    await guest.controller.selectInvite(invitation());
    // Expo rejects `promise.reject("connect_failed", "Nearby connection failed")`
    // as an Error whose `code` is ours and whose message is the description.
    guest.native.connect.mockRejectedValue(
      Object.assign(new Error("Nearby connection failed: BLE timed out"), {
        code: "connect_failed",
      }),
    );
    await guest.controller.join();
    guest.native.emit({
      type: "discovered",
      endpointId: "host",
      lobbyId: id(100),
    });
    await settle();
    await jest.advanceTimersByTimeAsync(SEARCH_DEADLINE_MS);
    await settle();
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "unavailable",
      error: "connect_failed",
    });
    const lines = record.mock.calls.map(
      ([source, message]) => `${source} ${message}`,
    );
    expect(lines).toEqual(
      expect.arrayContaining([
        "lobby phase preparing",
        "lobby phase selected",
        "lobby phase searching",
        "lobby session discovered",
        "lobby phase connecting",
        "lobby connect failed; still searching",
        "lobby recoverable",
        "lobby failure",
        "lobby phase unavailable",
      ]),
    );
    expect(record).toHaveBeenCalledWith("lobby", "failure", {
      code: "connect_failed",
      message: "Nearby connection failed: BLE timed out",
      phase: "searching",
    });
    expect(record).toHaveBeenCalledWith("lobby", "session discovered", {
      peerId: undefined,
      endpointId: "host",
      code: undefined,
      phase: "searching",
    });
    // Failure resets the snapshot before publishing, so the terminal line
    // carries the code without the guest role.
    expect(record).toHaveBeenCalledWith(
      "lobby",
      "phase unavailable",
      expect.objectContaining({ error: "connect_failed" }),
    );
    // Unchanged snapshots never add a phase line.
    const phases = lines.filter((line) => line === "lobby phase unavailable");
    expect(phases).toHaveLength(1);
    await guest.controller.cancel();
    guest.controller.selectTransport?.("lan");
    expect(record).toHaveBeenCalledWith("lobby", "transport", {
      requested: "lan",
      selected: "lan",
    });
  });
  it("returns honest permission/native/connection errors and isolates observer failures", async () => {
    const value = setup();
    const listener = jest.fn(() => {
      throw new Error("render");
    });
    const unsubscribe = value.controller.subscribe(listener);
    value.native.startHost.mockRejectedValueOnce(
      new Error("permission_denied"),
    );
    await value.controller.host("A");
    expect(value.controller.getSnapshot().error).toBe("permission_denied");
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    await value.controller.host("");
    expect(value.controller.getSnapshot().error).toBe("invalid-workout-name");
    const missing = setup(2, { native: null });
    await missing.controller.selectInvite(invitation());
    await missing.controller.join();
    expect(missing.controller.getSnapshot().phase).toBe("unavailable");
    const guest = setup(3);
    await guest.controller.selectInvite(invitation());
    guest.native.connect.mockRejectedValue(new Error("host_unreachable"));
    await guest.controller.join();
    guest.native.emit({
      type: "discovered",
      endpointId: "host",
      lobbyId: id(100),
    });
    await settle();
    jest.advanceTimersByTime(SEARCH_DEADLINE_MS);
    await settle();
    expect(guest.controller.getSnapshot().error).toBe("host_unreachable");
  });
  describe("an installed build with older native Together modules", () => {
    const start = {
      host: (c: TogetherLobbyController) => c.host("A"),
      search: (c: TogetherLobbyController) => c.browse(),
      join: async (c: TogetherLobbyController) => {
        await c.selectInvite(invitation());
        await c.join();
      },
    };
    /** A module that loads but has none of today's methods. */
    const bare = (name: string) => ({
      name,
      native: withNativeDiagnostics(
        {
          addListener: () => ({ remove: () => {} }),
        } as unknown as TogetherLanNative,
        { record: jest.fn() },
        name,
      ),
    });
    it.each(["host", "search", "join"] as const)(
      "%s ends as unavailable, never a crash, when the modules are missing",
      async (action) => {
        const { controller } = setup(2, { native: null, nearby: null });
        await expect(start[action](controller)).resolves.toBeUndefined();
        await settle();
        expect(controller.getSnapshot()).toMatchObject({
          phase: "unavailable",
          error: expect.stringMatching(/requires a compatible native build/),
        });
      },
    );
    it.each(["host", "search", "join"] as const)(
      "%s ends as unavailable, never a crash, when their methods are missing",
      async (action) => {
        const { controller } = setup(2, {
          nearby: dualTransport(bare("lan"), bare("nearby")),
        });
        await expect(start[action](controller)).resolves.toBeUndefined();
        await settle();
        expect(controller.getSnapshot()).toMatchObject({
          phase: "unavailable",
          error: expect.any(String),
        });
        // The app carries on: the failure can be dismissed.
        await controller.cancel().catch(() => {});
        expect(controller.getSnapshot().phase).toBe("idle");
      },
    );
  });
  it("rejects invalid friendship authorization and own invitations before sharing", async () => {
    const guest = setup(2);
    await guest.controller.selectInvite(invitation(2));
    expect(guest.controller.getSnapshot().error).toBe("own-invitation");
    await guest.controller.selectInvite(invitation());
    jest
      .mocked(guest.provisioning.friendship)
      .mockResolvedValue(
        fail({ kind: "together-provisioning", code: "invalid-proof" }),
      );
    await guest.controller.join();
    expect(guest.controller.getSnapshot().error).toBe("invalid-proof");
  });
  it("validates invitation signature, bounded summary, strict schema and local trust roots", () => {
    const text = invitation();
    expect(readLobbyInvitation(text, trusted, now).workoutName).toBe(
      "Strength A",
    );
    const changed = JSON.parse(text);
    changed.payload.workoutName = "Fake";
    expect(() =>
      readLobbyInvitation(JSON.stringify(changed), trusted, now),
    ).toThrow("INVALID_PROOF");
    expect(() => readLobbyInvitation(text, {}, now)).toThrow();
    expect(() => readLobbyInvitation(text, trusted, now + 60000)).toThrow(
      "CREDENTIAL_EXPIRED",
    );
    for (const invalid of [
      "x".repeat(6001),
      "{}",
      JSON.stringify({ payload: {}, signature: "" }),
      JSON.stringify({ ...JSON.parse(text), trustedKeys: trusted }),
    ])
      expect(() => readLobbyInvitation(invalid, trusted, now)).toThrow();
    for (const patch of [
      { kind: "wrong" },
      { sessionId: "bad" },
      { workoutName: "" },
      { workoutName: "x".repeat(101) },
      { workoutName: 12 },
      { hostUserId: id(9) },
      { hostDeviceId: id(99) },
    ])
      expect(() =>
        readLobbyInvitation(
          JSON.stringify({
            ...JSON.parse(text),
            payload: { ...JSON.parse(text).payload, ...patch },
          }),
          trusted,
          now,
        ),
      ).toThrow();
    const own = person(1);
    expect(() =>
      createLobbyInvitation(
        { sessionId: id(100), hostUserId: id(1), hostDeviceId: id(11) },
        "x".repeat(101),
        own.credential,
        own.seed,
      ),
    ).toThrow();
  });
  it("known authorization loss immediately clears roster and signing material", async () => {
    const value = setup();
    await value.controller.host("A");
    value.controller.invalidateAuthorization("unauthorized");
    await settle();
    expect(value.controller.getSnapshot()).toMatchObject({
      phase: "unavailable",
      error: "unauthorized",
      members: [],
    });
    expect(value.native.stop).toHaveBeenCalledTimes(1);
    value.controller.setAccount(id(1));
    value.controller.setActive(true);
    value.controller.setOnline(true);
    await value.controller.host("B");
    expect(value.provisioning.prepare).toHaveBeenLastCalledWith({
      online: true,
    });
    value.native.emit({ type: "error", code: "permission_denied" });
    await settle();
    expect(value.controller.getSnapshot().error).toBe("permission_denied");
    const disabled = setup(2, { enabled: undefined });
    disabled.controller.invalidateAuthorization("unauthorized");
    await disabled.controller.selectInvite(invitation());
    expect(disabled.controller.getSnapshot().phase).toBe("disabled");
  });
  it("stale host actions and malformed peers do not destroy other athletes' lobby", async () => {
    const host = setup();
    await host.controller.host("A");
    const guest = setup(2);
    await join(host, guest);
    host.native.emit({
      type: "error",
      peerId: id(12),
      code: "protocol_failed",
    });
    await settle();
    expect(host.controller.getSnapshot().pending).toEqual([]);
    await host.controller.approve(id(12));
    expect(host.controller.getSnapshot()).toMatchObject({
      phase: "hosting",
      error: "approval-failed",
    });
    await host.controller.decline(id(12));
    expect(host.controller.getSnapshot()).toMatchObject({
      phase: "hosting",
      error: "decline-failed",
    });
    const idle = setup(3);
    await idle.controller.approve("missing");
    await idle.controller.decline("missing");
    await idle.controller.reconnect();
    expect(idle.controller.getSnapshot().phase).toBe("idle");
  });
  it("reports transport stop failure, storage close failure and thrown provisioning errors", async () => {
    const stopped = setup();
    await stopped.controller.host("A");
    stopped.native.stop.mockRejectedValueOnce(new Error("native broken"));
    await stopped.controller.cancel();
    expect(stopped.controller.getSnapshot().error).toBe("stop-failed");
    const value = setup();
    await value.controller.host("A");
    value.db.exec("DROP TABLE together_local_closed");
    await value.controller.cancel();
    expect(value.controller.getSnapshot().error).toBe("storage");
    jest.mocked(value.provisioning.prepare).mockRejectedValueOnce("unexpected");
    await value.controller.host("A");
    expect(value.controller.getSnapshot().error).toBe("unavailable");
    jest
      .mocked(value.provisioning.prepare)
      .mockResolvedValueOnce(
        fail({ kind: "together-provisioning", code: "unavailable" }),
      );
    await value.controller.selectInvite(invitation());
    expect(value.controller.getSnapshot().error).toBe("unavailable");
  });
  it("expiry between selection and join stops discovery; selected idle also expires", async () => {
    let time = now;
    const guest = setup(2, { now: () => time });
    await guest.controller.selectInvite(invitation());
    time = now + 60001;
    await guest.controller.join();
    expect(guest.controller.getSnapshot().error).toBe("expired");
    time = now;
    await guest.controller.selectInvite(invitation());
    jest.advanceTimersByTime(60001);
    await settle();
    expect(guest.controller.getSnapshot().error).toBe("expired");
  });
  it("late native failure and rejected late preparation cannot replace fresh state", async () => {
    const host = setup();
    const first = deferred<ReturnType<typeof fail>>();
    jest
      .mocked(host.provisioning.prepare)
      .mockReturnValueOnce(
        first.promise as ReturnType<TogetherProvisioningPort["prepare"]>,
      );
    const abandoned = host.controller.host("A");
    await settle();
    await host.controller.host("B");
    first.resolve(
      fail({ kind: "together-provisioning", code: "unauthorized" }),
    );
    await abandoned;
    expect(host.controller.getSnapshot().selection?.workoutName).toBe("B");
    const oldListener = host.native.listener;
    await host.controller.host("C");
    oldListener?.({ type: "error", code: "native failed" });
    expect(host.controller.getSnapshot().selection?.workoutName).toBe("C");
  });
  it("retries a never-admitted unreachable host and retains owner journal after admitted exit", async () => {
    const host = setup(),
      guest = setup(2);
    await host.controller.host("A");
    await guest.controller.selectInvite(
      host.controller.getSnapshot().invitation!,
    );
    await guest.controller.join();
    jest.advanceTimersByTime(SEARCH_DEADLINE_MS + 1);
    await settle();
    expect(guest.controller.getSnapshot().error).toBe("unreachable-host");
    guest.native.startDiscovery.mockClear();
    await join(host, guest, true);
    expect(guest.controller.getSnapshot().phase).toBe("joined");
    guest.db
      .prepare(
        "INSERT INTO together_owner_journal(account_id,command_id,session_id,execution_id,payload) VALUES(?,?,?,?,?)",
      )
      .run(id(2), id(999), id(100), id(200), '{"own":"work"}');
    await guest.controller.cancel();
    expect(
      guest.db
        .prepare(
          "SELECT payload FROM together_owner_journal WHERE account_id=?",
        )
        .get(id(2)),
    ).toEqual({ payload: '{"own":"work"}' });
    expect(
      guest.db
        .prepare(
          "SELECT count(*) AS total FROM together_local_closed WHERE account_id=?",
        )
        .get(id(2)),
    ).toEqual({ total: 1 });
  });
  it.each(["FRIENDSHIP_NOT_ACCEPTED", "network"])(
    "real provisioning translates %s into explicit host approval, never friend admission",
    async (code) => {
      const db = new DatabaseSync(":memory:");
      databases.push(db);
      const storage = adapter(db);
      const secrets = new Map<string, string>();
      const api: TogetherOfflineApi = {
        trust: async () =>
          ok({ publicKeys: trusted, maxCredentialAgeMs: 86400000 }),
        register: async (proof) =>
          ok(
            signPayload(
              {
                kind: "together-device-v1",
                keyId: "v1",
                userId: proof.payload.userId,
                deviceId: proof.payload.deviceId,
                publicKey: proof.payload.publicKey,
                issuedAt: now,
                expiresAt: now + 600000,
              },
              authority,
            ),
          ),
        friendship: async () =>
          code === "network"
            ? fail({ kind: "api", code: "network", message: "offline" })
            : fail({
                kind: "api",
                code: "unknown",
                status: 403,
                togetherCode: code,
                message: "No accepted friendship",
              }),
      };
      const provisioning = new TogetherProvisioning({
        api,
        db: storage,
        secrets: {
          getItemAsync: async (key) => secrets.get(key) ?? null,
          setItemAsync: async (key, value) => {
            secrets.set(key, value);
          },
        },
        environment: "https://api.test",
        randomBytes: (n) => new Uint8Array(randomBytes(n)),
        now: () => now,
        enabled: true,
      });
      provisioning.setAccount(id(2));
      const host = setup(),
        guest = setup(2, { provisioning, database: storage });
      guest.controller.setOnline(true);
      await host.controller.host("A");
      await join(host, guest);
      expect(guest.controller.getSnapshot()).toMatchObject({
        phase: "pending-approval",
        error: undefined,
      });
      expect(host.controller.getSnapshot().members).toHaveLength(1);
      await host.controller.approve(id(12));
      await settle();
      expect(guest.controller.getSnapshot().phase).toBe("joined");
      await guest.controller.cancel();
      provisioning.dispose();
    },
  );
  it("host reuses a previously learned persistent block to refuse admission and preserves its journal", async () => {
    const db = new DatabaseSync(":memory:");
    databases.push(db);
    const storage = adapter(db),
      secrets = new Map<string, string>();
    const api: TogetherOfflineApi = {
      trust: async () =>
        ok({ publicKeys: trusted, maxCredentialAgeMs: 86400000 }),
      register: async (proof) =>
        ok(
          signPayload(
            {
              kind: "together-device-v1",
              keyId: "v1",
              userId: proof.payload.userId,
              deviceId: proof.payload.deviceId,
              publicKey: proof.payload.publicKey,
              issuedAt: now,
              expiresAt: now + 600000,
            },
            authority,
          ),
        ),
      friendship: async () =>
        fail({
          kind: "api",
          code: "unknown",
          status: 403,
          togetherCode: "FORBIDDEN",
          message: "Blocked",
        }),
    };
    const provisioning = new TogetherProvisioning({
      api,
      db: storage,
      secrets: {
        getItemAsync: async (key) => secrets.get(key) ?? null,
        setItemAsync: async (key, value) => {
          secrets.set(key, value);
        },
      },
      environment: "https://api.test",
      randomBytes: (n) => new Uint8Array(randomBytes(n)),
      now: () => now,
      enabled: true,
    });
    provisioning.setAccount(id(1));
    expect(
      await provisioning.friendship(id(2), { online: true }),
    ).toMatchObject({ error: { code: "unauthorized" } });
    const host = setup(1, { provisioning, database: storage }),
      guest = setup(2);
    await host.controller.host("A");
    db.prepare(
      "INSERT INTO together_owner_journal(account_id,command_id,session_id,execution_id,payload) VALUES(?,?,?,?,?)",
    ).run(id(1), id(999), id(100), id(200), '{"own":"work"}');
    await join(host, guest, true);
    expect(host.controller.getSnapshot().members).toEqual([
      { userId: id(1), host: true },
    ]);
    expect(host.controller.getSnapshot().pending).toEqual([]);
    expect(guest.controller.getSnapshot().phase).not.toBe("joined");
    expect(host.native.disconnect).toHaveBeenCalledWith(id(12));
    await host.controller.cancel();
    expect(
      db
        .prepare(
          "SELECT payload FROM together_owner_journal WHERE account_id=?",
        )
        .get(id(1)),
    ).toEqual({ payload: '{"own":"work"}' });
    provisioning.dispose();
  });
  async function probe(
    host: ReturnType<typeof setup>,
    guest: ReturnType<typeof setup>,
    endpointId = "nearby",
  ) {
    const sessionId = JSON.parse(host.controller.getSnapshot().invitation!)
      .payload.sessionId;
    const peerId = `probe-${endpointId}`;
    host.native.targets.set(peerId, {
      native: guest.native,
      peerId: "probe-host",
    });
    guest.native.targets.set("probe-host", { native: host.native, peerId });
    guest.native.emit({ type: "discovered", endpointId, lobbyId: sessionId });
    await settle();
    host.native.emit({ type: "connected", peerId, incoming: true });
    guest.native.emit({
      type: "connected",
      peerId: "probe-host",
      incoming: false,
    });
    await settle();
    return sessionId;
  }
  it("open browsing authenticates host summaries without sharing visitor identity or recording consent", async () => {
    const host = setup(),
      guest = setup(2);
    await host.controller.host("Open workout", "open");
    await guest.controller.browse();
    const sessionId = await probe(host, guest);
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "browsing",
      discovered: [
        {
          sessionId,
          hostUserId: id(1),
          workoutName: "Open workout",
          memberCount: 1,
        },
      ],
    });
    expect(guest.provisioning.friendship).not.toHaveBeenCalled();
    expect(host.controller.getSnapshot().pending).toEqual([]);
    expect(host.controller.getSnapshot().members).toHaveLength(1);
    for (const [, frame] of guest.native.send.mock.calls)
      expect(JSON.parse(frame)).toEqual({
        kind: "together-probe-v1",
        nonce: expect.any(String),
      });
    await guest.controller.selectDiscovered(sessionId);
    expect(guest.controller.getSnapshot().phase).toBe("selected");
    expect(guest.provisioning.friendship).not.toHaveBeenCalled();
    await guest.controller.join();
    await settle();
    expect(guest.controller.getSnapshot().phase).toBe("pending-approval");
    await host.controller.approve(
      host.controller.getSnapshot().pending[0].peerId,
    );
    await settle();
    expect(guest.controller.getSnapshot().phase).toBe("joined");
    // One discovery and one connect, from the search through to the session.
    expect(guest.native.startDiscovery).toHaveBeenCalledTimes(1);
    expect(guest.native.connect).toHaveBeenCalledTimes(1);
    expect(guest.native.stop).not.toHaveBeenCalled();
    // From here the link belongs to the session: leaving stops it.
    await guest.controller.cancel();
    expect(guest.native.stop).toHaveBeenCalledTimes(1);
  });
  describe("joining what the search found (PER-249)", () => {
    async function found(audience: "open" | "friends" = "open") {
      const host = setup(),
        guest = setup(2, { friendIds: jest.fn(async () => [id(1)]) });
      // Outlives the time a card may stay open.
      for (const side of [host, guest]) {
        const { credential, seed, ...rest } = side.identity;
        jest.mocked(side.provisioning.prepare).mockImplementation(async () =>
          ok({
            ...rest,
            seed: seed.slice(),
            credential: signPayload(
              { ...credential.payload, expiresAt: now + 600_000 },
              authority,
            ),
          }),
        );
      }
      jest
        .mocked(guest.provisioning.friendship)
        .mockResolvedValue(ok(friendship(2)));
      await host.controller.host("A", audience);
      await guest.controller.browse();
      const sessionId = await probe(host, guest);
      await settle();
      await guest.controller.selectDiscovered(sessionId);
      return { host, guest, sessionId, peerId: guest.identity.deviceId };
    }
    it("a training partner joins over the connection that found the host", async () => {
      const { host, guest } = await found("friends");
      await guest.controller.join();
      await settle();
      expect(guest.controller.getSnapshot().phase).toBe("joined");
      expect(host.controller.getSnapshot().members).toHaveLength(2);
      expect(guest.native.connect).toHaveBeenCalledTimes(1);
      expect(guest.native.startDiscovery).toHaveBeenCalledTimes(1);
    });
    it("an older host closes after its summary: the join connects again without a second discovery", async () => {
      const { host, guest, peerId } = await found();
      guest.native.emit({ type: "disconnected", peerId: "probe-host" });
      host.native.emit({ type: "disconnected", peerId });
      await guest.controller.join();
      await settle();
      expect(guest.controller.getSnapshot().phase).toBe("connecting");
      expect(guest.native.startDiscovery).toHaveBeenCalledTimes(1);
      expect(guest.native.connect).toHaveBeenCalledTimes(2);
      host.native.emit({ type: "connected", peerId, incoming: true });
      guest.native.emit({
        type: "connected",
        peerId: "probe-host",
        incoming: false,
      });
      await settle();
      expect(guest.controller.getSnapshot().phase).toBe("joined");
    });
    it("a kept connection that dies as the join starts is connected again", async () => {
      const { guest } = await found();
      guest.native.targets.clear();
      await guest.controller.join();
      expect(guest.controller.getSnapshot().phase).toBe("connecting");
      guest.native.emit({
        type: "error",
        code: "read_failed",
        peerId: "probe-host",
      });
      guest.native.emit({ type: "disconnected", peerId: "probe-host" });
      expect(guest.controller.getSnapshot().phase).toBe("searching");
      await jest.advanceTimersByTimeAsync(CONNECT_RETRY_MS);
      expect(guest.native.connect).toHaveBeenCalledTimes(2);
      expect(guest.controller.getSnapshot().phase).toBe("connecting");
    });
    it("a card left open past its limit stops the radio; Join then searches afresh", async () => {
      const { guest } = await found();
      await jest.advanceTimersByTimeAsync(SELECTED_DEADLINE_MS);
      expect(guest.native.stop).toHaveBeenCalledTimes(1);
      expect(guest.controller.getSnapshot().phase).toBe("selected");
      await guest.controller.join();
      expect(guest.native.startDiscovery).toHaveBeenCalledTimes(2);
      expect(guest.controller.getSnapshot().phase).toBe("searching");
    });
    it("a radio failure while the card is open keeps the card; Join searches afresh", async () => {
      const { guest } = await found();
      guest.native.emit({ type: "error", code: "discovery_failed" });
      await settle();
      expect(guest.controller.getSnapshot().phase).toBe("selected");
      await guest.controller.join();
      expect(guest.native.startDiscovery).toHaveBeenCalledTimes(2);
    });
    it("a host that went out of range while the card was open is searched for afresh", async () => {
      const { guest } = await found();
      guest.native.emit({ type: "disconnected", peerId: "probe-host" });
      guest.native.emit({ type: "lost", endpointId: "nearby" });
      await guest.controller.join();
      await settle();
      expect(guest.native.stop).toHaveBeenCalledTimes(1);
      expect(guest.native.startDiscovery).toHaveBeenCalledTimes(2);
      expect(guest.controller.getSnapshot().phase).toBe("searching");
    });
    it("a link that drops while waiting to be let in is reported, and does not rejoin by itself", async () => {
      const report = jest.fn();
      const host = setup(),
        guest = setup(2, { report });
      await host.controller.host("A");
      await join(host, guest);
      expect(guest.controller.getSnapshot().phase).toBe("pending-approval");
      guest.native.emit({ type: "disconnected", peerId: "host" });
      expect(report).toHaveBeenCalledWith(
        expect.objectContaining({ stage: "admission", code: "disconnected" }),
      );
      const searches = guest.native.startDiscovery.mock.calls.length;
      await jest.advanceTimersByTimeAsync(REJOIN_RETRY_MS * 2);
      expect(guest.native.startDiscovery).toHaveBeenCalledTimes(searches);
    });
    it("a radio failure while browsing ends the search with its code", async () => {
      const report = jest.fn();
      const guest = setup(2, { report });
      await guest.controller.browse();
      guest.native.emit({ type: "error", code: "discovery_failed" });
      expect(guest.controller.getSnapshot()).toMatchObject({
        phase: "unavailable",
        error: "discovery_failed",
      });
      expect(report).toHaveBeenCalledWith(
        expect.objectContaining({ stage: "discover" }),
      );
    });
    it("cancelling while the join waits for a refresh stops the search and never joins", async () => {
      const { guest } = await found();
      guest.native.targets.clear();
      // The host went quiet; its loss leaves the search nothing to hand over.
      guest.native.emit({ type: "lost", endpointId: "nearby" });
      const joining = guest.controller.join();
      await guest.controller.cancel();
      await joining;
      await settle();
      expect(guest.controller.getSnapshot().phase).toBe("idle");
      expect(guest.native.stop).toHaveBeenCalled();
    });
  });
  describe("a join keeps searching until its deadline (PER-249)", () => {
    async function joining() {
      const report = jest.fn();
      const guest = setup(2, {
        report,
        sdkErrors: {
          clear: jest.fn(),
          recent: () => [
            { transport: "nearby", domain: "com.google.nearby", code: 13 },
          ],
        },
      });
      await guest.controller.selectInvite(invitation());
      await guest.controller.join();
      const find = (endpointId: string) =>
        guest.native.emit({
          type: "discovered",
          endpointId,
          lobbyId: id(100),
        });
      const fail = (peerId: string) => {
        guest.native.emit({ type: "error", code: "connect_failed", peerId });
        guest.native.emit({ type: "disconnected", peerId });
      };
      return { guest, report, find, fail };
    }
    it("a failed connect is not the end: a new endpoint is used at once, a known one after a pause", async () => {
      const { guest, report, find, fail } = await joining();
      find("one");
      fail("p1");
      expect(guest.controller.getSnapshot().phase).toBe("searching");
      find("two");
      expect(guest.native.connect.mock.calls).toEqual([["one"], ["two"]]);
      fail("p2");
      await jest.advanceTimersByTimeAsync(CONNECT_RETRY_MS);
      expect(guest.native.connect).toHaveBeenCalledTimes(3);
      expect(report).not.toHaveBeenCalled();
      guest.native.emit({ type: "connected", peerId: "p3", incoming: false });
      // The search deadline passing does not touch a connection under way.
      await jest.advanceTimersByTimeAsync(CONNECT_RETRY_MS);
      expect(guest.controller.getSnapshot().phase).toBe("connecting");
    });
    it("no host found by the deadline is reported as a discovery failure, once", async () => {
      const { guest, report } = await joining();
      await jest.advanceTimersByTimeAsync(SEARCH_DEADLINE_MS + 1);
      expect(guest.controller.getSnapshot()).toMatchObject({
        phase: "unavailable",
        error: "unreachable-host",
      });
      expect(report).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenCalledWith(
        expect.objectContaining({
          stage: "discover",
          code: "unreachable-host",
        }),
      );
    });
    it("a host that disappears during the pause is not connected again; found again, it is", async () => {
      const { guest, find, fail } = await joining();
      find("one");
      fail("p1");
      guest.native.emit({ type: "lost", endpointId: "one" });
      await jest.advanceTimersByTimeAsync(CONNECT_RETRY_MS);
      expect(guest.native.connect).toHaveBeenCalledTimes(1);
      expect(guest.controller.getSnapshot().phase).toBe("searching");
      find("one");
      expect(guest.native.connect).toHaveBeenCalledTimes(2);
    });
    it("cancelling a connect that fails later leaves the lobby idle, with nothing reported or retried", async () => {
      const { guest, report, find } = await joining();
      let reject!: (error: Error) => void;
      guest.native.connect.mockImplementationOnce(
        () => new Promise((_, no) => (reject = no)),
      );
      find("one");
      await guest.controller.cancel();
      reject(new Error("connect_failed"));
      await jest.advanceTimersByTimeAsync(SEARCH_DEADLINE_MS);
      expect(guest.controller.getSnapshot()).toMatchObject({ phase: "idle" });
      expect(guest.controller.getSnapshot().error).toBeUndefined();
      expect(guest.native.connect).toHaveBeenCalledTimes(1);
      expect(report).not.toHaveBeenCalled();
    });
    it.each(["event first", "rejection first"])(
      "one failure told twice, by the native event and by the connect promise, is one failed connect (%s)",
      async (order) => {
        const { guest, find, fail } = await joining();
        let reject!: (error: Error) => void;
        guest.native.connect.mockImplementationOnce(
          () => new Promise((_, no) => (reject = no)),
        );
        find("one");
        if (order === "event first") fail("p1");
        reject(new Error("connect_failed"));
        await settle();
        if (order === "rejection first") fail("p1");
        await settle();
        expect(guest.controller.getSnapshot().phase).toBe("searching");
        await jest.advanceTimersByTimeAsync(CONNECT_RETRY_MS);
        expect(guest.native.connect).toHaveBeenCalledTimes(2);
        expect(guest.controller.getSnapshot().phase).toBe("connecting");
      },
    );
    it("a connect that failed and rejects late does not disturb the next one", async () => {
      const { guest, find, fail } = await joining();
      let reject!: (error: Error) => void;
      guest.native.connect.mockImplementationOnce(
        () => new Promise((_, no) => (reject = no)),
      );
      find("one");
      fail("p1");
      find("two");
      reject(new Error("connect_failed"));
      await settle();
      expect(guest.controller.getSnapshot().phase).toBe("connecting");
      guest.native.emit({ type: "connected", peerId: "p2", incoming: false });
      await settle();
      expect(guest.controller.getSnapshot().phase).toBe("connecting");
      expect(guest.native.connect.mock.calls).toEqual([["one"], ["two"]]);
    });
    describe.each([
      ["lan", "nearby"],
      ["nearby", "lan"],
    ] as const)("%s wins the race and %s rejects late", (winner, loser) => {
      it.each([
        ["pending-approval", false],
        ["joined", true],
      ] as const)("a guest in %s keeps its session", async (phase, friend) => {
        const sides = { lan: new Native(), nearby: new Native() };
        const report = jest.fn();
        const host = setup(),
          guest = setup(2, {
            report,
            native: dualTransport(
              { name: "lan", native: sides.lan },
              { name: "nearby", native: sides.nearby },
            ),
          });
        if (friend)
          jest
            .mocked(guest.provisioning.friendship)
            .mockResolvedValue(ok(friendship(2)));
        await host.controller.host("A");
        await guest.controller.selectInvite(
          host.controller.getSnapshot().invitation!,
        );
        await guest.controller.join();
        const lobbyId = host.controller.getSnapshot().sessionId!;
        const peerId = guest.identity.deviceId;
        const won = sides[winner];
        let reject!: (error: Error) => void;
        sides[loser].connect.mockImplementationOnce(
          () => new Promise((_, no) => (reject = no)),
        );
        host.native.targets.set(peerId, { native: won, peerId: "host" });
        won.targets.set("host", { native: host.native, peerId });
        // The loser is found first and hangs; the winner is tried beside it.
        sides[loser].emit({ type: "discovered", endpointId: "a", lobbyId });
        await jest.advanceTimersByTimeAsync(SECONDARY_DISCOVERY_DELAY_MS);
        won.emit({ type: "discovered", endpointId: "b", lobbyId });
        await jest.advanceTimersByTimeAsync(FALLBACK_AFTER_MS);
        expect(won.connect).toHaveBeenCalledWith("b");
        host.native.emit({ type: "connected", peerId, incoming: true });
        won.emit({ type: "connected", peerId: "host", incoming: false });
        await settle();
        expect(guest.controller.getSnapshot().phase).toBe(phase);
        reject(new Error("connect_failed"));
        await settle();
        expect(guest.controller.getSnapshot()).toMatchObject({ phase });
        expect(guest.controller.getSnapshot().error).toBeUndefined();
        expect(won.stop).not.toHaveBeenCalled();
        expect(won.disconnect).not.toHaveBeenCalled();
        expect(report).not.toHaveBeenCalled();
      });
    });
    it("a closure without a code counts as a failed connect", async () => {
      const { guest, find } = await joining();
      find("one");
      guest.native.emit({ type: "connected", peerId: "p1", incoming: false });
      guest.native.emit({ type: "disconnected", peerId: "p1" });
      expect(guest.controller.getSnapshot().phase).toBe("searching");
    });
    it("at the deadline the join fails with what the connect said, and the SDK's own error is reported", async () => {
      const { guest, report, find, fail } = await joining();
      guest.native.connect.mockImplementation(async () => {
        fail("p");
      });
      find("one");
      await jest.advanceTimersByTimeAsync(SEARCH_DEADLINE_MS + 1);
      expect(guest.controller.getSnapshot()).toMatchObject({
        phase: "unavailable",
        error: "connect_failed",
      });
      expect(report.mock.calls).toEqual([
        [
          {
            mode: "lan",
            stage: "connect",
            code: "connect_failed",
            sdk: [
              { transport: "nearby", domain: "com.google.nearby", code: 13 },
            ],
          },
        ],
      ]);
      const attempts = guest.native.connect.mock.calls.length;
      await jest.advanceTimersByTimeAsync(SEARCH_DEADLINE_MS);
      expect(guest.native.connect).toHaveBeenCalledTimes(attempts);
    });
  });
  describe("the 9 Dec drop: the host's phone locks or leaves the app (PER-249)", () => {
    async function pair() {
      const host = setup(),
        guest = setup(2);
      await host.controller.host("A");
      await join(host, guest, true);
      expect(guest.controller.getSnapshot().phase).toBe("joined");
      const sessionId = guest.controller.getSnapshot().sessionId!;
      return { host, guest, sessionId, peerId: guest.identity.deviceId };
    }
    /** What the guest's Android phone logged: the host closed the socket. */
    const hostGone = (guest: ReturnType<typeof setup>) => {
      guest.native.emit({
        type: "error",
        code: "read_failed",
        peerId: "host",
      });
      guest.native.emit({ type: "disconnected", peerId: "host" });
      guest.native.emit({ type: "lost", endpointId: "nearby" });
    };
    it("an idle session stays connected: both phones speak well inside the 30 s native read deadline", async () => {
      const { host, guest } = await pair();
      host.native.send.mockClear();
      guest.native.send.mockClear();
      for (let i = 1; i <= 2; i++) {
        await jest.advanceTimersByTimeAsync(20_000);
        await settle();
        expect(host.native.send.mock.calls.length).toBeGreaterThanOrEqual(i);
        expect(guest.native.send.mock.calls.length).toBeGreaterThanOrEqual(i);
      }
      expect(guest.controller.getSnapshot().phase).toBe("joined");
    });
    it("the guest keeps looking after the first search ends, and is back in when the host's phone is opened again", async () => {
      const { host, guest, sessionId, peerId } = await pair();
      host.controller.setActive(false);
      await settle();
      expect(host.native.stop).toHaveBeenCalled();
      hostGone(guest);
      await jest.advanceTimersByTimeAsync(1_000);
      expect(guest.controller.getSnapshot().phase).toBe("searching");
      await jest.advanceTimersByTimeAsync(SEARCH_DEADLINE_MS);
      expect(guest.controller.getSnapshot()).toMatchObject({
        phase: "reconnecting",
        error: "unreachable-host",
      });
      // Before PER-249 it stopped here for good. Five minutes locked:
      await jest.advanceTimersByTimeAsync(5 * 60_000);
      expect(guest.controller.getSnapshot().members).toHaveLength(2);
      host.controller.setActive(true);
      await settle();
      expect(host.controller.getSnapshot().phase).toBe("hosting");
      while (guest.controller.getSnapshot().phase !== "searching")
        await jest.advanceTimersByTimeAsync(1_000);
      guest.native.emit({
        type: "discovered",
        endpointId: "back",
        lobbyId: sessionId,
      });
      host.native.emit({ type: "connected", peerId, incoming: true });
      guest.native.emit({ type: "connected", peerId: "host", incoming: false });
      await settle();
      expect(guest.controller.getSnapshot().phase).toBe("joined");
    });
    it("a host that cannot start again on return (Wi-Fi not up yet) tries again by itself", async () => {
      const { host } = await pair();
      host.controller.setActive(false);
      await settle();
      host.native.startHost.mockRejectedValueOnce(
        new Error("wifi_unavailable"),
      );
      host.controller.setActive(true);
      await settle();
      expect(host.controller.getSnapshot().phase).toBe("reconnecting");
      await jest.advanceTimersByTimeAsync(REJOIN_RETRY_MS);
      await settle();
      expect(host.controller.getSnapshot().phase).toBe("hosting");
    });
    it("stops looking once the host has ended the session, and while this app is in the background", async () => {
      const ended = await pair();
      await ended.host.controller.shared.close("finish_all");
      await settle();
      hostGone(ended.guest);
      await jest.advanceTimersByTimeAsync(1_000 + SEARCH_DEADLINE_MS);
      const searches = ended.guest.native.startDiscovery.mock.calls.length;
      await jest.advanceTimersByTimeAsync(5 * 60_000);
      expect(ended.guest.native.startDiscovery).toHaveBeenCalledTimes(searches);

      const away = await pair();
      hostGone(away.guest);
      away.guest.controller.setActive(false);
      await settle();
      const before = away.guest.native.startDiscovery.mock.calls.length;
      await jest.advanceTimersByTimeAsync(5 * 60_000);
      expect(away.guest.native.startDiscovery).toHaveBeenCalledTimes(before);
    });
  });
  it("advertises the start, plan and a session code; a typed code selects the discovered host (PER-60)", async () => {
    const host = setup(),
      guest = setup(2);
    const plan = [{ name: "Squat", sets: 3, reps: 5 }];
    await host.controller.host("Open workout", "open", {
      startedAt: now - 60_000,
      plan,
    });
    const hosted = host.controller.getSnapshot();
    expect(hosted.invitationCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(hosted.selection).toMatchObject({ startedAt: now - 60_000, plan });
    expect(JSON.parse(hosted.invitation!).payload).toMatchObject({
      code: hosted.invitationCode,
      startedAt: now - 60_000,
      plan,
    });
    await guest.controller.browse();
    const sessionId = await probe(host, guest);
    expect(guest.controller.getSnapshot().discovered).toEqual([
      expect.objectContaining({
        sessionId,
        code: hosted.invitationCode,
        startedAt: now - 60_000,
        plan,
      }),
    ]);
    await expect(guest.controller.selectCode("ZZZ-ZZZ")).rejects.toThrow(
      "code-not-found",
    );
    expect(guest.controller.getSnapshot().phase).toBe("browsing");
    await guest.controller.selectCode(
      `${hosted.invitationCode!.slice(0, 3).toLowerCase()}-${hosted.invitationCode!.slice(3)}`,
    );
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "selected",
      selection: { hostUserId: id(1), startedAt: now - 60_000, plan },
    });
    const other = setup(3);
    await other.controller.selectInvite(hosted.invitation!);
    expect(other.controller.getSnapshot().selection).toMatchObject({
      startedAt: now - 60_000,
      plan,
    });
  });
  it("friends hosts answer a search with only an anonymous hint and reject missing friendship before connecting", async () => {
    const host = setup(),
      guest = setup(2);
    await host.controller.host("Friends", "friends");
    const invite = JSON.parse(host.controller.getSnapshot().invitation!);
    expect(invite.payload.audience).toBe("friends");
    // A guest without partner search (an older build) ignores the hint.
    await guest.controller.browse();
    await probe(host, guest);
    expect(guest.controller.getSnapshot().discovered).toEqual([]);
    expect(host.native.send).toHaveBeenCalledTimes(1);
    const hint = host.native.send.mock.calls[0][1];
    expect(Object.keys(JSON.parse(hint)).sort()).toEqual([
      "kind",
      "nonce",
      "tag",
    ]);
    expect(JSON.parse(hint).kind).toBe("together-friends-hint-v1");
    for (const secret of [
      id(1),
      invite.payload.sessionId,
      invite.payload.hostDeviceId,
      "Friends",
    ])
      expect(hint).not.toContain(secret);
    expect(guest.native.send).toHaveBeenCalledTimes(1);
    await guest.controller.cancel();
    guest.native.connect.mockClear();
    await guest.controller.selectInvite(
      host.controller.getSnapshot().invitation!,
    );
    await guest.controller.join();
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "unavailable",
      error: "friendship-required",
    });
    expect(guest.native.connect).not.toHaveBeenCalled();
    expect(host.controller.getSnapshot().pending).toEqual([]);
  });
  it("a training partner's search finds a Training partners host and joins through friend admission (Brad, 3 Nov)", async () => {
    const friendIds = jest.fn(async () => [id(5), id(1)]);
    const host = setup(),
      guest = setup(2, { friendIds });
    jest
      .mocked(guest.provisioning.friendship)
      .mockResolvedValue(ok(friendship(2)));
    await host.controller.host("Partners", "friends");
    await guest.controller.browse();
    const sessionId = await probe(host, guest);
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "browsing",
      discovered: [
        {
          sessionId,
          hostUserId: id(1),
          workoutName: "Partners",
          memberCount: 1,
        },
      ],
    });
    expect(friendIds).toHaveBeenCalledWith(id(2));
    expect(guest.provisioning.friendship).toHaveBeenCalledTimes(1);
    expect(guest.provisioning.friendship).toHaveBeenCalledWith(id(1), {
      online: false,
    });
    expect(
      guest.native.send.mock.calls.map(([, f]) => JSON.parse(f).kind),
    ).toEqual([
      "together-probe-v1",
      "together-friends-challenge-v1",
      "together-friends-proof-v1",
    ]);
    expect(
      host.native.send.mock.calls.map(([, f]) => JSON.parse(f).kind),
    ).toEqual([
      "together-friends-hint-v1",
      "together-friends-response-v1",
      "together-friends-summary-v1",
    ]);
    // Over the air: no guest identity, no proof, no workout in clear.
    for (const [, f] of [
      ...guest.native.send.mock.calls,
      ...host.native.send.mock.calls,
    ])
      for (const clear of [id(2), "together-friendship-v1", "Partners"])
        expect(f).not.toContain(clear);
    await guest.controller.selectDiscovered(sessionId);
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "selected",
      audience: "friends",
    });
    await guest.controller.join();
    const peerId = guest.identity.deviceId;
    host.native.targets.set(peerId, { native: guest.native, peerId: "host" });
    guest.native.targets.set("host", { native: host.native, peerId });
    guest.native.emit({
      type: "discovered",
      endpointId: "real",
      lobbyId: sessionId,
    });
    await settle();
    host.native.emit({ type: "connected", peerId, incoming: true });
    guest.native.emit({ type: "connected", peerId: "host", incoming: false });
    await settle();
    // Friend admission: no host approval, and the search's proof is reused.
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "joined",
      members: [
        { userId: id(1), host: true },
        { userId: id(2), host: false },
      ],
    });
    expect(host.controller.getSnapshot().pending).toEqual([]);
    expect(guest.provisioning.friendship).toHaveBeenCalledTimes(1);
  });
  it("a non-partner's search finds no Training partners host and never asks for a proof", async () => {
    const friendIds = jest.fn(async () => [id(5)]);
    const host = setup(),
      guest = setup(2, { friendIds });
    await host.controller.host("Partners", "friends");
    await guest.controller.browse();
    await probe(host, guest);
    expect(guest.controller.getSnapshot().discovered).toEqual([]);
    expect(guest.provisioning.friendship).not.toHaveBeenCalled();
    expect(host.native.send).toHaveBeenCalledTimes(1);
    expect(guest.native.send).toHaveBeenCalledTimes(1);
    expect(friendIds).toHaveBeenCalledTimes(1);
  });
  it("a partner this phone has blocked is never asked for a proof, so its host stays unlisted", async () => {
    const host = setup(),
      guest = setup(2, {
        friendIds: jest.fn(async () => [id(1)]),
        deniedPairs: () => [[id(2), id(1)]],
      });
    jest
      .mocked(guest.provisioning.friendship)
      .mockResolvedValue(ok(friendship(2)));
    await host.controller.host("Partners", "friends");
    await guest.controller.browse();
    await probe(host, guest);
    expect(guest.controller.getSnapshot().discovered).toEqual([]);
    expect(guest.provisioning.friendship).not.toHaveBeenCalled();
    expect(JSON.parse(host.native.send.mock.calls[0][1]).kind).toBe(
      "together-friends-hint-v1",
    );
    expect(
      guest.native.send.mock.calls.map(([, f]) => JSON.parse(f).kind),
    ).toEqual(["together-probe-v1", "together-friends-challenge-v1"]);
  });
  it("Join fetches a fresh proof when the one that found the host has expired", async () => {
    let clock = now;
    const host = setup(),
      guest = setup(2, {
        now: () => clock,
        friendIds: jest.fn(async () => [id(1)]),
      });
    const shortLived = signPayload(
      {
        ...friendship(2).payload,
        expiresAt: now + 16000,
      },
      authority,
    );
    jest
      .mocked(guest.provisioning.friendship)
      .mockResolvedValueOnce(ok(shortLived))
      .mockResolvedValue(ok(friendship(2)));
    await host.controller.host("Partners", "friends");
    await guest.controller.browse();
    const sessionId = await probe(host, guest);
    await guest.controller.selectDiscovered(sessionId);
    clock = now + 17000;
    await guest.controller.join();
    expect(guest.provisioning.friendship).toHaveBeenCalledTimes(2);
    expect(guest.controller.getSnapshot().phase).toBe("connecting");
  });
  it("a Training partners host answers a forged, expired, other-pair or blocked proof with no summary", async () => {
    const host = setup(1, { deniedPairs: () => [[id(1), id(4)]] });
    await host.controller.host("Partners", "friends");
    const proof = (
      users: [string, string],
      expiresAt = now + 60000,
      key = authority,
    ) =>
      signPayload(
        {
          kind: "together-friendship-v1" as const,
          keyId: "v1",
          users,
          issuedAt: now - 100,
          expiresAt,
        },
        key,
      );
    const sessionId = JSON.parse(host.controller.getSnapshot().invitation!)
      .payload.sessionId;
    let socket = 0;
    /** One raw socket to the host: send `frames`, return what the host sent back. */
    const raw = async (frames: string[]) => {
      const peerId = `raw-${++socket}`;
      host.native.send.mockClear();
      host.native.disconnect.mockClear();
      host.native.emit({ type: "connected", peerId, incoming: true });
      for (const frame of frames) {
        host.native.emit({ type: "frame", peerId, frame });
        await settle();
      }
      return { peerId, replies: host.native.send.mock.calls.map(([, f]) => f) };
    };
    /** The guest side of a full partners exchange, carrying `friendship`. */
    const ask = async (friendship: unknown) => {
      const peerId = `raw-${++socket}`;
      host.native.send.mockClear();
      host.native.disconnect.mockClear();
      host.native.emit({ type: "connected", peerId, incoming: true });
      const nonce = randomBytes(32).toString("base64url");
      const said: string[] = [];
      const say = async (frame: string) => {
        said.push(frame);
        host.native.emit({ type: "frame", peerId, frame });
        await settle();
        return host.native.send.mock.calls.at(-1)![1];
      };
      const hint = await say(
        JSON.stringify({ kind: "together-probe-v1", nonce }),
      );
      expect(JSON.parse(hint).kind).toBe("together-friends-hint-v1");
      const g = new FriendsGuestExchange({
        nonce,
        sessionId,
        friendId: id(1),
        trustedKeys: trusted,
        randomBytes,
        now: () => now,
      });
      g.accept(await say(g.challenge()));
      expect(host.native.disconnect).not.toHaveBeenCalled();
      await say(g.proof(friendship as Signed<FriendshipEvidence>));
      const replies = host.native.send.mock.calls.slice(2).map(([, f]) => f);
      // Refused: closed with nothing. Accepted: kept open for the join.
      if (replies.length) expect(host.native.disconnect).not.toHaveBeenCalled();
      else expect(host.native.disconnect).toHaveBeenCalledWith(peerId);
      return { said, replies, summary: () => g.summary(replies[0]) };
    };
    for (const bad of [
      proof([id(1), id(2)], now + 60000, new Uint8Array(32).fill(9)),
      proof([id(1), id(2)], now - 1),
      proof([id(2), id(3)]),
      proof([id(1), id(1)]),
      proof([id(1), id(4)]),
      { payload: { users: [id(1), id(2)] } },
      null,
    ])
      expect((await ask(bad)).replies).toEqual([]);
    // The previous unsealed form, and a proof before any challenge, get nothing.
    const nonce = randomBytes(32).toString("base64url");
    const probeFrame = JSON.stringify({ kind: "together-probe-v1", nonce });
    for (const second of [
      JSON.stringify({
        kind: "together-friends-probe-v1",
        nonce,
        friendship: proof([id(1), id(2)]),
      }),
      JSON.stringify({ kind: "together-friends-proof-v1", nonce, sealed: "" }),
    ]) {
      const { peerId, replies } = await raw([probeFrame, second]);
      expect(replies.map((f) => JSON.parse(f).kind)).toEqual([
        "together-friends-hint-v1",
      ]);
      expect(host.native.disconnect).toHaveBeenCalledWith(peerId);
    }
    // A captured valid exchange replayed on a new socket, same nonce and
    // challenge: the host's fresh ephemeral makes the old proof unreadable.
    const valid = await ask(proof([id(2), id(1)]));
    expect(valid.replies).toHaveLength(1);
    const replay = await raw(valid.said);
    expect(replay.replies.map((f) => JSON.parse(f).kind)).toEqual([
      "together-friends-hint-v1",
      "together-friends-response-v1",
    ]);
    expect(host.native.disconnect).toHaveBeenCalledWith(replay.peerId);
    // One probe per socket: a second plain probe after the hint gets nothing.
    const again = await raw([probeFrame, probeFrame]);
    expect(again.replies).toHaveLength(1);
    expect(host.native.disconnect).toHaveBeenCalledWith(again.peerId);
    // The control: the valid exchange's sealed summary opens for its guest only.
    expect(JSON.parse(valid.summary()).payload).toMatchObject({
      kind: "together-summary-v1",
      audience: "friends",
      workoutName: "Partners",
    });
    expect(host.controller.getSnapshot()).toMatchObject({
      phase: "hosting",
      pending: [],
    });
  });
  it("a failed partner lookup still lists open hosts and does not fail the search", async () => {
    const open = setup(),
      partners = setup(3),
      guest = setup(2, {
        friendIds: jest.fn(async () => Promise.reject(new Error("offline"))),
      });
    await open.controller.host("Open workout", "open");
    await partners.controller.host("Partners", "friends");
    await guest.controller.browse();
    await probe(partners, guest, "partners");
    const sessionId = await probe(open, guest, "open");
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "browsing",
      error: undefined,
      discovered: [{ sessionId, workoutName: "Open workout" }],
    });
    expect(guest.provisioning.friendship).not.toHaveBeenCalled();
  });
  it("private hosts never disclose summary; their invite token admits only through normal approval", async () => {
    const host = setup(),
      guest = setup(2);
    await host.controller.host("Private");
    const invite = JSON.parse(
      host.controller.getSnapshot().invitation!,
    ).payload;
    expect(invite).toMatchObject({
      kind: "together-invitation-v2",
      audience: "invite-only",
      invitationToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    });
    await guest.controller.browse();
    await probe(host, guest);
    expect(guest.controller.getSnapshot().discovered).toEqual([]);
    expect(host.native.send).not.toHaveBeenCalled();
    await guest.controller.cancel();
    guest.native.startDiscovery.mockClear();
    await join(host, guest);
    expect(guest.controller.getSnapshot().phase).toBe("pending-approval");
  });
  it("forged summaries and replayed nonces never reach discovery UI", async () => {
    const host = setup(),
      guest = setup(2);
    await host.controller.host("Open", "open");
    await guest.controller.browse();
    const sessionId = await probe(host, guest);
    const frame = host.native.send.mock.calls[0][1];
    await guest.controller.browse();
    guest.native.emit({
      type: "discovered",
      endpointId: "evil",
      lobbyId: sessionId,
    });
    guest.native.emit({ type: "connected", peerId: "evil", incoming: false });
    guest.native.emit({ type: "frame", peerId: "evil", frame });
    await settle();
    expect(guest.controller.getSnapshot().discovered).toEqual([]);
    guest.native.emit({
      type: "discovered",
      endpointId: "forged",
      lobbyId: sessionId,
    });
    guest.native.emit({ type: "connected", peerId: "forged", incoming: false });
    const envelope = JSON.parse(frame);
    envelope.payload.nonce = JSON.parse(
      guest.native.send.mock.calls.at(-1)![1],
    ).nonce;
    envelope.payload.workoutName = "forged";
    guest.native.emit({
      type: "frame",
      peerId: "forged",
      frame: JSON.stringify(envelope),
    });
    await settle();
    expect(guest.controller.getSnapshot().discovered).toEqual([]);
  });
  it("filters known denied host pairs and removes lost or expired summaries", async () => {
    let clock = now;
    const host = setup(),
      guest = setup(2, { now: () => clock });
    await host.controller.host("Open", "open");
    await guest.controller.browse();
    await probe(host, guest);
    expect(guest.controller.getSnapshot().discovered).toHaveLength(1);
    guest.native.emit({ type: "lost", endpointId: "nearby" });
    expect(guest.controller.getSnapshot().discovered).toHaveLength(0);
    await probe(host, guest, "another");
    clock += 16000;
    jest.advanceTimersByTime(1000);
    expect(guest.controller.getSnapshot().discovered).toHaveLength(0);
    const denied = setup(3, { deniedPairs: () => [[id(1), id(3)]] });
    await denied.controller.browse();
    await probe(host, denied, "denied");
    expect(denied.controller.getSnapshot().discovered).toEqual([]);
  });
  it("stops the radio 30 s after a search starts but keeps what it found selectable (PER-60)", async () => {
    const host = setup(),
      guest = setup(2);
    await host.controller.host("Open workout", "open");
    await guest.controller.browse();
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "browsing",
      searching: true,
    });
    const sessionId = await probe(host, guest);
    expect(guest.native.stop).not.toHaveBeenCalled();
    jest.advanceTimersByTime(BROWSE_DEADLINE_MS);
    await settle();
    expect(guest.native.stop).toHaveBeenCalledTimes(1);
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "browsing",
      searching: false,
      discovered: [expect.objectContaining({ sessionId })],
    });
    // A late discovery after the stop is not probed.
    guest.native.emit({
      type: "discovered",
      endpointId: "late",
      lobbyId: id(101),
    });
    await settle();
    expect(guest.native.connect).toHaveBeenCalledTimes(1);
    await guest.controller.selectDiscovered(sessionId);
    expect(guest.controller.getSnapshot().phase).toBe("selected");
    // A fresh search starts the radio again with an empty list.
    await guest.controller.browse();
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "browsing",
      searching: true,
      discovered: [],
    });
  });
  it("drops listed rows as their summaries expire once the radio has stopped (inspector lead)", async () => {
    let clock = now;
    const host = setup(),
      guest = setup(2, { now: () => clock });
    await host.controller.host("Open workout", "open");
    await guest.controller.browse();
    const sessionId = await probe(host, guest);
    jest.advanceTimersByTime(BROWSE_DEADLINE_MS);
    await settle();
    expect(guest.controller.getSnapshot()).toMatchObject({
      searching: false,
      discovered: [expect.objectContaining({ sessionId })],
    });
    // Still fresh: still listed and selectable.
    clock += 5000;
    jest.advanceTimersByTime(1000);
    expect(guest.controller.getSnapshot().discovered).toHaveLength(1);
    // Lapsed: gone from the list, so it can no longer be picked.
    clock += 11000;
    jest.advanceTimersByTime(1000);
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "browsing",
      searching: false,
      discovered: [],
    });
    await guest.controller.selectDiscovered(sessionId);
    expect(guest.controller.getSnapshot().phase).toBe("browsing");
    // The prune stops itself once the list is empty: a later tick changes nothing.
    const spy = jest.fn();
    guest.controller.subscribe(spy);
    jest.advanceTimersByTime(5000);
    expect(spy).not.toHaveBeenCalled();
  });
  it("does not fire the browse deadline after the search was cancelled", async () => {
    const guest = setup(2);
    await guest.controller.browse();
    await guest.controller.cancel();
    const stops = guest.native.stop.mock.calls.length;
    jest.advanceTimersByTime(BROWSE_DEADLINE_MS);
    await settle();
    expect(guest.native.stop).toHaveBeenCalledTimes(stops);
    expect(guest.controller.getSnapshot()).toMatchObject({ phase: "idle" });
    expect(guest.controller.getSnapshot().searching).toBeUndefined();
  });
  it("a host that cannot be reached in time keeps the search going, and is reported once", async () => {
    const report = jest.fn();
    const guest = setup(2, { report });
    await guest.controller.browse();
    guest.native.emit({
      type: "discovered",
      endpointId: "first",
      lobbyId: id(100),
    });
    guest.native.emit({
      type: "discovered",
      endpointId: "second",
      lobbyId: id(101),
    });
    jest.advanceTimersByTime(5000);
    await settle();
    // The slot still belongs to the first host: its late connection can never
    // be taken for the second's.
    expect(guest.native.connect.mock.calls).toEqual([["first"]]);
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "browsing",
      searching: true,
    });
    expect(report.mock.calls).toEqual([
      [{ mode: "lan", stage: "discover", code: "unreachable-host" }],
    ]);
    guest.native.emit({ type: "lost", endpointId: "first" });
    guest.native.emit({ type: "connected", peerId: "late", incoming: false });
    await settle();
    expect(guest.native.disconnect).toHaveBeenCalledWith("late");
    expect(guest.native.send).not.toHaveBeenCalled();
    expect(guest.native.connect).toHaveBeenLastCalledWith("second");
  });
  it.each(["cancel", "background", "account"])(
    "invalidates browse callbacks on %s",
    async (reason) => {
      const guest = setup(2);
      await guest.controller.browse();
      const stale = guest.native.listener!;
      if (reason === "cancel") await guest.controller.cancel();
      else if (reason === "background") guest.controller.setActive(false);
      else guest.controller.setAccount(id(3));
      await settle();
      stale({ type: "discovered", endpointId: "late", lobbyId: id(100) });
      expect(guest.native.connect).not.toHaveBeenCalled();
      expect(guest.controller.getSnapshot().phase).toBe("idle");
    },
  );
  it("browse preparation obeys disabled, unavailable identity and missing native states", async () => {
    const disabled = setup(2, { enabled: false });
    await disabled.controller.browse();
    expect(disabled.provisioning.prepare).not.toHaveBeenCalled();
    const failed = setup(3);
    jest
      .mocked(failed.provisioning.prepare)
      .mockResolvedValueOnce(
        fail({ kind: "together-provisioning", code: "offline-unprepared" }),
      );
    await failed.controller.browse();
    expect(failed.native.startDiscovery).not.toHaveBeenCalled();
    const absent = setup(4, { native: null });
    await absent.controller.browse();
    expect(absent.controller.getSnapshot().phase).toBe("unavailable");
  });
  it("an expired summary cannot be picked, and a pick that is cancelled leaves nothing behind", async () => {
    let clock = now;
    const host = setup(),
      guest = setup(2, { now: () => clock });
    await host.controller.host("Open", "open");
    await guest.controller.browse();
    const session = await probe(host, guest);
    await guest.controller.selectDiscovered("missing");
    expect(guest.controller.getSnapshot().phase).toBe("browsing");
    clock += 16000;
    await guest.controller.selectDiscovered(session);
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "unavailable",
      error: "discovery-expired",
    });
    clock = now;
    await guest.controller.browse();
    await probe(host, guest, "again");
    guest.native.stop.mockClear();
    await guest.controller.selectDiscovered(session);
    expect(guest.controller.getSnapshot().phase).toBe("selected");
    await guest.controller.cancel();
    expect(guest.controller.getSnapshot().phase).toBe("idle");
    expect(guest.native.stop).toHaveBeenCalledTimes(1);
    await guest.controller.join();
    expect(guest.controller.getSnapshot().phase).toBe("idle");
  });
  it("verified selection remains readable beyond listing freshness while Join reauthenticates the host", async () => {
    let clock = now;
    const host = setup(),
      guest = setup(2, { now: () => clock });
    await host.controller.host("Open", "open");
    await guest.controller.browse();
    const session = await probe(host, guest);
    await guest.controller.selectDiscovered(session);
    clock += 16000;
    jest.advanceTimersByTime(16000);
    expect(guest.controller.getSnapshot().phase).toBe("selected");
    await guest.controller.join();
    expect(guest.controller.getSnapshot().phase).toBe("connecting");
  });
  async function sharedPair() {
    const host = setup(),
      guest = setup(2);
    await host.controller.host("Strength A");
    await join(host, guest, true);
    await host.controller.workout.promote(workout());
    await guest.controller.workout.promote(workout(2));
    // Publication is deliberately outside the local input/save task.
    await jest.advanceTimersByTimeAsync(0);
    await settle();
    await host.controller.shared.publishPlan(
      host.controller.workout.getPlan(id(1), "local-session")!,
    );
    await settle();
    return { host, guest };
  }
  it("hands a guest the host's share of its custom exercise and keeps it in the guest's workout (PER-60)", async () => {
    const host = setup(1, {
        customExercises: (ownerId, ids) =>
          ownerId === id(1) && ids.includes(id(500))
            ? {
                [id(500)]: {
                  name: "Host squat",
                  category: "strength",
                  primaryMuscles: [],
                },
              }
            : {},
      }),
      guest = setup(2);
    await host.controller.host("Strength A");
    await join(host, guest, true);
    await host.controller.workout.promote(workout());
    await guest.controller.workout.promote(workout(2));
    await jest.advanceTimersByTimeAsync(0);
    await settle();
    await host.controller.shared.publishPlan(
      host.controller.workout.getPlan(id(1), "local-session")!,
    );
    await settle();
    const shared = guest.controller.shared.getSnapshot();
    expect(shared.exerciseDefinitions?.[id(500)]?.name).toBe("Host squat");
    expect(shared.exerciseShare?.proof.payload).toMatchObject({
      kind: "together-exercise-share-v1",
      hostUserId: id(1),
      userId: id(2),
      exerciseIds: [id(500)],
    });
    const stored = JSON.parse(
      (
        guest.db
          .prepare("SELECT payload FROM together_workout_checkpoint")
          .get() as { payload: string }
      ).payload,
    );
    expect(stored.exerciseShare).toEqual(shared.exerciseShare);
    // The host keeps no share of its own.
    const hosted = JSON.parse(
      (
        host.db
          .prepare("SELECT payload FROM together_workout_checkpoint")
          .get() as { payload: string }
      ).payload,
    );
    expect(hosted.exerciseShare).toBeUndefined();
  });
  it("composes named profiles, independent plans and projection receipts without journal acknowledgement", async () => {
    const { host, guest } = await sharedPair();
    await host.controller.shared.publishProfile("Brad");
    await guest.controller.shared.publishProfile("Sam");
    await settle();
    expect(host.controller.shared.getSnapshot().profiles[id(2)]).toBe("Sam");
    expect(guest.controller.shared.getSnapshot().profiles[id(1)]).toBe("Brad");
    expect(
      guest.controller.shared
        .getSnapshot()
        .athletes.some((a) => a.userId === id(1)),
    ).toBe(false);
    await host.controller.shared.setConsent(id(2), {
      numbers: true,
      prev: false,
      logging: false,
    });
    await settle();
    expect(
      guest.controller.shared
        .getSnapshot()
        .athletes.some((a) => a.userId === id(1)),
    ).toBe(true);
    expect(host.controller.shared.getSnapshot().deliveries[0].state).toBe(
      "received",
    );
    expect(
      host.controller.workout.status(id(1), "local-session")!.receivedCount,
    ).toBe(0);
    host.controller.setActive(false);
    await settle();
    // Suspended: peer caches are purged pending a fresh grant; own work stays.
    expect(host.controller.getSnapshot().phase).toBe("reconnecting");
    expect(
      host.controller.shared
        .getSnapshot()
        .athletes.some((a) => a.userId === id(2)),
    ).toBe(false);
    expect(host.controller.workout.getActive(id(1))?.notes).toBe(
      "Keep personal",
    );
    expect(host.controller.shared.getSnapshot().grants).toEqual([]);
    // Foreground: the host re-advertises; the guest reconnects over a fresh
    // authenticated channel, is readmitted from the same roster, and the host
    // re-issues its numbers grant as a fresh revision beyond the barrier.
    host.controller.setActive(true);
    await settle();
    expect(host.controller.getSnapshot().phase).toBe("hosting");
    guest.native.emit({ type: "disconnected", peerId: "host" });
    await settle();
    expect(guest.controller.getSnapshot().phase).toBe("reconnecting");
    jest.advanceTimersByTime(1_000);
    await settle();
    expect(guest.native.startDiscovery).toHaveBeenCalledTimes(2);
    const sessionId = host.controller.getSnapshot().sessionId!;
    guest.native.emit({
      type: "discovered",
      endpointId: "again",
      lobbyId: sessionId,
    });
    await settle();
    host.native.emit({ type: "connected", peerId: id(12), incoming: true });
    guest.native.emit({ type: "connected", peerId: "host", incoming: false });
    await settle();
    expect(guest.controller.getSnapshot().phase).toBe("joined");
    expect(host.controller.getSnapshot().members).toHaveLength(2);
    expect(
      host.controller.shared.getSnapshot().grants.map((g) => g.recipientId),
    ).toEqual([id(2)]);
    expect(
      guest.controller.shared
        .getSnapshot()
        .athletes.some((a) => a.userId === id(1)),
    ).toBe(true);
    expect(guest.controller.shared.getSnapshot().profiles[id(1)]).toBe("Brad");
  });
  it("host removal becomes terminal sharing loss while both athletes retain personal results", async () => {
    const { host, guest } = await sharedPair();
    await host.controller.shared.setConsent(id(2), {
      numbers: true,
      prev: false,
      logging: false,
    });
    await settle();
    await expect(guest.controller.removeParticipant(id(1))).rejects.toThrow(
      "host-required",
    );
    await host.controller.removeParticipant(id(2));
    await settle();
    expect(host.controller.getSnapshot().members.map((m) => m.userId)).toEqual([
      id(1),
    ]);
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "unavailable",
      error: "removed-from-session",
    });
    expect(guest.controller.shared.getSnapshot().grants).toEqual([]);
    expect(
      guest.controller.workout.status(id(2), "local-session")?.sharing,
    ).toBe("local-only");
    const personal = guest.controller.workout.read(id(2), "local-session")!;
    personal.exercises[0].sets[0].reps = 14;
    guest.controller.workout.save(id(2), personal);
    await settle();
    expect(
      guest.controller.workout.read(id(2), "local-session")?.exercises[0]
        .sets[0].reps,
    ).toBe(14);
    expect(
      host.controller.workout.status(id(1), "local-session")?.sharing,
    ).toBe("active");
  });
  it("applies explicit delegated edits once and rejects an unseen owner revision", async () => {
    const { host, guest } = await sharedPair();
    await host.controller.shared.setConsent(id(2), {
      numbers: true,
      prev: false,
      logging: true,
    });
    await settle();
    const projection = guest.controller.shared
      .getSnapshot()
      .athletes.find((a) => a.userId === id(1))!;
    const operation = {
      type: "upsertSet",
      planExerciseId: Object.keys(projection.exercises)[0],
      set: { setId: randomUUID(), reps: 7, weightKg: 30, completed: true },
    };
    await expect(
      guest.controller.shared.requestDelegatedSet(
        id(1),
        operation,
        projection.revision - 1,
      ),
    ).rejects.toThrow();
    await guest.controller.shared.requestDelegatedSet(
      id(1),
      operation,
      projection.revision,
    );
    await settle();
    await jest.advanceTimersByTimeAsync(0);
    await settle();
    expect(
      host.controller.workout.read(id(1), "local-session")!.exercises[0].sets,
    ).toHaveLength(2);
    expect(host.controller.shared.getSnapshot().delegated).toEqual([]);
    expect(host.controller.getSnapshot().error).toBeUndefined();
    await expect(
      guest.controller.shared.requestDelegatedSet(
        id(1),
        operation,
        projection.revision,
      ),
    ).rejects.toThrow();
  });
  it("an account switch during delegated consumption cannot write the old or new account", async () => {
    const { host, guest } = await sharedPair();
    await host.controller.shared.setConsent(id(2), {
      numbers: true,
      prev: false,
      logging: true,
    });
    await settle();
    const projection = guest.controller.shared
      .getSnapshot()
      .athletes.find((a) => a.userId === id(1))!;
    let armed = true;
    const unsubscribe = host.controller.subscribe(() => {
      if (armed) {
        armed = false;
        host.controller.setAccount(id(3));
      }
    });
    await guest.controller.shared.requestDelegatedSet(
      id(1),
      {
        type: "upsertSet",
        planExerciseId: Object.keys(projection.exercises)[0],
        set: { setId: randomUUID(), reps: 99, weightKg: 99, completed: true },
      },
      projection.revision,
    );
    await settle();
    unsubscribe();
    expect(host.controller.workout.getActive(id(3))).toBeNull();
    expect(host.controller.workout.read(id(1), "local-session")).toBeNull();
    host.controller.setAccount(id(1));
    expect(
      host.controller.workout.read(id(1), "local-session")!.exercises[0].sets,
    ).toHaveLength(1);
    expect(host.controller.getSnapshot().phase).toBe("idle");
  });
  it.each(["lan", "nearby"] as const)(
    "defaults to Nearby when installed, selects %s while idle and refuses a change once started",
    async (transport) => {
      const nearby = new Native();
      const value = setup(1, { nearby });
      expect(value.controller.transports).toEqual(["lan", "nearby"]);
      expect(value.controller.getSnapshot().transport).toBe("nearby");
      value.controller.selectTransport(transport);
      expect(value.controller.getSnapshot().transport).toBe(transport);
      await value.controller.host("A");
      expect(
        (transport === "lan" ? value.native : nearby).startHost,
      ).toHaveBeenCalled();
      expect(() => value.controller.selectTransport("lan")).toThrow(
        "transport-unavailable",
      );
    },
  );
  it("starts on the composition's default transport when that transport is installed", async () => {
    // iOS composition: LAN (peer-to-peer Wi-Fi) first even though Nearby exists.
    const nearby = new Native();
    const ios = setup(1, { nearby, defaultTransport: "lan" });
    expect(ios.controller.transports).toEqual(["lan", "nearby"]);
    expect(ios.controller.getSnapshot().transport).toBe("lan");
    await ios.controller.host("A");
    expect(ios.native.startHost).toHaveBeenCalled();
    expect(nearby.startHost).not.toHaveBeenCalled();
    // A scanned link can still move an idle controller to Nearby.
    const guest = setup(2, { nearby: new Native(), defaultTransport: "lan" });
    guest.controller.selectTransport("nearby");
    expect(guest.controller.getSnapshot().transport).toBe("nearby");
    // Asking for Nearby on a phone without the module is ignored, not fatal.
    const minimal = setup(3, { defaultTransport: "nearby" });
    expect(minimal.controller.getSnapshot().transport).toBe("lan");
  });
  it("falls back to LAN silently on a phone without the Nearby module", () => {
    const minimal = setup(2);
    expect(minimal.controller.transports).toEqual(["lan"]);
    expect(minimal.controller.getSnapshot().transport).toBe("lan");
    // A scanned link naming Nearby must not dead-end this phone.
    expect(() => minimal.controller.selectTransport("nearby")).not.toThrow();
    expect(minimal.controller.getSnapshot().transport).toBe("lan");
  });
  it.each(["finish_all", "save_own", "leave"] as const)(
    "signed %s immediately makes own logging local-only",
    async (mode) => {
      const { host, guest } = await sharedPair();
      const target = mode === "leave" ? guest : host;
      const user = mode === "leave" ? id(2) : id(1);
      const plan = target.controller.workout.getPlan(user, "local-session")!;
      target.controller.shared.setOwnPlan(plan);
      const observe = jest.fn(() => {
        throw Error("observer");
      });
      const unsubscribe = target.controller.shared.subscribe(observe);
      await target.controller.shared.setConsent(
        mode === "leave" ? id(1) : id(2),
        { numbers: false, prev: true, logging: false },
      );
      await target.controller.shared.publishPrevious(
        mode === "leave" ? id(1) : id(2),
        [],
        now,
      );
      await settle();
      expect(() =>
        target.controller.shared.consumeDelegated("missing"),
      ).toThrow();
      await target.controller.shared.close(mode);
      await settle();
      expect(
        target.controller.workout.status(user, "local-session")?.sharing,
      ).toBe("local-only");
      expect(target.controller.workout.read(user, "local-session")?.notes).toBe(
        "Keep personal",
      );
      expect(observe).toHaveBeenCalled();
      unsubscribe();
      if (mode !== "leave")
        expect(
          guest.controller.workout.status(id(2), "local-session")?.sharing,
        ).toBe("local-only");
    },
  );
  it("a guest's Leave reaches the host as a closure before the lobby stops, while the signed roster keeps the seat", async () => {
    // TestFlight 31 Oct: the host's strip read the roster, which a Leave never
    // changes; the closure is what says the guest has gone (PER-60).
    const { host, guest } = await sharedPair();
    // As the strip's Leave does: close, then cancel the lobby straight away.
    await guest.controller.shared.close("leave");
    await guest.controller.cancel();
    await settle();
    expect(host.controller.shared.getSnapshot().closures).toEqual([
      { userId: id(2), mode: "leave" },
    ]);
    expect(host.controller.getSnapshot().members.map((m) => m.userId)).toEqual([
      id(1),
      id(2),
    ]);
    // The host carries on sharing; only the guest's own logging went solo.
    expect(
      host.controller.workout.status(id(1), "local-session")?.sharing,
    ).toBe("active");
  });
  it("a guest who left and scans the same QR is told they left, not a generic secure-connection failure (TestFlight 31 Oct)", async () => {
    const { host, guest } = await sharedPair();
    await guest.controller.shared.close("leave");
    await guest.controller.cancel();
    await settle();
    // Same single-session invitation, scanned again.
    await guest.controller.selectInvite(
      host.controller.getSnapshot().invitation!,
    );
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "unavailable",
      error: "session-left",
    });
    expect(guest.native.startDiscovery).toHaveBeenCalledTimes(1);
  });
  it("reports Nearby/LAN failures with their mode, stage and code, and never a successful join or a cancel (Sentry)", async () => {
    const report = jest.fn();
    const host = setup(),
      guest = setup(2, { report });
    await host.controller.host("Open", "open");
    await join(host, guest);
    await host.controller.approve(
      host.controller.getSnapshot().pending[0].peerId,
    );
    await settle();
    expect(guest.controller.getSnapshot().phase).toBe("joined");
    await guest.controller.cancel();
    await settle();
    expect(report).not.toHaveBeenCalled();
    // Rejoining the session it left.
    await guest.controller.selectInvite(
      host.controller.getSnapshot().invitation!,
    );
    expect(report).toHaveBeenCalledWith({
      mode: "lan",
      stage: "rejoin",
      code: "session-left",
    });
    // Discovery that fails on the radio.
    guest.native.startDiscovery.mockRejectedValueOnce(
      new Error("nearby_unavailable"),
    );
    await guest.controller.browse();
    expect(report).toHaveBeenLastCalledWith({
      mode: "lan",
      stage: "discover",
      code: "nearby_unavailable",
    });
    // A connect the native layer refuses after the host was found.
    const other = setup(3, { report });
    await other.controller.selectInvite(invitation());
    other.native.connect.mockRejectedValue(new Error("connect_failed"));
    await other.controller.join();
    other.native.emit({
      type: "discovered",
      endpointId: "host",
      lobbyId: id(100),
    });
    await settle();
    jest.advanceTimersByTime(SEARCH_DEADLINE_MS);
    await settle();
    expect(report).toHaveBeenLastCalledWith({
      mode: "lan",
      stage: "connect",
      code: "connect_failed",
    });
    // A reporter that throws never breaks the lobby.
    report.mockImplementation(() => {
      throw new Error("sentry down");
    });
    other.native.startDiscovery.mockRejectedValueOnce(new Error("wifi_off"));
    await other.controller.browse();
    expect(other.controller.getSnapshot()).toMatchObject({
      phase: "unavailable",
      error: "wifi_off",
    });
  });
  it("tags each failure with the stage the lobby was in", async () => {
    const report = jest.fn();
    const stageAt = (code = "x") => {
      report.mockClear();
      return code;
    };
    const host = setup(1, { report }),
      guest = setup(2, { report });
    await host.controller.host("Strength A");
    host.controller.invalidateAuthorization(stageAt());
    expect(report).toHaveBeenCalledWith({
      mode: "lan",
      stage: "host",
      code: "x",
    });
    await host.controller.host("Strength A");
    // Selected, not yet joining.
    await guest.controller.selectInvite(
      host.controller.getSnapshot().invitation!,
    );
    guest.controller.invalidateAuthorization(stageAt());
    expect(report).toHaveBeenLastCalledWith(
      expect.objectContaining({ stage: "join" }),
    );
    // Waiting for the host's approval.
    await join(host, guest);
    expect(guest.controller.getSnapshot().phase).toBe("pending-approval");
    guest.controller.invalidateAuthorization(stageAt());
    expect(report).toHaveBeenLastCalledWith(
      expect.objectContaining({ stage: "admission" }),
    );
    // Admitted, then lost.
    const other = setup(3, { report });
    await join(host, other);
    await host.controller.approve(
      host.controller.getSnapshot().pending.at(-1)!.peerId,
    );
    await settle();
    expect(other.controller.getSnapshot().phase).toBe("joined");
    other.controller.invalidateAuthorization(stageAt());
    expect(report).toHaveBeenLastCalledWith(
      expect.objectContaining({ stage: "readmit" }),
    );
    // A handshake code says so whatever the phase.
    host.controller.invalidateAuthorization(stageAt("protocol_failed"));
    expect(report).toHaveBeenLastCalledWith(
      expect.objectContaining({ stage: "handshake" }),
    );
  });
  it("a guest who left and reaches the same session by search is told they left at Join", async () => {
    const host = setup(),
      guest = setup(2);
    await host.controller.host("Open", "open");
    await join(host, guest);
    const pending = host.controller.getSnapshot().pending[0];
    await host.controller.approve(pending.peerId);
    await settle();
    expect(guest.controller.getSnapshot().phase).toBe("joined");
    await guest.controller.cancel();
    await settle();
    await guest.controller.browse();
    const session = await probe(host, guest);
    await guest.controller.selectDiscovered(session);
    expect(guest.controller.getSnapshot().phase).toBe("selected");
    await guest.controller.join();
    await settle();
    expect(guest.controller.getSnapshot()).toMatchObject({
      phase: "unavailable",
      error: "session-left",
    });
  });
  it.each(["success", "missing", "denied"] as const)(
    "expired own logging uses original recovery signer (%s), never reprovisioning",
    async (outcome) => {
      let clock = now;
      const upload = jest
        .fn()
        .mockResolvedValue(
          fail({ kind: "api", code: "network", message: "offline" }),
        );
      const recovery = { upload } as unknown as TogetherRecoveryApi;
      const owner = setup(1, { recovery, now: () => clock });
      await owner.controller.host("A");
      await owner.controller.workout.promote(workout());
      await settle();
      clock += 61000;
      const draft = owner.controller.workout.read(id(1), "local-session")!;
      draft.exercises[0].sets[0].reps = 19;
      owner.controller.workout.save(id(1), draft);
      await settle();
      const signer = jest.fn<
        ReturnType<NonNullable<TogetherProvisioningPort["signRecovery"]>>,
        Parameters<NonNullable<TogetherProvisioningPort["signRecovery"]>>
      >(async (_credential, commands) =>
        outcome === "denied"
          ? fail({ kind: "together-provisioning", code: "key-unavailable" })
          : ok(commands.map((c) => signPayload(c, person(1).seed))),
      );
      if (outcome !== "missing") owner.provisioning.signRecovery = signer;
      await expect(
        owner.controller.workout.review(id(1), "local-session"),
      ).rejects.toThrow(outcome === "success" ? "network" : "key-unavailable");
      expect(owner.provisioning.prepare).toHaveBeenCalledTimes(1);
      expect(
        owner.controller.workout.read(id(1), "local-session")!.exercises[0]
          .sets[0].reps,
      ).toBe(19);
      expect(
        owner.controller.workout.status(id(1), "local-session")?.sharing,
      ).toBe("local-only");
      expect(upload).toHaveBeenCalledTimes(outcome === "success" ? 1 : 0);
    },
  );
  it.each(["picking", "joining"])(
    "a block that lands before %s invalidates the verified selection",
    async (step) => {
      let blocked = false;
      const host = setup(),
        guest = setup(2, {
          deniedPairs: () => (blocked ? [[id(1), id(2)]] : []),
        });
      await host.controller.host("Open", "open");
      await guest.controller.browse();
      const session = await probe(host, guest);
      if (step === "joining") await guest.controller.selectDiscovered(session);
      blocked = true;
      guest.native.send.mockClear();
      if (step === "joining") await guest.controller.join();
      else await guest.controller.selectDiscovered(session);
      expect(guest.controller.getSnapshot()).toMatchObject({
        phase: "unavailable",
        error: "host-unavailable",
      });
      expect(guest.native.send).not.toHaveBeenCalled();
    },
  );

  it.each(["missing-draft", "disk-failure"] as const)(
    "retains a delegated write after %s and applies it when the owner can save",
    async (failure) => {
      const { host, guest } = await sharedPair();
      await host.controller.shared.setConsent(id(2), {
        numbers: true,
        prev: false,
        logging: true,
      });
      await settle();
      const projection = guest.controller.shared
        .getSnapshot()
        .athletes.find((a) => a.userId === id(1))!;
      const unavailable =
        failure === "missing-draft"
          ? jest
              .spyOn(host.controller.workout, "getActive")
              .mockReturnValue(null)
          : null;
      if (failure === "disk-failure")
        host.db.exec(
          "CREATE TRIGGER fail_checkpoint BEFORE UPDATE ON together_workout_checkpoint BEGIN SELECT RAISE(ABORT, 'disk full'); END",
        );
      const before = host.controller.workout.getOwnExecution(
        id(1),
        "local-session",
      );
      const setId = randomUUID();
      await guest.controller.shared.requestDelegatedSet(
        id(1),
        {
          type: "upsertSet",
          planExerciseId: Object.keys(projection.exercises)[0],
          set: { setId, reps: 12, weightKg: 35, completed: true },
        },
        projection.revision,
      );
      await settle();
      expect(host.controller.getSnapshot().error).toBe("delegation-conflict");
      expect(host.controller.shared.getSnapshot().delegated).toHaveLength(1);
      expect(
        host.controller.workout.read(id(1), "local-session")!.exercises[0].sets,
      ).toHaveLength(1);
      expect(
        host.controller.workout.getOwnExecution(id(1), "local-session"),
      ).toEqual(before);
      unavailable?.mockRestore();
      if (failure === "disk-failure")
        host.db.exec("DROP TRIGGER fail_checkpoint");
      await guest.controller.shared.publishProfile("Sam");
      await settle();
      expect(host.controller.shared.getSnapshot().delegated).toEqual([]);
      expect(
        host.controller.workout.getOwnExecution(id(1), "local-session")!
          .execution.exercises[0].sets,
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ setId, reps: 12, weightKg: 35 }),
        ]),
      );
    },
  );
  it("an owner edit while delegated bytes are delayed produces a conflict without replacing own values", async () => {
    const { host, guest } = await sharedPair();
    await host.controller.shared.setConsent(id(2), {
      numbers: true,
      prev: false,
      logging: true,
    });
    await settle();
    const projection = guest.controller.shared
      .getSnapshot()
      .athletes.find((a) => a.userId === id(1))!;
    const held = deferred<void>();
    let deliver!: () => void;
    guest.native.send.mockImplementationOnce(async (peerId, frame) => {
      deliver = () => {
        const target = guest.native.targets.get(peerId)!;
        target.native.emit({ type: "frame", peerId: target.peerId, frame });
      };
      await held.promise;
      deliver();
    });
    const request = guest.controller.shared.requestDelegatedSet(
      id(1),
      {
        type: "upsertSet",
        planExerciseId: Object.keys(projection.exercises)[0],
        set: { setId: randomUUID(), reps: 99, weightKg: 99, completed: true },
      },
      projection.revision,
    );
    await settle();
    const own = host.controller.workout.read(id(1), "local-session")!;
    own.exercises[0].sets[0].reps = 15;
    host.controller.workout.save(id(1), own);
    await settle();
    held.resolve();
    await request;
    await settle();
    expect(host.controller.getSnapshot().error).toBe("delegation-conflict");
    const saved = host.controller.workout.read(id(1), "local-session")!;
    expect(saved.exercises[0].sets).toHaveLength(1);
    expect(saved.exercises[0].sets[0].reps).toBe(15);
  });
});
