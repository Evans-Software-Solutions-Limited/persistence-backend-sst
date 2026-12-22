import { PermissionsAndroid, Platform, type Permission } from "react-native";
import type { TogetherLanNative } from "../../../modules/together-lan";
import type { TogetherRadioStart } from "@/domain/ports/togetherLobby.port";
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

type Android = Pick<
  typeof PermissionsAndroid,
  "check" | "requestMultiple" | "RESULTS"
>;

/** The system's two halves: what is granted now, and the prompt for the rest. */
export function androidNearbyPermissions(
  sdk: number = Number(Platform.Version),
  android: Android = PermissionsAndroid,
): NearbyPermissionAccess {
  const wanted = nearbyPermissions(sdk);
  return {
    async granted() {
      const held = await Promise.all(wanted.map((p) => android.check(p)));
      return held.every(Boolean);
    },
    async request() {
      const results = await android.requestMultiple(wanted);
      return wanted.every(
        (permission) => results[permission] === android.RESULTS.GRANTED,
      );
    },
  };
}
export interface NearbyPermissionAccess {
  /** Never shows anything. */
  granted(): Promise<boolean>;
  /** Shows the system prompt for any not yet granted; true when all are. */
  request(): Promise<boolean>;
}

/**
 * What the lobby drives. Every start says who made it, so no caller can show
 * the prompt by accident. A plain native module fits: it ignores the extra.
 */
export interface TogetherLobbyNative extends Omit<
  TogetherLanNative,
  "startHost" | "startDiscovery"
> {
  startHost(lobbyId: string, start: TogetherRadioStart): Promise<void>;
  startDiscovery(start: TogetherRadioStart): Promise<void>;
  /**
   * Gives up a start still waiting on its permissions, at once. `stop` cannot:
   * the lobby queues it behind the start it would stop.
   */
  abandonStart?(): void;
}

/**
 * Asks for the Nearby permissions with the system prompt before Nearby
 * advertises or searches. Testers on Android were never asked and Nearby
 * found nobody; asking here, in JS, makes the prompt part of the flow
 * whatever the native module does.
 *
 * Only a start the athlete makes may ask. The lobby also starts the radio by
 * itself (every few seconds while a partner is out of reach), and asking then
 * put the prompt over a workout again and again after a refusal. Each start
 * checks afresh, so a change made in Settings counts from the next one.
 *
 * Two wrappers share the one answer, because the prompt and the refusal
 * reach different things:
 * - `before` goes around everything Nearby starts: nothing may be on the air
 *   while the prompt is open (`promptLifecycle`).
 * - `googleOnly` goes around the Google module, the only part that needs the
 *   permissions. Without them it fails with `permission_denied` and leaves
 *   the LAN transport to run without it.
 */
export function nearbyPermissionPrompt(
  access: NearbyPermissionAccess,
  hold: () => () => boolean = holdBackground,
) {
  // A stop while the prompt is up must not start Nearby when it closes.
  let generation = 0;
  let granted = false;
  const settle = async (start: TogetherRadioStart) => {
    const mine = ++generation;
    const assertWanted = () => {
      if (mine !== generation)
        throw Object.assign(new Error("Nearby stopped"), { code: "cancelled" });
    };
    let answer = await access.granted().catch(() => false);
    assertWanted();
    if (!answer && start === "person") {
      // Only while a prompt can be up: any other pause is the athlete leaving.
      const release = hold();
      answer = await access.request().catch(() => false);
      // Left for real while the prompt was up: the lobby has just been told.
      if (release()) generation++;
      assertWanted();
    }
    granted = answer;
  };
  return {
    before: (native: TogetherLanNative): TogetherLobbyNative => ({
      ...passThrough(native),
      async startHost(lobbyId, start) {
        await settle(start);
        await native.startHost(lobbyId);
      },
      async startDiscovery(start) {
        await settle(start);
        await native.startDiscovery();
      },
      abandonStart() {
        generation++;
      },
      stop() {
        generation++;
        return native.stop();
      },
    }),
    googleOnly: (native: TogetherLanNative): TogetherLanNative => {
      const check = () => {
        if (!granted)
          throw Object.assign(
            new Error("Nearby permissions were not granted"),
            {
              code: "permission_denied",
            },
          );
      };
      return {
        ...passThrough(native),
        async startHost(lobbyId) {
          check();
          await native.startHost(lobbyId);
        },
        async startDiscovery() {
          check();
          await native.startDiscovery();
        },
        stop: () => native.stop(),
      };
    },
  };
}
/** Native modules keep their methods off the object itself, so a spread would lose them. */
const passThrough = (
  native: TogetherLanNative,
): Pick<
  TogetherLanNative,
  "connect" | "send" | "disconnect" | "addListener"
> => ({
  connect: (endpointId) => native.connect(endpointId),
  send: (peerId, frame) => native.send(peerId, frame),
  disconnect: (peerId) => native.disconnect(peerId),
  addListener: (event, listener) => native.addListener(event, listener),
});
