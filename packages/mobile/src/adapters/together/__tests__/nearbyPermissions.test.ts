import { PermissionsAndroid } from "react-native";
import type {
  TogetherLanEvent,
  TogetherLanNative,
} from "../../../../modules/together-lan";
import {
  nearbyPermissions,
  androidNearbyPermissions,
  nearbyPermissionPrompt,
} from "../nearbyPermissions";

const P = PermissionsAndroid.PERMISSIONS;
const GRANTED = PermissionsAndroid.RESULTS.GRANTED;

it("asks for what Nearby needs on each Android version", () => {
  expect(nearbyPermissions(30)).toEqual([
    P.ACCESS_COARSE_LOCATION,
    P.ACCESS_FINE_LOCATION,
  ]);
  expect(nearbyPermissions(32)).toEqual([
    P.ACCESS_COARSE_LOCATION,
    P.ACCESS_FINE_LOCATION,
    P.BLUETOOTH_SCAN,
    P.BLUETOOTH_CONNECT,
    P.BLUETOOTH_ADVERTISE,
  ]);
  expect(nearbyPermissions(35)).toEqual([
    P.BLUETOOTH_SCAN,
    P.BLUETOOTH_CONNECT,
    P.BLUETOOTH_ADVERTISE,
    P.NEARBY_WIFI_DEVICES,
  ]);
});

it("shows the system prompt and needs every permission granted", async () => {
  const requestMultiple = jest.fn(
    async (wanted: string[]): Promise<Record<string, string>> =>
      Object.fromEntries(wanted.map((p) => [p, GRANTED])),
  );
  const check = jest.fn(async (_permission: string) => true);
  const android = {
    check,
    requestMultiple,
    RESULTS: PermissionsAndroid.RESULTS,
  };
  await expect(
    androidNearbyPermissions(34, android as never).request(),
  ).resolves.toBe(true);
  expect(requestMultiple).toHaveBeenCalledWith(nearbyPermissions(34));
  requestMultiple.mockResolvedValueOnce({
    ...Object.fromEntries(nearbyPermissions(34).map((p) => [p, GRANTED])),
    [P.NEARBY_WIFI_DEVICES]: PermissionsAndroid.RESULTS.DENIED,
  });
  await expect(
    androidNearbyPermissions(34, android as never).request(),
  ).resolves.toBe(false);
  // Looking at what is held shows nothing, and needs every one too.
  const asked = requestMultiple.mock.calls.length;
  const access = androidNearbyPermissions(32, android as never);
  await expect(access.granted()).resolves.toBe(true);
  expect(check.mock.calls.map(([p]) => p)).toEqual(nearbyPermissions(32));
  check.mockImplementation(async (p) => p !== P.ACCESS_FINE_LOCATION);
  await expect(access.granted()).resolves.toBe(false);
  expect(requestMultiple).toHaveBeenCalledTimes(asked);
  // "Approximate" on Android 12: Nearby needs precise, so it is a refusal.
  requestMultiple.mockResolvedValueOnce({
    ...Object.fromEntries(nearbyPermissions(32).map((p) => [p, GRANTED])),
    [P.ACCESS_FINE_LOCATION]: PermissionsAndroid.RESULTS.DENIED,
  });
  await expect(
    androidNearbyPermissions(32, android as never).request(),
  ).resolves.toBe(false);
});

function native() {
  return {
    startHost: jest.fn(async (_lobbyId: string) => {}),
    startDiscovery: jest.fn(async () => {}),
    connect: jest.fn(async (_endpointId: string) => {}),
    send: jest.fn(async (_peerId: string, _frame: string) => {}),
    disconnect: jest.fn(async (_peerId: string) => {}),
    stop: jest.fn(async () => {}),
    addListener: jest.fn(
      (_event: "onEvent", _listener: (event: TogetherLanEvent) => void) => ({
        remove: () => {},
      }),
    ),
  } satisfies TogetherLanNative;
}

/** A phone holding nothing yet, whose prompt answers `request`. */
const access = (request: () => Promise<boolean>, granted = false) => ({
  granted: jest.fn(async () => granted),
  request: jest.fn(request),
});

it("asks before Nearby advertises or searches, and a refusal stops only the Google module", async () => {
  const inner = native(),
    lan = native();
  const phone = access(async () => true);
  const prompt = nearbyPermissionPrompt(phone);
  const wrapped = prompt.before(prompt.googleOnly(inner));
  await wrapped.startHost("lobby", "person");
  await wrapped.startDiscovery("person");
  expect(phone.request).toHaveBeenCalledTimes(2);
  expect(inner.startHost).toHaveBeenCalledWith("lobby");
  expect(inner.startDiscovery).toHaveBeenCalled();
  phone.request.mockResolvedValueOnce(false);
  await expect(wrapped.startDiscovery("person")).rejects.toMatchObject({
    code: "permission_denied",
  });
  phone.request.mockRejectedValueOnce(new Error("no activity"));
  await expect(wrapped.startHost("lobby", "person")).rejects.toMatchObject({
    code: "permission_denied",
  });
  expect(inner.startDiscovery).toHaveBeenCalledTimes(1);
  expect(inner.startHost).toHaveBeenCalledTimes(1);
  // What needs no permission starts whatever the answer was.
  phone.request.mockResolvedValueOnce(false);
  await prompt.before(lan).startDiscovery("person");
  expect(lan.startDiscovery).toHaveBeenCalledTimes(1);
  // Everything else passes straight through.
  await wrapped.connect("e");
  await wrapped.send("p", "f");
  await wrapped.disconnect("p");
  const listener = jest.fn();
  wrapped.addListener("onEvent", listener);
  expect(inner.connect).toHaveBeenCalledWith("e");
  expect(inner.send).toHaveBeenCalledWith("p", "f");
  expect(inner.disconnect).toHaveBeenCalledWith("p");
  expect(inner.addListener).toHaveBeenCalledWith("onEvent", listener);
});

it("opens no prompt and no hold for an automatic start, or when all is granted", async () => {
  const inner = native();
  const hold = jest.fn(() => () => false);
  const missing = access(async () => true);
  const prompt = nearbyPermissionPrompt(missing, hold);
  const google = prompt.before(prompt.googleOnly(inner));
  await expect(google.startDiscovery("automatic")).rejects.toMatchObject({
    code: "permission_denied",
  });
  // The answer is read afresh each time: granted in Settings since.
  missing.granted.mockResolvedValue(true);
  await google.startDiscovery("automatic");
  await google.startHost("lobby", "person");
  expect(inner.startDiscovery).toHaveBeenCalledTimes(1);
  expect(inner.startHost).toHaveBeenCalledTimes(1);
  // A check that fails counts as not granted.
  missing.granted.mockRejectedValueOnce(new Error("no activity"));
  await expect(google.startDiscovery("automatic")).rejects.toMatchObject({
    code: "permission_denied",
  });
  expect(missing.request).not.toHaveBeenCalled();
  expect(hold).not.toHaveBeenCalled();
});

it.each(["stop", "abandonStart"] as const)(
  "does not start Nearby after %s while the prompt was up",
  async (end) => {
    const inner = native();
    let grant!: (value: boolean) => void;
    const wrapped = nearbyPermissionPrompt(
      access(() => new Promise((resolve) => (grant = resolve))),
    ).before(inner);
    const starting = wrapped.startDiscovery("person");
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await wrapped[end]!();
    grant(true);
    await expect(starting).rejects.toMatchObject({ code: "cancelled" });
    expect(inner.stop).toHaveBeenCalledTimes(end === "stop" ? 1 : 0);
    expect(inner.startDiscovery).not.toHaveBeenCalled();
  },
);
