import { PermissionsAndroid } from "react-native";
import type {
  TogetherLanEvent,
  TogetherLanNative,
} from "../../../../modules/together-lan";
import {
  nearbyPermissions,
  requestNearbyPermissions,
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
  const android = { requestMultiple, RESULTS: PermissionsAndroid.RESULTS };
  await expect(requestNearbyPermissions(34, android as never)).resolves.toBe(
    true,
  );
  expect(requestMultiple).toHaveBeenCalledWith(nearbyPermissions(34));
  requestMultiple.mockResolvedValueOnce({
    ...Object.fromEntries(nearbyPermissions(34).map((p) => [p, GRANTED])),
    [P.NEARBY_WIFI_DEVICES]: PermissionsAndroid.RESULTS.DENIED,
  });
  await expect(requestNearbyPermissions(34, android as never)).resolves.toBe(
    false,
  );
  // "Approximate" on Android 12: Nearby needs precise, so it is a refusal.
  requestMultiple.mockResolvedValueOnce({
    ...Object.fromEntries(nearbyPermissions(32).map((p) => [p, GRANTED])),
    [P.ACCESS_FINE_LOCATION]: PermissionsAndroid.RESULTS.DENIED,
  });
  await expect(requestNearbyPermissions(32, android as never)).resolves.toBe(
    false,
  );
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

it("asks before Nearby advertises or searches, and a refusal stops only the Google module", async () => {
  const inner = native();
  const request = jest.fn(async () => true);
  const prompt = nearbyPermissionPrompt(request);
  const wrapped = prompt.before(prompt.googleOnly(inner));
  await wrapped.startHost("lobby");
  await wrapped.startDiscovery();
  expect(request).toHaveBeenCalledTimes(2);
  expect(inner.startHost).toHaveBeenCalledWith("lobby");
  expect(inner.startDiscovery).toHaveBeenCalled();
  request.mockResolvedValueOnce(false);
  await expect(wrapped.startDiscovery()).rejects.toMatchObject({
    code: "permission_denied",
  });
  request.mockRejectedValueOnce(new Error("no activity"));
  await expect(wrapped.startHost("lobby")).rejects.toMatchObject({
    code: "permission_denied",
  });
  expect(inner.startDiscovery).toHaveBeenCalledTimes(1);
  expect(inner.startHost).toHaveBeenCalledTimes(1);
  // What needs no permission starts whatever the answer was.
  const lan = native();
  request.mockResolvedValueOnce(false);
  await prompt.before(lan).startDiscovery();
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

it("does not start Nearby when it was stopped while the prompt was up", async () => {
  const inner = native();
  let grant!: (value: boolean) => void;
  const wrapped = nearbyPermissionPrompt(
    () => new Promise((resolve) => (grant = resolve)),
  ).before(inner);
  const starting = wrapped.startDiscovery();
  await wrapped.stop();
  grant(true);
  await expect(starting).rejects.toMatchObject({ code: "cancelled" });
  expect(inner.stop).toHaveBeenCalled();
  expect(inner.startDiscovery).not.toHaveBeenCalled();
});
