import { PermissionsAndroid, Platform, type Permission } from "react-native";
import type { TogetherLanNative } from "../../../modules/together-lan";
import { holdBackground } from "./promptLifecycle";

/**
 * The runtime permissions Google Nearby Connections needs on this Android
 * version; the same list the native module checks (TogetherNearbyModule.kt).
 */
export function nearbyPermissions(sdk: number): Permission[] {
  const p = PermissionsAndroid.PERMISSIONS;
  return [
    // Android 12 can ignore a request for precise location that leaves out
    // approximate. Nearby needs precise: "Approximate" alone is a refusal.
    ...(sdk <= 32 ? [p.ACCESS_COARSE_LOCATION, p.ACCESS_FINE_LOCATION] : []),
    ...(sdk >= 31
      ? [p.BLUETOOTH_SCAN, p.BLUETOOTH_CONNECT, p.BLUETOOTH_ADVERTISE]
      : []),
    ...(sdk >= 33 ? [p.NEARBY_WIFI_DEVICES] : []),
  ];
}

/** Shows the system prompt for any not yet granted; true when all are. */
export async function requestNearbyPermissions(
  sdk: number = Number(Platform.Version),
  android: Pick<
    typeof PermissionsAndroid,
    "requestMultiple" | "RESULTS"
  > = PermissionsAndroid,
): Promise<boolean> {
  const wanted = nearbyPermissions(sdk);
  const results = await android.requestMultiple(wanted);
  return wanted.every(
    (permission) => results[permission] === android.RESULTS.GRANTED,
  );
}

/**
 * Asks for the Nearby permissions with the system prompt before Nearby
 * advertises or searches. Testers on Android were never asked and Nearby
 * found nobody; asking here, in JS, makes the prompt part of the flow
 * whatever the native module does.
 *
 * Two wrappers share the one answer, because the prompt and the refusal
 * reach different things:
 * - `before` goes around everything Nearby starts: nothing may be on the air
 *   while the prompt is open (`promptLifecycle`).
 * - `googleOnly` goes around the Google module, the only part that needs the
 *   permissions. A refusal fails it with `permission_denied` and leaves the
 *   LAN transport to run without it.
 */
export function nearbyPermissionPrompt(
  request: () => Promise<boolean>,
  hold: () => () => boolean = holdBackground,
) {
  // A stop while the prompt is up must not start Nearby when it closes.
  let generation = 0;
  let granted = false;
  const ask = async () => {
    const asked = ++generation;
    const release = hold();
    let answer = false;
    try {
      answer = await request();
    } catch {
      answer = false;
    }
    // Left for real while the prompt was up: the lobby has just been told.
    const background = release();
    if (background || asked !== generation)
      throw Object.assign(new Error("Nearby stopped"), { code: "cancelled" });
    granted = answer;
  };
  const check = async () => {
    if (!granted)
      throw Object.assign(new Error("Nearby permissions were not granted"), {
        code: "permission_denied",
      });
  };
  const startAfter = (
    native: TogetherLanNative,
    first: () => Promise<void>,
    stop: () => Promise<void>,
  ): TogetherLanNative => ({
    async startHost(lobbyId) {
      await first();
      await native.startHost(lobbyId);
    },
    async startDiscovery() {
      await first();
      await native.startDiscovery();
    },
    connect: (endpointId) => native.connect(endpointId),
    send: (peerId, frame) => native.send(peerId, frame),
    disconnect: (peerId) => native.disconnect(peerId),
    stop,
    addListener: (event, listener) => native.addListener(event, listener),
  });
  return {
    before: (native: TogetherLanNative) =>
      startAfter(native, ask, () => {
        generation++;
        return native.stop();
      }),
    googleOnly: (native: TogetherLanNative) =>
      startAfter(native, check, () => native.stop()),
  };
}
