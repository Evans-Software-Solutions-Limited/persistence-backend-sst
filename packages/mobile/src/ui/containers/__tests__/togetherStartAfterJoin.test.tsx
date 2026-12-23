/**
 * Join a session, then Start one, and the reverse, on the real lobby (PER-249).
 * `createTogetherLobby` and the three screens are real; only the native radios,
 * Android's permission prompt and the server are simulated.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import React, { useState } from "react";
import { AppState, PermissionsAndroid, Platform } from "react-native";
import { act, fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import type {
  TogetherLanEvent,
  TogetherLanNative,
} from "../../../../modules/together-lan";
import { createTogetherLobby } from "@/adapters/together/createTogetherLobby";
import { BROWSE_DEADLINE_MS } from "@/adapters/together/lobbyController";
import {
  publicKeyPem,
  signPayload,
  type Credential,
} from "@/adapters/together/security/identity";
import type { TogetherLobbyPort } from "@/domain/ports/togetherLobby.port";
import type { TogetherProvisioningPort } from "@/domain/ports/togetherProvisioning.port";
import { ok } from "@/shared/errors/result";
import { useTogetherSettings } from "@/state/together-settings";
import { TogetherJoinContainer } from "../TogetherJoinContainer";
import { TogetherLobbyContainer } from "../TogetherLobbyContainer";
import { TogetherStartContainer } from "../TogetherStartContainer";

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
jest.mock("expo-camera", () => ({
  useCameraPermissions: () => [{ granted: false }, jest.fn()],
  CameraView: "CameraView",
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn() }));
jest.mock("react-native-qrcode-svg", () => "QRCode");
jest.mock("@/ui/components/foundation/BottomSheet", () => ({
  BottomSheet: (p: { visible: boolean; children: React.ReactNode }) =>
    p.visible ? p.children : null,
}));
const mockOnline = jest.fn();
jest.mock("../TogetherCloudContainer", () => ({
  ...jest.requireActual("../TogetherCloudContainer"),
  TogetherCloudContainer: (p: { initialHost?: string }) => {
    mockOnline(p.initialHost);
    return null;
  },
}));

const id = (n: number) =>
  `${n.toString(16).padStart(8, "0")}-1111-4111-8111-111111111111`;
const ME = id(1);
let mockParams: Record<string, string> = {};
const mockGo = jest.fn();
jest.mock("expo-router", () => ({
  useFocusEffect: (cb: () => () => void) =>
    jest.requireActual("react").useEffect(cb, [cb]),
  router: {
    back: () => mockGo("hub", {}),
    push: jest.fn(),
    replace: (to: { params: Record<string, string> }) =>
      mockGo("session", to.params),
  },
  useLocalSearchParams: () => mockParams,
}));
let mockLobby: TogetherLobbyPort;
const mockStorage = {
  getActiveSession: () => null,
  getCachedExercises: () => [],
};
const mockCloud = {
  getSnapshot: () => mockCloudState,
  subscribe: () => () => {},
  friends: async () => ({ ok: true, value: { data: [], nextCursor: null } }),
  preview: async () => ({ ok: false, error: { code: "not_found" } }),
  cancel: jest.fn(),
};
const mockCloudState = {
  phase: "idle",
  requests: [],
  previous: {},
  pendingCount: 0,
};
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({
    storage: mockStorage,
    api: {},
    togetherLobby: mockLobby,
    togetherCloud: mockCloud,
  }),
}));
const mockAuth = { session: { userId: id(1) } };
jest.mock("@/ui/hooks/useAuth", () => ({ useAuth: () => mockAuth }));
jest.mock("@/ui/hooks/useActiveSession", () => ({
  useActiveSession: () => ({
    userId: mockAuth.session.userId,
    session: null,
    rereadCache: jest.fn(),
  }),
}));
jest.mock("@/ui/hooks/useTogetherGate", () => ({
  useTogetherGate: () => ({ allowed: true, state: "allowed" }),
}));
const mockWorkouts = {
  mine: {
    workouts: [
      { id: "push", name: "Push A", exercises: [{ exerciseId: "bench" }] },
    ],
  },
  assigned: { workouts: [] },
  default: { workouts: [] },
};
jest.mock("@/ui/hooks/useWorkouts", () => ({
  useWorkouts: () => mockWorkouts,
}));
jest.mock("@/ui/hooks/useGetHome", () => ({
  useGetHome: () => ({ data: null }),
}));
jest.mock("@/application/commands/session", () => ({
  startSessionCommand: () => ({ ok: true, value: { id: "own" } }),
}));

class Radio implements TogetherLanNative {
  listener?: (event: TogetherLanEvent) => void;
  on = false;
  private start = async () => {
    this.on = true;
  };
  startHost = jest.fn(this.start);
  startDiscovery = jest.fn(this.start);
  connect = jest.fn(async () => {});
  disconnect = jest.fn(async () => {});
  send = jest.fn(async () => {});
  stop = jest.fn(async () => {
    this.on = false;
  });
  addListener = (_: "onEvent", listener: (e: TogetherLanEvent) => void) => {
    this.listener = listener;
    return { remove: () => (this.listener = undefined) };
  };
}
let lan: Radio, google: Radio;
const radios = () => [lan, google];
const starts = () =>
  radios().reduce(
    (n, r) =>
      n + r.startHost.mock.calls.length + r.startDiscovery.mock.calls.length,
    0,
  );
const authority = new Uint8Array(32).fill(77);
let refusal: string | undefined;
function provisioning(n: number): TogetherProvisioningPort {
  const seed = new Uint8Array(32).fill(n);
  return {
    setAccount: jest.fn(),
    dispose: jest.fn(),
    friendship: jest.fn(async () => ok(null)),
    prepare: jest.fn(async () =>
      refusal
        ? ({ ok: false, error: { code: refusal } } as never)
        : ok({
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
                expiresAt: Date.now() + 3_600_000,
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
const made: TogetherLobbyPort[] = [];
async function make(n: number, platform: string) {
  mockModules.lan = lan = new Radio();
  mockModules.google = google = new Radio();
  const lobby = createTogetherLobby(
    provisioning(n),
    "https://api.test",
    true,
    undefined,
    platform,
  )!;
  made.push(lobby);
  lobby.setAccount(id(n));
  await settle();
  return lobby;
}
const settle = () =>
  act(async () => {
    for (let i = 0; i < 400; i++) await Promise.resolve();
  });
const pass = async (ms: number) => {
  act(() => jest.advanceTimersByTime(ms));
  await settle();
};
let answer: ((result: "granted" | "denied") => void) | undefined;
let prompts = 0;
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockOpen.mockImplementation(database);
  mockParams = {};
  refusal = undefined;
  answer = undefined;
  prompts = 0;
  Object.defineProperty(Platform, "Version", {
    configurable: true,
    get: () => 33,
  });
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation(() => ({ remove: jest.fn() }) as never);
  jest.spyOn(PermissionsAndroid, "check").mockResolvedValue(false);
  jest
    .spyOn(PermissionsAndroid, "requestMultiple")
    .mockImplementation((wanted) => {
      prompts++;
      return new Promise((resolve) => {
        answer = (result) =>
          resolve(Object.fromEntries(wanted.map((p) => [p, result])) as never);
      });
    });
  useTogetherSettings.getState().reset();
});
afterEach(async () => {
  for (const lobby of made.splice(0)) await lobby.dispose();
  jest.useRealTimers();
});

type Screen = "join" | "start" | "session" | "hub";
let go!: (screen: Screen, params?: Record<string, string>) => void;
/** One screen at a time: leaving unmounts it, as Back does. */
function App({ first }: { first: Screen }) {
  const [screen, setScreen] = useState(first);
  go = (next, params = {}) => {
    mockParams = params;
    setScreen(next);
  };
  mockGo.mockImplementation(go);
  if (screen === "join") return <TogetherJoinContainer />;
  if (screen === "start") return <TogetherStartContainer />;
  if (screen === "hub") return null;
  return (
    <TogetherLobbyContainer
      lobby={mockLobby}
      cloud={mockCloud as never}
      accountId={ME}
      workoutName="Push A"
      initialHostAudience={mockParams.togetherAudience as never}
      initialHostConnection={mockParams.togetherConnection as never}
      // Online hosts the open workout; Nearby can host without one.
      getWorkout={
        mockParams.togetherConnection === "online"
          ? () => ({ id: "own", userId: ME, exercises: [] }) as never
          : undefined
      }
    />
  );
}
type View = ReturnType<typeof renderWithTheme>;
const phase = () => mockLobby.getSnapshot().phase;
async function visit(screen: Screen, params?: Record<string, string>) {
  act(() => go(screen, params));
  await settle();
}
const findNearby = async (r: View) => {
  fireEvent.press(r.getByText("Find an open lobby nearby"));
  await settle();
};
const radioError = async (code: string) => {
  act(() => radios().forEach((x) => x.listener?.({ type: "error", code })));
  await settle();
};
const code = (value: string) =>
  Object.assign(new Error(value), { code: value });

/** Each way a Join can fail or end, up to leaving the screen. */
const ENDINGS: Record<
  string,
  {
    platform?: string;
    params?: () => Promise<Record<string, string>>;
    run(r: View): Promise<void>;
    left: string;
  }
> = {
  "permission refused, Wi-Fi still searching": {
    platform: "android",
    left: "browsing",
    async run(r) {
      await findNearby(r);
      answer!("denied");
      await settle();
      expect([google.on, lan.on]).toEqual([false, true]);
    },
  },
  "permission refused and Wi-Fi off": {
    platform: "android",
    left: "unavailable",
    async run(r) {
      lan.startDiscovery.mockRejectedValue(code("wifi_unavailable"));
      await findNearby(r);
      answer!("denied");
      await settle();
    },
  },
  "left with the permission prompt open": {
    platform: "android",
    left: "browsing",
    async run(r) {
      await findNearby(r);
      expect(prompts).toBe(1);
    },
  },
  "Wi-Fi and Bluetooth off": {
    left: "unavailable",
    async run(r) {
      lan.startDiscovery.mockRejectedValue(code("lan_unavailable"));
      google.startDiscovery.mockRejectedValue(code("nearby_unavailable"));
      await findNearby(r);
    },
  },
  "nothing found in time": {
    left: "browsing",
    async run(r) {
      await findNearby(r);
      await pass(BROWSE_DEADLINE_MS);
      expect(mockLobby.getSnapshot().searching).toBe(false);
    },
  },
  "a native error during the search": {
    left: "unavailable",
    async run(r) {
      await findNearby(r);
      await radioError("discovery_failed");
    },
  },
  "left while searching": { left: "browsing", run: findNearby },
  "left while searching, and the radio will not stop": {
    left: "browsing",
    async run(r) {
      await findNearby(r);
      for (const x of radios())
        x.stop.mockRejectedValueOnce(code("stop_failed"));
    },
  },
  "Together not prepared on this phone": {
    left: "unavailable",
    async run(r) {
      refusal = "offline-unprepared";
      await findNearby(r);
      expect(mockLobby.getSnapshot().error).toBe("offline-unprepared");
      refusal = undefined;
    },
  },
  "an invitation that cannot be used": {
    left: "unavailable",
    params: async () => ({ connection: "local", invitation: "not-signed" }),
    run: settle,
  },
  "a host that was never reached": {
    left: "unavailable",
    params: invitation,
    async run(r) {
      fireEvent.press(r.getByText("Ask the host and start"));
      await settle();
      expect(phase()).toBe("searching");
      await pass(BROWSE_DEADLINE_MS);
    },
  },
  "an invitation opened but not joined": {
    left: "selected",
    params: invitation,
    run: settle,
  },
};
async function invitation() {
  const host = await make(2, "ios");
  await host.host("Lower Body B");
  return {
    connection: "local",
    invitation: host.getSnapshot().invitation!,
  };
}

async function startWorkout(r: View, connection: "Nearby" | "Online") {
  await visit("start");
  fireEvent.press(r.getByRole("radio", { name: "Choose Push A" }));
  fireEvent.press(r.getByRole("radio", { name: new RegExp(`^${connection}`) }));
  fireEvent.press(r.getByText("Start workout together"));
  await settle();
  // Android asks again for a start the athlete makes.
  answer?.("denied");
  await settle();
}

describe.each(Object.entries(ENDINGS))("Join: %s", (_, ending) => {
  const begin = async () => {
    const params = (await ending.params?.()) ?? {};
    mockLobby = await make(1, ending.platform ?? "ios");
    const r = renderWithTheme(<App first="hub" />);
    await visit("join", params);
    await ending.run(r);
    expect(phase()).toBe(ending.left);
    const before = [starts(), prompts];
    await visit("hub");
    // Leaving never searches or asks.
    expect([starts(), prompts]).toEqual(before);
    for (const x of radios()) {
      x.startHost.mockClear();
      x.startDiscovery.mockClear();
      x.startDiscovery.mockImplementation(async () => {});
    }
    // A prompt still open is answered before anything else can be pressed.
    answer?.("denied");
    await settle();
    answer = undefined;
    expect(starts()).toBe(0);
    return r;
  };

  it("then Start with Nearby hosts", async () => {
    const r = await begin();
    await startWorkout(r, "Nearby");
    expect(r.queryByText(/Could not start sharing/)).toBeNull();
    expect(phase()).toBe("hosting");
    expect(lan.startHost).toHaveBeenCalledTimes(1);
  });
  it("then Start with Online opens Online, with the radio off", async () => {
    const r = await begin();
    await startWorkout(r, "Online");
    expect(r.queryByText(/Could not start sharing/)).toBeNull();
    expect(mockOnline).toHaveBeenLastCalledWith("friends");
    expect(phase()).toBe("idle");
    expect(starts()).toBe(0);
  });
});

it("Join: a failed search does not follow the athlete to an ordinary workout", async () => {
  mockLobby = await make(1, "ios");
  const r = renderWithTheme(<App first="join" />);
  await settle();
  await ENDINGS["a native error during the search"]!.run(r);
  await visit("session");
  expect(r.queryByText("Together · lobby")).toBeNull();
  expect(phase()).toBe("idle");
});

describe("a Nearby start that failed", () => {
  const failed = async () => {
    mockLobby = await make(1, "ios");
    lan.startHost.mockRejectedValueOnce(code("lan_unavailable"));
    google.startHost.mockRejectedValueOnce(code("nearby_unavailable"));
    const r = renderWithTheme(<App first="hub" />);
    await startWorkout(r, "Nearby");
    expect(phase()).toBe("unavailable");
    // Left by Back, not by the sheet's own Cancel.
    await visit("hub");
    return r;
  };
  it("then Join searches", async () => {
    const r = await failed();
    await visit("join");
    expect(starts()).toBe(2);
    await findNearby(r);
    expect(mockLobby.getSnapshot()).toMatchObject({
      phase: "browsing",
      searching: true,
    });
    expect(lan.on).toBe(true);
  });
  it("then Join opens an invitation", async () => {
    const me = await failed();
    const [mine, myLan, myGoogle] = [mockLobby, lan, google];
    const params = await invitation();
    [mockLobby, lan, google] = [mine, myLan, myGoogle];
    await visit("join", params);
    expect(me.getByText("Join this workout")).toBeTruthy();
    expect(phase()).toBe("selected");
  });
  it.each(["Nearby", "Online"] as const)("then Start with %s", async (how) => {
    const r = await failed();
    await startWorkout(r, how);
    expect(r.queryByText(/Could not start sharing/)).toBeNull();
    expect(phase()).toBe(how === "Nearby" ? "hosting" : "idle");
    if (how === "Online")
      expect(mockOnline).toHaveBeenLastCalledWith("friends");
  });
});

it("Start still refuses while a session is live, and leaves it running", async () => {
  mockLobby = await make(1, "ios");
  const r = renderWithTheme(<App first="hub" />);
  await mockLobby.host("Push A");
  await startWorkout(r, "Online");
  expect(r.getByText(/Could not start sharing/)).toBeTruthy();
  expect(phase()).toBe("hosting");
  expect(lan.on).toBe(true);
});
