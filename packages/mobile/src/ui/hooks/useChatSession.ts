import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { create } from "zustand";

import {
  applyChatEventCommand,
  connectChatCommand,
  flushChatOutboxCommand,
  refreshChatThreadsCommand,
  type ChatDeps,
  type ChatUnavailable,
} from "@/application/commands/chat.command";
import {
  phonePushDevice,
  registerChatDeviceCommand,
  registeredChatDeviceToken,
  releaseChatDeviceOnSignOutCommand,
  removeChatDeviceCommand,
  resetChatDevicesForTests,
} from "@/application/commands/chat-device.command";
import type { ChatReleaseStore } from "@/state/chat-push-release";
import { useNotificationPermissionSignal } from "@/state/notification-permission";
import type { ChatTransportPort } from "@/domain/ports/chat.port";
import type { NotificationsPort } from "@/domain/ports/notifications.port";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useOnlineStatus } from "./useOnlineStatus";

export type ChatStatus = "idle" | "connecting" | "ready" | ChatUnavailable;

type ChatSessionState = {
  status: ChatStatus;
  /** The thread on screen: its new messages aren't counted unread. */
  openChannelId: string | null;
  setStatus(status: ChatStatus): void;
  setOpenChannel(channelId: string | null): void;
};

/** Chat connection state shared by every chat screen. */
export const useChatStatus = create<ChatSessionState>((set) => ({
  status: "idle",
  openChannelId: null,
  setStatus: (status) => set({ status }),
  setOpenChannel: (openChannelId) => set({ openChannelId }),
}));

/**
 * The user the latest session run wants connected, or null (signed out,
 * backgrounded). A connect that finishes after its run was cancelled checks
 * this before keeping the websocket open (Inspector Brad, #584).
 */
let wanted: string | null = null;

/**
 * The user whose session was last torn down by signing out (or switching
 * account), not by backgrounding. A connect that lands after that removes
 * the push device before closing, so Stream stops pushing the signed-out
 * athlete's messages to this phone (Inspector Brad, #584).
 */
let signedOut: string | null = null;

/**
 * A sign-out teardown still running (device removal, then disconnect). A run
 * for the same user waits for it, so its `addDevice` can't be undone by the
 * removal (Inspector Brad, #584).
 */
let teardown: { userId: string; done: Promise<void> } | null = null;

/**
 * Test-only: forget the registered device between tests. `store` replaces
 * the device-global "release pending" record (PER-153).
 */
export function resetRegisteredChatDevice(store?: ChatReleaseStore): void {
  resetChatDevicesForTests(store);
  wanted = null;
  signedOut = null;
  teardown = null;
}

/**
 * After `userId` signed out: remove this phone's push device while still
 * connected as them, then close the connection, unless they signed back in
 * meanwhile (the new run keeps it) or another account now holds it.
 */
function tearDownChat(
  chat: ChatTransportPort,
  userId: string,
  notifications: Pick<
    NotificationsPort,
    "getNativePushToken" | "getPermissionStatus"
  >,
): Promise<void> {
  const done = (async () => {
    await unregisterChatDevice(chat, userId, notifications);
    if (wanted !== userId && chat.isConnectedAs(userId)) {
      await chat.disconnect();
    }
  })();
  const mine = { userId, done };
  teardown = mine;
  return done.finally(() => {
    if (teardown === mine) teardown = null;
  });
}

/**
 * Remove this phone's Stream push device for `userId` from the phone itself,
 * while still connected as them (Inspector Brad, #584). Since PER-153 the
 * server does this (release on sign-out, remove when now a coach); this
 * stays as a fallback. Never throws.
 *
 * The registration only knows this launch, so a device registered on an
 * earlier run (an athlete who has since become a coach) is looked up from
 * the phone when notifications are allowed; removing a device Stream doesn't
 * know is harmless.
 */
export async function unregisterChatDevice(
  chat: ChatTransportPort,
  userId: string,
  notifications: Pick<
    NotificationsPort,
    "getNativePushToken" | "getPermissionStatus"
  >,
): Promise<void> {
  if (!chat.isConnectedAs(userId)) return;
  const token =
    registeredChatDeviceToken(userId) ??
    (await phonePushDevice(notifications))?.token;
  if (!token || !chat.isConnectedAs(userId)) return;
  await chat.removeDevice(token);
}

/**
 * PER-136: owns the Stream connection while the tabs are mounted. When
 * signed in, online and in the foreground it connects (server-issued
 * token), listens for live messages, refreshes the threads and sends the
 * outbox. In the background it disconnects, so Stream pushes the athlete
 * instead. Without a chat adapter (tests, other harnesses) it does nothing.
 *
 * `registerPush` (athletes who aren't coaches): register this phone with
 * Stream's own push. Coaches get message pushes from our coach events
 * (Brad, 26 Nov), so they never register, or they'd get two.
 */
export function useChatSession(opts: {
  enabled: boolean;
  registerPush: boolean;
}): void {
  const { api, storage, chat, notifications } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const online = useOnlineStatus();
  const [foreground, setForeground] = useState(
    AppState.currentState !== "background",
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      setForeground(s !== "background");
    });
    return () => sub.remove();
  }, []);

  const active = opts.enabled && !!chat && !!userId && foreground;

  useEffect(() => {
    if (!chat || !userId) {
      wanted = null;
      return;
    }
    if (!active) {
      wanted = null;
      void chat.disconnect();
      useChatStatus.getState().setStatus("idle");
      return;
    }
    if (!online) {
      useChatStatus.getState().setStatus("offline");
      return;
    }
    wanted = userId;
    if (signedOut === userId) signedOut = null;
    const deps: ChatDeps = { api, storage, chat };
    let cancelled = false;
    const unsubscribe = chat.subscribe((event) => {
      if (event.type === "connection") {
        if (event.online) void flushChatOutboxCommand(deps, userId);
        return;
      }
      applyChatEventCommand(
        deps,
        userId,
        event,
        useChatStatus.getState().openChannelId,
      );
    });
    useChatStatus.getState().setStatus("connecting");
    void (async () => {
      // Signed out and straight back in: let the old teardown finish first,
      // so its device removal can't land after this run's `addDevice`.
      if (teardown?.userId === userId) await teardown.done;
      if (cancelled) return;
      // Once the token arrives, connect only if this user is still wanted,
      // or just signed out with nobody else in (to remove their device).
      // Another user signed in meanwhile: their connection stays, and their
      // `addDevice` moves this phone's token to them.
      const connected = await connectChatCommand(
        deps,
        userId,
        () => wanted === userId || (wanted === null && signedOut === userId),
      );
      if (cancelled) {
        // Signed out or backgrounded while the token was fetched: don't
        // leave a websocket open as this user (Stream would hold back their
        // pushes), unless a newer run still wants them connected. After a
        // sign-out the push device goes first, while still connected as
        // them; in the background it stays, so they still get pushes.
        if (wanted !== userId && chat.isConnectedAs(userId)) {
          if (signedOut === userId) {
            await tearDownChat(chat, userId, notifications);
          } else {
            await chat.disconnect();
          }
        }
        return;
      }
      if (!connected.ok) {
        useChatStatus.getState().setStatus(connected.error);
        // The thread list still loads, so cached threads stay current.
        await refreshChatThreadsCommand(deps, userId);
        return;
      }
      useChatStatus.getState().setStatus("ready");
      await refreshChatThreadsCommand(deps, userId);
      if (cancelled) return;
      await flushChatOutboxCommand(deps, userId);
      if (cancelled) return;
      if (!opts.registerPush) {
        // Coaches never register (PER-153): the server removes this phone's
        // device from them, and the phone does too, as a fallback.
        const token =
          registeredChatDeviceToken(userId) ??
          (await phonePushDevice(notifications))?.token;
        if (token) await removeChatDeviceCommand(api, userId, token);
        await unregisterChatDevice(chat, userId, notifications);
        return;
      }
      // PER-153: registered through our server, never from the phone, so
      // the server can take the token off this athlete after sign-out.
      const device = await phonePushDevice(notifications);
      if (!cancelled && device) {
        await registerChatDeviceCommand(
          api,
          userId,
          device,
          () => wanted === userId,
        );
      }
    })();
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [
    active,
    online,
    chat,
    api,
    storage,
    notifications,
    userId,
    opts.registerPush,
  ]);

  // Notifications allowed from an in-app prompt after the connection was
  // made: the run above found no token then (it never prompts), and the
  // app never left the foreground, so register the device now.
  const grantedCount = useNotificationPermissionSignal((s) => s.grantedCount);
  useEffect(() => {
    if (grantedCount === 0) return;
    if (!active || !opts.registerPush || !chat || !userId) return;
    if (!chat.isConnectedAs(userId)) return;
    let cancelled = false;
    void (async () => {
      const device = await phonePushDevice(notifications);
      if (cancelled || !device) return;
      await registerChatDeviceCommand(
        api,
        userId,
        device,
        () => wanted === userId,
      );
    })();
    return () => {
      cancelled = true;
    };
    // Only a new grant re-runs this; the session effect covers the rest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grantedCount]);

  // Signing out (or another account) closes the connection.
  // The device goes first, while still connected as the old user.
  useEffect(
    () => () => {
      if (chat && userId) {
        // A connect still waiting on its token must not keep (or register)
        // this user once they're gone.
        if (wanted === userId) wanted = null;
        signedOut = userId;
        // PER-153: queued now, before any next sign-in can register, so the
        // release never undoes it. Offline, the "release pending" record
        // stays until the phone is next online (`useChatDeviceRelease`).
        void releaseChatDeviceOnSignOutCommand(api, userId, notifications);
      }
      if (chat) {
        void (async () => {
          if (userId) {
            // A direct switch to another account may have connected it
            // meanwhile: only the connection that is still ours is closed.
            await tearDownChat(chat, userId, notifications);
          } else {
            await chat.disconnect();
          }
        })();
      }
      useChatStatus.getState().setStatus("idle");
    },
    [chat, userId, notifications, api],
  );
}
