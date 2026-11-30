/**
 * Stream push devices through our server (PER-153).
 *
 * The phone never adds its own Stream device. It registers through
 * `POST /chat/devices`, so the server always knows which athlete holds this
 * phone's token and can take it off them:
 *
 *  - Signing in (athletes only): `registerChatDeviceCommand`. The server
 *    first takes the token off any other user, so a second athlete signing in
 *    on the same phone moves it.
 *  - Signing out, online or not: `releaseChatDeviceOnSignOutCommand` writes
 *    the "release pending" record (the token only) and asks the server, with
 *    no sign-in needed, to release the token from whoever holds it. When that
 *    can't reach the server, `releasePendingChatDeviceCommand` tries again
 *    whenever the phone is next online, whoever is signed in by then.
 *  - Now a coach (signed in): `removeChatDeviceCommand` removes the caller's
 *    own device. Coaches never register: coach events push their messages.
 *
 * Every call runs one at a time, in the order asked, so a release can never
 * land after the next sign-in's registration and undo it. Tokens are never
 * logged.
 */
import type { ApiError } from "@/shared/errors";
import type { ApiPort } from "@/domain/ports/api.port";
import type { NotificationsPort } from "@/domain/ports/notifications.port";
import {
  asyncStorageChatReleaseStore,
  type ChatReleaseStore,
} from "@/state/chat-push-release";

export type ChatDeviceApi = Pick<
  ApiPort,
  "registerChatDevice" | "removeChatDevice" | "releaseChatDevice"
>;

export type PushTokenSource = Pick<
  NotificationsPort,
  "getNativePushToken" | "getPermissionStatus"
>;

export type PhoneDevice = { token: string; provider: "apn" | "firebase" };

let store: ChatReleaseStore = asyncStorageChatReleaseStore;
let chain: Promise<unknown> = Promise.resolve();
/**
 * The device this phone registered on this launch, and for whom. The store
 * keeps it too ("registered"), so a sign-out on a later launch knows it.
 */
let registered: { userId: string; token: string } | null = null;

/**
 * How long a sign-out waits for the native token when no registered device
 * is stored. APNs/FCM may not answer while offline; sign-out must not wait.
 */
export const NATIVE_TOKEN_LOOKUP_MS = 2000;

/** Test-only: swap the release record's store and forget all state. */
export function resetChatDevicesForTests(
  next: ChatReleaseStore = asyncStorageChatReleaseStore,
): void {
  store = next;
  chain = Promise.resolve();
  registered = null;
}

/** The device registered on this launch for `userId`, if any. */
export function registeredChatDeviceToken(userId: string): string | null {
  return registered?.userId === userId ? registered.token : null;
}

/** Run device calls one at a time, in order. A failure never breaks the line. */
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.catch(() => undefined);
  return run;
}

/**
 * This phone's native push token, only when notifications are allowed (it
 * never prompts). Null when there is none to use.
 */
export async function phonePushDevice(
  notifications: PushTokenSource,
): Promise<PhoneDevice | null> {
  if (!notifications.getNativePushToken) return null;
  if ((await notifications.getPermissionStatus()) !== "granted") return null;
  const native = await notifications.getNativePushToken();
  return native.ok ? native.value : null;
}

/** `lookup`, or null if it hasn't answered within `ms`. Never throws. */
async function withDeadline<T>(
  lookup: Promise<T | null>,
  ms: number,
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([lookup.catch(() => null), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Register this phone for Stream pushes to `userId`, unless they're no longer
 * wanted by the time it's this call's turn (signed out meanwhile). A pending
 * release of the same token is done too: the server moved it.
 */
export function registerChatDeviceCommand(
  api: ChatDeviceApi,
  userId: string,
  device: PhoneDevice,
  stillWanted: () => boolean = () => true,
): Promise<boolean> {
  return serial(async () => {
    if (!stillWanted()) return false;
    const result = await api.registerChatDevice(device);
    if (!result.ok) return false;
    registered = { userId, token: device.token };
    await store.setRegistered(registered);
    await store.clear(device.token);
    return true;
  });
}

/** Remove `userId`'s own device (signed in, now a coach). */
export function removeChatDeviceCommand(
  api: ChatDeviceApi,
  userId: string,
  token: string,
): Promise<boolean> {
  return serial(async () => {
    const result = await api.removeChatDevice(token);
    if (result.ok) {
      if (registeredChatDeviceToken(userId) === token) registered = null;
      await store.clearRegistered(token);
    }
    return result.ok;
  });
}

/**
 * `userId` signed out (or another account took over): record this phone's
 * token as "release pending", then ask the server to release it. Call it
 * synchronously from the sign-out, so it's queued before any next sign-in's
 * registration. Offline, the record stays for `releasePendingChatDeviceCommand`.
 *
 * The token comes from the stored registration (this launch or an earlier
 * one), so no permission check or native call stands between sign-out and
 * the record. Only when none is stored is the phone asked, briefly.
 */
export function releaseChatDeviceOnSignOutCommand(
  api: ChatDeviceApi,
  userId: string,
  notifications: PushTokenSource,
): Promise<void> {
  return serial(async () => {
    const known = registered ?? (await store.getRegistered());
    // Another account registered this phone on this launch: it's theirs now.
    // A stored registration from an earlier launch that names someone else
    // is stale (their session ended without a sign-out here): release it.
    // Each account switch on this launch queues its release before the next
    // registration, so a stored record can't belong to a live session.
    if (registered && registered.userId !== userId) return;
    registered = null;
    const token =
      known?.token ??
      (
        await withDeadline(
          phonePushDevice(notifications),
          NATIVE_TOKEN_LOOKUP_MS,
        )
      )?.token;
    if (!token) return;
    await store.set(token);
    await store.clearRegistered(token);
    await releaseNow(api);
  });
}

/**
 * A registration stored by an earlier launch for someone other than
 * `currentUserId` (null: nobody signed in) is stale: that athlete's session
 * ended with the app closed, so their sign-out never ran here and they still
 * hold this phone's token. Release it now, at session start or with nobody
 * signed in, rather than waiting for the next sign-out: until then their
 * coach's messages would reach whoever is using the phone. Call it only once
 * auth has settled, or a session still being restored looks like nobody.
 *
 * Does nothing when this launch registered (the sign-out path owns that
 * device) or the stored registration is the signed-in user's own.
 */
export function releaseStaleChatDeviceCommand(
  api: ChatDeviceApi,
  currentUserId: string | null,
): Promise<void> {
  return serial(async () => {
    if (registered) return;
    const stored = await store.getRegistered();
    if (!stored || stored.userId === currentUserId) return;
    await store.set(stored.token);
    await store.clearRegistered(stored.token);
    await releaseNow(api);
  });
}

/**
 * Release a token still pending from an earlier sign-out. Safe to call at
 * any time, signed in or not; does nothing when no record is pending.
 */
export function releasePendingChatDeviceCommand(
  api: ChatDeviceApi,
): Promise<void> {
  return serial(() => releaseNow(api));
}

async function releaseNow(api: ChatDeviceApi): Promise<void> {
  const token = await store.get();
  if (!token) return;
  const result = await api.releaseChatDevice(token);
  if (result.ok || isFinal(result.error)) await store.clear(token);
}

/**
 * A refusal retrying can't change (e.g. 422 for a malformed token). Offline,
 * timeouts, rate limits and server errors keep the record for next time.
 */
function isFinal(error: ApiError): boolean {
  const status = error.status;
  return (
    status !== undefined &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    status !== 429
  );
}
