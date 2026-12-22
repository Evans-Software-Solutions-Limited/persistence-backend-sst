/**
 * A whole Nearby session on Android, for the host and the guest, under each
 * permission answer (PER-249). Everything between `createTogetherLobby` and
 * the native modules is real; only the phones and Android are simulated.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { AppState, PermissionsAndroid, Platform } from "react-native";
import type {
  TogetherLanEvent,
  TogetherLanNative,
} from "../../../../modules/together-lan";
import type { TogetherProvisioningPort } from "../../../domain/ports/togetherProvisioning.port";
import { ok } from "../../../shared/errors/result";
import { bindTogetherLobby } from "../bindTogetherLobby";
import { createTogetherLobby } from "../createTogetherLobby";
import { SECONDARY_DISCOVERY_DELAY_MS } from "../dualTransport";
import {
  REJOIN_RETRY_MS,
  SEARCH_DEADLINE_MS,
  SELECTED_DEADLINE_MS,
} from "../lobbyController";
import { nearbyPermissions } from "../nearbyPermissions";
import { togetherAppState } from "../promptLifecycle";
import {
  publicKeyPem,
  signPayload,
  type Credential,
} from "../security/identity";

const mockModules: { lan?: unknown; google?: unknown } = {};
jest.mock("../../../../modules/together-lan", () => ({
  get togetherLan() {
    return mockModules.lan;
  },
}));
jest.mock("../../../../modules/together-nearby", () => ({
  get togetherNearby() {
    return mockModules.google;
  },
}));
const mockOpen = jest.fn();
jest.mock("expo-sqlite", () => ({ openDatabaseSync: () => mockOpen() }));
const mockCrypto = { randomBytes, randomUUID };
jest.mock("expo-crypto", () => ({
  getRandomBytes: (n: number) => new Uint8Array(mockCrypto.randomBytes(n)),
  randomUUID: () => mockCrypto.randomUUID(),
}));
jest.mock("@/diagnostics/together/togetherReport", () => ({
  reportTogetherFailure: jest.fn(),
}));

class Radio implements TogetherLanNative {
  listener?: (event: TogetherLanEvent) => void;
  other?: { radio: Radio; peerId: string };
  /** On the air now: started and not stopped since. */
  on = false;
  startHost = jest.fn(async (_id: string) => {
    this.on = true;
  });
  startDiscovery = jest.fn(async () => {
    this.on = true;
  });
  connect = jest.fn(async (_id: string) => {});
  disconnect = jest.fn(async (_id: string) => {});
  stop = jest.fn(async () => {
    this.on = false;
  });
  send = jest.fn(async (_peerId: string, frame: string) => {
    this.other?.radio.emit({ type: "frame", peerId: this.other.peerId, frame });
  });
  addListener = (_: "onEvent", listener: (e: TogetherLanEvent) => void) => {
    this.listener = listener;
    return { remove: () => (this.listener = undefined) };
  };
  emit(event: TogetherLanEvent) {
    this.listener?.(event);
  }
  get starts() {
    return (
      this.startHost.mock.calls.length + this.startDiscovery.mock.calls.length
    );
  }
}
const id = (n: number) =>
  `${n.toString(16).padStart(8, "0")}-1111-4111-8111-111111111111`;
const authority = new Uint8Array(32).fill(77);
const HOUR = 3_600_000;
function provisioning(n: number): TogetherProvisioningPort {
  const seed = new Uint8Array(32).fill(n);
  return {
    setAccount: jest.fn(),
    dispose: jest.fn(),
    friendship: jest.fn(async () => ok(null)),
    prepare: jest.fn(async () =>
      ok({
        seed: seed.slice(),
        trustedKeys: { v1: publicKeyPem(authority) },
        deviceId: id(n + 10),
        credential: signPayload<Credential>(
          {
            kind: "together-device-v1",
            keyId: "v1",
            userId: id(n),
            deviceId: id(n + 10),
            publicKey: publicKeyPem(seed),
            issuedAt: Date.now() - 100,
            expiresAt: Date.now() + HOUR,
          },
          authority,
        ),
      }),
    ),
  };
}
function database() {
  const db = new DatabaseSync(":memory:");
  return {
    closeSync: () => db.close(),
    execSync: (sql: string) => db.exec(sql),
    runSync: (sql: string, p: never[]) => db.prepare(sql).run(...p),
    getFirstSync: (sql: string, p: never[]) => db.prepare(sql).get(...p),
    getAllSync: (sql: string, p: never[]) => db.prepare(sql).all(...p),
    withTransactionSync(action: () => void) {
      db.exec("BEGIN IMMEDIATE");
      try {
        action();
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
const settle = async () => {
  for (let i = 0; i < 400; i++) await Promise.resolve();
};
const pass = async (ms: number) => {
  jest.advanceTimersByTime(ms);
  await settle();
};

const SDK = 32;
const ALL = nearbyPermissions(SDK);
const APPROXIMATE = ALL.filter(
  (p) => p !== PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
);
/** Android itself: what is granted now, the open prompt and the app's state. */
const android = {
  granted: new Set<string>(),
  prompts: 0,
  answer: undefined as undefined | ((granted: readonly string[]) => void),
  app: (_state: string) => {},
};
const disposals: (() => unknown)[] = [];
beforeEach(() => {
  jest.useFakeTimers();
  mockOpen.mockImplementation(database);
  Object.defineProperty(Platform, "Version", {
    configurable: true,
    get: () => SDK,
  });
  android.granted = new Set();
  android.prompts = 0;
  android.answer = undefined;
  jest
    .spyOn(PermissionsAndroid, "check")
    .mockImplementation(async (p) => android.granted.has(p));
  jest
    .spyOn(PermissionsAndroid, "requestMultiple")
    .mockImplementation((wanted) => {
      const results = () =>
        Object.fromEntries(
          wanted.map((p) => [p, android.granted.has(p) ? "granted" : "denied"]),
        ) as never;
      if (wanted.every((p) => android.granted.has(p)))
        return Promise.resolve(results());
      android.prompts++;
      return new Promise((resolve) => {
        android.answer = (granted) => {
          android.answer = undefined;
          android.granted = new Set([...android.granted, ...granted]);
          resolve(results());
        };
      });
    });
  const callbacks = new Set<(state: never) => void>();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, callback) => {
    callbacks.add(callback as never);
    return { remove: () => callbacks.delete(callback as never) } as never;
  });
  android.app = (state) => callbacks.forEach((c) => c(state as never));
});
afterEach(async () => {
  for (const dispose of disposals.splice(0)) await dispose();
  jest.useRealTimers();
});

function make(n: number, platform: string) {
  const lan = new Radio(),
    google = new Radio();
  mockModules.lan = lan;
  mockModules.google = google;
  const lobby = createTogetherLobby(
    provisioning(n),
    "https://api.test",
    true,
    undefined,
    platform,
  )!;
  disposals.push(() => lobby.dispose());
  return { lobby, lan, google };
}
/** The Android phone under test, bound to the app's own lifecycle. */
async function phone(n: number) {
  const made = make(n, "android");
  let signedIn!: (session: { userId: string } | null, event: string) => void;
  disposals.unshift(
    bindTogetherLobby(
      {
        getPersistedSession: async () => ({ userId: id(n) }) as never,
        getSession: jest.fn(),
        onAuthStateChange: (callback: never) => {
          signedIn = callback;
          return () => {};
        },
      },
      { isConnected: async () => true, subscribe: () => () => {} },
      {
        currentState: "active",
        addEventListener: togetherAppState.addEventListener,
      },
      made.lobby,
    ),
  );
  await settle();
  return {
    ...made,
    signOut: () => signedIn(null, "SIGNED_OUT"),
    phase: () => made.lobby.getSnapshot().phase,
  };
}
type Phone = Awaited<ReturnType<typeof phone>>;
/** The partner's iPhone, which never prompts here. */
async function partner(n: number) {
  const made = make(n, "ios");
  made.lobby.setAccount(id(n));
  await settle();
  return made;
}
/** The dialog pauses the app; the answer comes after it is back. */
async function answer(granted: readonly string[]) {
  await settle();
  android.app("background");
  await settle();
  android.app("active");
  android.answer!(granted);
  await settle();
}
async function awayAndBack() {
  android.app("background");
  await settle();
  android.app("active");
  await settle();
}
async function link(host: { lan: Radio }, guest: { lan: Radio }, name: string) {
  host.lan.other = { radio: guest.lan, peerId: "host" };
  guest.lan.other = { radio: host.lan, peerId: name };
  host.lan.emit({ type: "connected", peerId: name, incoming: true });
  guest.lan.emit({ type: "connected", peerId: "host", incoming: false });
  await settle();
}
async function hosting(granted: readonly string[]) {
  const me = await phone(1);
  const work = me.lobby.host("Strength A");
  await answer(granted);
  await work;
  expect(me.phase()).toBe("hosting");
  return me;
}
/** Scans the partner's invitation, so Join is the first radio start. */
async function joined(granted: readonly string[]) {
  const host = await partner(1);
  await host.lobby.host("Strength A");
  const { invitation, sessionId } = host.lobby.getSnapshot();
  const me = await phone(2);
  await me.lobby.selectInvite(invitation!);
  expect(android.prompts).toBe(0);
  const work = me.lobby.join();
  await answer(granted);
  await work;
  me.lan.emit({
    type: "discovered",
    endpointId: "host",
    lobbyId: sessionId!,
  });
  // Android waits a moment for Google Nearby to find the same host first.
  await pass(SECONDARY_DISCOVERY_DELAY_MS);
  await link(host, me, "guest");
  await host.lobby.approve(host.lobby.getSnapshot().pending[0]!.peerId);
  await settle();
  expect(me.phase()).toBe("joined");
  return me;
}
/** Runs one step, and says what went on the air and whether Android asked. */
async function during(me: Phone, step: () => Promise<unknown>) {
  const before = [me.google.starts, me.lan.starts, android.prompts];
  await step();
  const after = [me.google.starts, me.lan.starts, android.prompts];
  const [google, lan, prompts] = after.map((n, i) => n - before[i]!);
  return { google, lan, prompts };
}
const LAN_ONLY = { google: 0, lan: 1, prompts: 0 };
const BOTH = { google: 1, lan: 1, prompts: 0 };

describe.each([
  ["host", hosting],
  ["guest", joined],
] as const)("a session as the %s", (role, begin) => {
  const kept = role === "host" ? "hosting" : "searching";

  it("granted: asks once, and every return runs both transports", async () => {
    const me = await begin(ALL);
    expect(android.prompts).toBe(1);
    expect([me.google.on, me.lan.on]).toEqual([true, true]);
    for (let i = 0; i < 3; i++)
      expect(await during(me, awayAndBack)).toEqual(BOTH);
    expect(me.phase()).toBe(kept);
  });
  it.each([
    ["refused", []],
    ["Approximate only", APPROXIMATE],
  ])(
    "%s: every return keeps the same-Wi-Fi radio and never asks",
    async (_, granted) => {
      const me = await begin(granted);
      expect(android.prompts).toBe(1);
      expect([me.google.on, me.lan.on]).toEqual([false, true]);
      for (let i = 0; i < 3; i++)
        expect(await during(me, awayAndBack)).toEqual(LAN_ONLY);
      expect(me.phase()).toBe(kept);
      expect([me.google.on, me.lan.on]).toEqual([false, true]);
      expect(me.lobby.getSnapshot().error).toBeUndefined();
    },
  );
  it("granted in Settings after a refusal: the next return uses it", async () => {
    const me = await begin([]);
    expect(
      await during(me, async () => {
        android.app("background");
        await settle();
        android.granted = new Set(ALL);
        android.app("active");
        await settle();
      }),
    ).toEqual(BOTH);
    expect([me.google.on, me.lan.on]).toEqual([true, true]);
  });
  it("refused, and the same Wi-Fi is down on return: keeps trying by itself without asking", async () => {
    const me = await begin([]);
    const start = role === "host" ? me.lan.startHost : me.lan.startDiscovery;
    start.mockRejectedValueOnce(new Error("lan_unavailable"));
    expect(await during(me, awayAndBack)).toEqual(LAN_ONLY);
    expect(me.phase()).toBe("reconnecting");
    expect(await during(me, () => pass(REJOIN_RETRY_MS))).toEqual(LAN_ONLY);
    expect(me.phase()).toBe(kept);
  });
  it("revoked in Settings mid-session: the next return drops to the same Wi-Fi", async () => {
    const me = await begin(ALL);
    expect(
      await during(me, async () => {
        android.app("background");
        await settle();
        android.granted = new Set();
        android.app("active");
        await settle();
      }),
    ).toEqual(LAN_ONLY);
    expect(me.phase()).toBe(kept);
  });
  it("leaving the app during an automatic start's check is heard at once", async () => {
    const me = await begin([]);
    android.app("background");
    await settle();
    let checked!: () => void;
    const gate = new Promise<void>((resolve) => (checked = resolve));
    jest
      .mocked(PermissionsAndroid.check)
      .mockImplementation(() => gate.then(() => true));
    const seen = await during(me, async () => {
      android.app("active");
      await settle();
      android.app("background");
      expect(me.phase()).toBe("reconnecting");
      checked();
      await settle();
    });
    expect(seen).toEqual({ google: 0, lan: 0, prompts: 0 });
    expect([me.google.on, me.lan.on]).toEqual([false, false]);
  });
});

it("a partner out of reach: repeated rejoins never ask, and pick up a grant made meanwhile", async () => {
  const me = await joined([]);
  me.lan.emit({ type: "disconnected", peerId: "host" });
  await pass(1_000);
  expect(me.phase()).toBe("searching");
  const again = () => pass(SEARCH_DEADLINE_MS + REJOIN_RETRY_MS);
  // Each search runs out, then the next one starts by itself.
  for (let i = 0; i < 4; i++) {
    await pass(SEARCH_DEADLINE_MS);
    expect(me.phase()).toBe("reconnecting");
    expect(await during(me, () => pass(REJOIN_RETRY_MS))).toEqual(LAN_ONLY);
  }
  android.granted = new Set(ALL);
  await pass(SEARCH_DEADLINE_MS);
  expect(await during(me, () => pass(REJOIN_RETRY_MS))).toEqual(BOTH);
  android.granted = new Set();
  await pass(SEARCH_DEADLINE_MS);
  expect(await during(me, () => pass(REJOIN_RETRY_MS))).toEqual(LAN_ONLY);
  await again();
  expect(android.prompts).toBe(1);
});

it("a late join after the search has stopped does not ask again", async () => {
  const host = await partner(1);
  await host.lobby.host("Strength A", "open");
  const { sessionId } = host.lobby.getSnapshot();
  const me = await phone(2);
  const work = me.lobby.browse();
  await answer([]);
  await work;
  me.lan.emit({ type: "discovered", endpointId: "h", lobbyId: sessionId! });
  await pass(SECONDARY_DISCOVERY_DELAY_MS);
  await link(host, me, "probe");
  expect(me.lobby.getSnapshot().discovered).toHaveLength(1);
  await me.lobby.selectDiscovered(sessionId!);
  await pass(SELECTED_DEADLINE_MS);
  expect(me.lan.on).toBe(false);
  expect(await during(me, () => me.lobby.join())).toEqual(LAN_ONLY);
  expect(me.phase()).toBe("searching");
  expect(android.prompts).toBe(1);
});

it("a new search or host by the athlete may ask again after a refusal; a resumed search may not", async () => {
  const me = await phone(1);
  const start = (work: () => Promise<void>) =>
    during(me, async () => {
      const done = work();
      await settle();
      if (android.answer) await answer([]);
      await done;
    });
  const asked = { google: 0, lan: 1, prompts: 1 };
  expect(await start(() => me.lobby.browse())).toEqual(asked);
  expect(await start(() => me.lobby.browse())).toEqual(asked);
  expect(await start(() => me.lobby.browse("automatic"))).toEqual(LAN_ONLY);
  expect(await start(() => me.lobby.host("Strength A"))).toEqual(asked);
});

it("the native modules never see who started them: Expo refuses an extra argument", async () => {
  android.granted = new Set(ALL);
  for (const made of [await phone(1), await partner(1)]) {
    await made.lobby.browse();
    await made.lobby.host("Strength A");
    for (const radio of [made.lan, made.google]) {
      expect(radio.startDiscovery.mock.calls).toEqual([[]]);
      expect(radio.startHost.mock.calls).toEqual([
        [made.lobby.getSnapshot().sessionId],
      ]);
    }
  }
});

it("signing out with the prompt up starts nothing, whatever the answer", async () => {
  for (const granted of [ALL, []]) {
    android.granted = new Set();
    const me = await phone(1);
    const work = me.lobby.browse();
    await settle();
    me.signOut();
    await settle();
    android.answer!(granted);
    await work;
    await settle();
    expect([me.google.starts, me.lan.starts]).toEqual([0, 0]);
    expect(me.phase()).toBe("idle");
  }
});

it("time spent reading the prompt is not taken from the search for the host", async () => {
  const host = await partner(1);
  await host.lobby.host("Strength A");
  const me = await phone(2);
  await me.lobby.selectInvite(host.lobby.getSnapshot().invitation!);
  const work = me.lobby.join();
  await settle();
  await pass(SEARCH_DEADLINE_MS + 1_000);
  await answer([]);
  await work;
  expect(me.phase()).toBe("searching");
  await pass(SEARCH_DEADLINE_MS - 1);
  expect(me.phase()).toBe("searching");
  await pass(1);
  expect(me.lobby.getSnapshot()).toMatchObject({
    phase: "unavailable",
    error: "unreachable-host",
  });
});
