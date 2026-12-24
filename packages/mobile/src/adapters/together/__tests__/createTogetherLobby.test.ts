import type { TogetherProvisioningPort } from "@/domain/ports/togetherProvisioning.port";
const mockLoads: string[] = [];
const mockClose = jest.fn();
const mockOpen = jest.fn();
const mockConstruct = jest.fn();
const mockDispose = jest.fn();
jest.mock("../../../../modules/together-lan", () => {
  mockLoads.push("lan");
  return { togetherLan: {} };
});
jest.mock("../../../../modules/together-nearby", () => ({
  togetherNearby: null,
}));
jest.mock("expo-crypto", () => {
  mockLoads.push("crypto");
  return { getRandomBytes: jest.fn(), randomUUID: jest.fn() };
});
jest.mock("expo-sqlite", () => {
  mockLoads.push("sqlite");
  return { openDatabaseSync: mockOpen };
});
jest.mock("../lobbyController", () => ({
  TogetherLobbyController: mockConstruct,
}));
const mockLog = { record: jest.fn() };
jest.mock("@/diagnostics/together/togetherLog", () => ({
  togetherLog: mockLog,
}));
const provisioning = {} as TogetherProvisioningPort;
let create: typeof import("../createTogetherLobby").createTogetherLobby;
beforeEach(() => {
  jest.resetModules();
  jest.clearAllMocks();
  mockLoads.length = 0;
  mockOpen.mockReset().mockReturnValue({ closeSync: mockClose });
  mockDispose.mockReset().mockResolvedValue(undefined);
  mockConstruct
    .mockReset()
    .mockImplementation(() => ({ dispose: mockDispose }));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  create = require("../createTogetherLobby").createTogetherLobby;
});
it("default-off and missing provisioning do not load LAN or SQLite", () => {
  expect(create(provisioning, "prod")).toBeUndefined();
  expect(create(undefined, "prod", true)).toBeUndefined();
  expect(mockLoads).toEqual([]);
});
it("isolates environment journals and disposes once after stopping", async () => {
  const a = create(provisioning, "prod", true)!;
  const b = create(provisioning, "staging", true)!;
  expect(mockOpen.mock.calls[0][0]).not.toEqual(mockOpen.mock.calls[1][0]);
  expect(mockConstruct.mock.calls[0][0]).toMatchObject({
    enabled: true,
    provisioning,
    diagnostics: mockLog,
    nearby: null,
  });
  // The LAN module is wrapped so every call and event reaches the Together log.
  const native = mockConstruct.mock.calls[0][0].native;
  expect(native).not.toBe(
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- the module registry is reset per test
    require("../../../../modules/together-lan").togetherLan,
  );
  expect(typeof native.addListener).toBe("function");
  await a.dispose();
  await a.dispose();
  expect(mockDispose).toHaveBeenCalledTimes(1);
  expect(mockClose).toHaveBeenCalledTimes(1);
  await b.dispose();
});
it("wires failures to the Sentry reporter, and runs without one that cannot load", () => {
  create(provisioning, "prod", true);
  expect(mockConstruct.mock.calls[0][0].report).toBe(
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- the module registry is reset per test
    require("@/diagnostics/together/togetherReport").reportTogetherFailure,
  );
  jest.resetModules();
  jest.doMock("@/diagnostics/together/togetherReport", () => {
    throw new Error("unavailable");
  });
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- the module registry is reset per test
  const fresh = require("../createTogetherLobby").createTogetherLobby;
  expect(fresh(provisioning, "prod", true)).toBeDefined();
  expect(mockConstruct.mock.calls.at(-1)[0].report).toBeUndefined();
  jest.dontMock("@/diagnostics/together/togetherReport");
});
it("keeps what either SDK said for the failure report", () => {
  create(provisioning, "https://api.test", true);
  const { native, sdkErrors } = mockConstruct.mock.calls[0][0];
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- the module registry is reset per test
  const { togetherLan } = require("../../../../modules/together-lan");
  let emit!: (event: unknown) => void;
  togetherLan.addListener = (_name: string, next: typeof emit) => {
    emit = next;
    return { remove: jest.fn() };
  };
  native.addListener("onEvent", jest.fn());
  emit({
    type: "log",
    message: "connection failed",
    data: { domain: "NWError.posix", errorCode: 60 },
  });
  expect(sdkErrors.recent()).toEqual([
    { transport: "lan", domain: "NWError.posix", code: 60 },
  ]);
});
it("closes failed construction and isolates unavailable native storage", () => {
  mockConstruct.mockImplementation(() => {
    throw Error("failure");
  });
  expect(create(provisioning, "prod", true)).toBeUndefined();
  expect(mockClose).toHaveBeenCalledTimes(1);
  mockOpen.mockImplementation(() => {
    throw Error("storage");
  });
  expect(create(provisioning, "prod", true)).toBeUndefined();
});
it("closes the database even when disposal fails", async () => {
  const a = create(provisioning, "prod", true)!;
  mockDispose.mockRejectedValueOnce(Error("stop"));
  await expect(a.dispose()).rejects.toThrow("stop");
  expect(mockClose).toHaveBeenCalledTimes(1);
});

it("gives search the account's accepted training partners from the social API, and nothing without it", async () => {
  const friends = jest.fn(async () => ({
    ok: true as const,
    value: {
      data: [
        { userId: "me", friendId: "partner", status: "accepted" },
        { userId: "asker", friendId: "me", status: "pending" },
      ],
      nextCursor: null,
    },
  }));
  create(provisioning, "prod", true, undefined, "android", undefined, {
    friends,
  } as never);
  const { friendIds } = mockConstruct.mock.calls[0][0];
  await expect(friendIds("me")).resolves.toEqual(["partner"]);
  create(provisioning, "prod", true);
  expect(mockConstruct.mock.calls[1][0].friendIds).toBeUndefined();
});
it("gives every phone one Nearby that runs both transports, preferring LAN on iOS and Nearby on Android", () => {
  // iOS on LAN only and Android on Google Nearby only never found each other.
  const nearbyModule = {
    startHost: jest.fn(async () => {}),
    startDiscovery: jest.fn(async () => {}),
    connect: jest.fn(),
    send: jest.fn(),
    disconnect: jest.fn(),
    stop: jest.fn(async () => {}),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
  };
  const dual = jest.fn(() => ({ dual: true }));
  const before = jest.fn((native: unknown) => ({ before: native }));
  const googleOnly = jest.fn((native: unknown) => ({ googleOnly: native }));
  for (const platform of ["ios", "android", undefined]) {
    jest.resetModules();
    jest.doMock("../../../../modules/together-nearby", () => ({
      togetherNearby: nearbyModule,
    }));
    jest.doMock("../dualTransport", () => ({ dualTransport: dual }));
    jest.doMock("../nearbyPermissions", () => ({
      nearbyPermissionPrompt: () => ({ before, googleOnly }),
      androidNearbyPermissions: jest.fn(),
    }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- the module registry is reset per test
    const fresh = require("../createTogetherLobby").createTogetherLobby;
    fresh(provisioning, "https://api.test", true, undefined, platform);
  }
  const [ios, android, other] = dual.mock.calls as unknown as {
    name: string;
    native: unknown;
    advertise?: boolean;
  }[][];
  expect(ios.map((t) => t.name)).toEqual(["lan", "nearby"]);
  expect(android.map((t) => t.name)).toEqual(["nearby", "lan"]);
  expect(other.map((t) => t.name)).toEqual(["nearby", "lan"]);
  // Whether an iPhone host is on Google Nearby too is the one constant.
  const { IPHONE_HOST_ADVERTISES_GOOGLE_NEARBY } = jest.requireActual<
    typeof import("@/domain/models/togetherNearby")
  >("@/domain/models/togetherNearby");
  const advertised = (call: { name: string; advertise?: boolean }[]) =>
    call.find((t) => t.name === "nearby")!.advertise;
  expect(advertised(ios)).toBe(IPHONE_HOST_ADVERTISES_GOOGLE_NEARBY);
  expect(advertised(android)).toBe(true);
  // Only Android asks for the Nearby permissions up front: before either
  // transport starts, with the answer deciding only the Google one.
  expect(googleOnly).toHaveBeenCalledTimes(1);
  expect(android[0].native).toEqual({ googleOnly: expect.anything() });
  expect(mockConstruct.mock.calls.map(([options]) => options.nearby)).toEqual([
    { dual: true },
    { before: { dual: true } },
    { dual: true },
  ]);
  for (const call of mockConstruct.mock.calls)
    expect(call[0].defaultTransport).toBeUndefined();
  jest.dontMock("../../../../modules/together-nearby");
  jest.dontMock("../dualTransport");
  jest.dontMock("../nearbyPermissions");
});
describe("Android's Nearby permissions, through the real composition (PER-249)", () => {
  const nativeModule = () => ({
    startHost: jest.fn(async (_lobbyId: string) => {}),
    startDiscovery: jest.fn(async () => {}),
    connect: jest.fn(),
    send: jest.fn(),
    disconnect: jest.fn(),
    stop: jest.fn(async () => {}),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
  });
  const lobbyId = "00000003-1111-4111-8111-111111111111";
  /** Only the native modules and Android's own dialog and app state are simulated. */
  function phone(sdk: number) {
    const lan = nativeModule(),
      google = nativeModule();
    jest.resetModules();
    jest.doMock("../../../../modules/together-lan", () => ({
      togetherLan: lan,
    }));
    jest.doMock("../../../../modules/together-nearby", () => ({
      togetherNearby: google,
    }));
    /* eslint-disable @typescript-eslint/no-require-imports -- the module registry is reset per test */
    const { AppState, PermissionsAndroid, Platform } =
      require("react-native") as typeof import("react-native");
    // Set on this test's own copy of React Native, which goes with the registry.
    Object.defineProperty(Platform, "Version", { get: () => sdk });
    let app!: (state: string) => void;
    jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_, callback) => {
        app = callback as never;
        return { remove: jest.fn() } as never;
      });
    jest.spyOn(PermissionsAndroid, "check").mockResolvedValue(false);
    let answer!: (refused?: string[]) => void;
    const asked = jest
      .spyOn(PermissionsAndroid, "requestMultiple")
      .mockImplementation(
        (wanted) =>
          new Promise((resolve) => {
            answer = (refused = []) =>
              resolve(
                Object.fromEntries(
                  wanted.map((permission) => [
                    permission,
                    refused.includes(permission) ? "denied" : "granted",
                  ]),
                ) as never,
              );
          }),
      );
    const { togetherAppState } =
      require("../promptLifecycle") as typeof import("../promptLifecycle");
    const heard = jest.fn();
    togetherAppState.addEventListener("change", heard);
    const fresh = require("../createTogetherLobby") as {
      createTogetherLobby: typeof create;
    };
    /* eslint-enable @typescript-eslint/no-require-imports */
    fresh.createTogetherLobby(provisioning, "p", true, undefined, "android");
    const nearby = mockConstruct.mock.calls.at(-1)![0].nearby;
    return {
      lan,
      google,
      asked,
      heard,
      P: PermissionsAndroid.PERMISSIONS,
      nearby,
      app: (state: string) => app(state),
      answer: (refused?: string[]) => answer(refused),
    };
  }
  afterEach(() => {
    jest.dontMock("../../../../modules/together-nearby");
    jest.dontMock("../../../../modules/together-lan");
    // The file's own module mocks, for the tests that follow.
    jest.doMock("../../../../modules/together-nearby", () => ({
      togetherNearby: null,
    }));
    jest.doMock("../../../../modules/together-lan", () => ({
      togetherLan: {},
    }));
  });
  const flush = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  describe.each(["startHost", "startDiscovery"] as const)("%s", (start) => {
    const begin = async (sdk: number) => {
      const p = phone(sdk);
      const outcome = (
        start === "startHost"
          ? p.nearby.startHost(lobbyId, "person")
          : p.nearby.startDiscovery("person")
      ).then(
        () => "started",
        (error: { code?: string }) => error.code,
      );
      await flush();
      // Nothing is on the air while Android asks.
      expect(p.lan[start]).not.toHaveBeenCalled();
      expect(p.google[start]).not.toHaveBeenCalled();
      return { ...p, outcome };
    };
    it.each([30, 31, 32, 35])("granted starts both (API %s)", async (sdk) => {
      const p = await begin(sdk);
      p.answer();
      await expect(p.outcome).resolves.toBe("started");
      expect(p.google[start]).toHaveBeenCalledTimes(1);
      expect(p.lan[start]).toHaveBeenCalledTimes(1);
    });
    it.each([30, 31, 32, 35])(
      "refused still starts LAN, and only LAN (API %s)",
      async (sdk) => {
        const p = await begin(sdk);
        p.answer(p.asked.mock.calls[0]![0] as string[]);
        await expect(p.outcome).resolves.toBe("started");
        expect(p.google[start]).not.toHaveBeenCalled();
        expect(p.lan[start]).toHaveBeenCalledTimes(1);
      },
    );
    it.each([31, 32])(
      "Approximate only counts as a refusal for Google Nearby (API %s)",
      async (sdk) => {
        const p = await begin(sdk);
        expect(p.asked.mock.calls[0]![0]).toEqual(
          expect.arrayContaining([
            p.P.ACCESS_COARSE_LOCATION,
            p.P.ACCESS_FINE_LOCATION,
          ]),
        );
        p.answer([p.P.ACCESS_FINE_LOCATION]);
        await expect(p.outcome).resolves.toBe("started");
        expect(p.google[start]).not.toHaveBeenCalled();
        expect(p.lan[start]).toHaveBeenCalledTimes(1);
      },
    );
    it.each(["granted", "refused"])(
      "stopped during the prompt starts neither (%s)",
      async (how) => {
        const p = await begin(32);
        await p.nearby.stop();
        p.answer(how === "refused" ? [p.P.ACCESS_FINE_LOCATION] : []);
        await expect(p.outcome).resolves.toBe("cancelled");
        expect(p.google[start]).not.toHaveBeenCalled();
        expect(p.lan[start]).not.toHaveBeenCalled();
      },
    );
    it.each(["granted", "refused"])(
      "really leaving the app during the prompt starts neither (%s)",
      async (how) => {
        const p = await begin(32);
        p.app("background");
        expect(p.heard).not.toHaveBeenCalled();
        p.answer(how === "refused" ? [p.P.ACCESS_FINE_LOCATION] : []);
        await expect(p.outcome).resolves.toBe("cancelled");
        expect(p.heard).toHaveBeenCalledWith("background");
        expect(p.google[start]).not.toHaveBeenCalled();
        expect(p.lan[start]).not.toHaveBeenCalled();
      },
    );
  });
});
it("keeps a phone without the Nearby module on LAN alone", () => {
  create(provisioning, "https://api.test", true, undefined, "ios");
  expect(mockConstruct).toHaveBeenCalledWith(
    expect.objectContaining({ nearby: null }),
  );
});
