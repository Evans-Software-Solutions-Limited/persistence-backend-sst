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
    ...(sdk <= 32 ? [p.ACCESS_FINE_LOCATION] : []),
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
 * whatever the native module does. A refusal fails the start with
 * `permission_denied`, which the lobby explains.
 *
 * Wrap everything that Nearby starts, not the Google module alone: nothing
 * may be on the air while the prompt is open (`promptLifecycle`).
 */
export function withNearbyPermissionPrompt(
  native: TogetherLanNative,
  request: () => Promise<boolean>,
  hold: () => () => boolean = holdBackground,
): TogetherLanNative {
  // A stop while the prompt is up must not start Nearby when it closes.
  let generation = 0;
  const ask = async () => {
    const asked = ++generation;
    const release = hold();
    let granted = false;
    try {
      granted = await request();
    } catch {
      granted = false;
    }
    // Left for real while the prompt was up: the lobby has just been told.
    const background = release();
    if (background || asked !== generation)
      throw Object.assign(new Error("Nearby stopped"), { code: "cancelled" });
    if (!granted)
      throw Object.assign(new Error("Nearby permissions were not granted"), {
        code: "permission_denied",
      });
  };
  return {
    async startHost(lobbyId) {
      await ask();
      await native.startHost(lobbyId);
    },
    async startDiscovery() {
      await ask();
      await native.startDiscovery();
    },
    connect: (endpointId) => native.connect(endpointId),
    send: (peerId, frame) => native.send(peerId, frame),
    disconnect: (peerId) => native.disconnect(peerId),
    stop: () => {
      generation++;
      return native.stop();
    },
    addListener: (event, listener) => native.addListener(event, listener),
  };
}
