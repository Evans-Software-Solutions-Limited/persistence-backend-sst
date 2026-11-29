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
    if (!chat || !userId) return;
    if (!active) {
      void chat.disconnect();
      useChatStatus.getState().setStatus("idle");
      return;
    }
    if (!online) {
      useChatStatus.getState().setStatus("offline");
      return;
    }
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
      const connected = await connectChatCommand(deps, userId);
      if (cancelled) return;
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
      if (cancelled || !opts.registerPush) return;
      if (!notifications.getNativePushToken) return;
      if ((await notifications.getPermissionStatus()) !== "granted") return;
      const native = await notifications.getNativePushToken();
      if (!cancelled && native.ok) {
        await chat.addDevice(native.value.token, native.value.provider);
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

  // Signing out (or another account) closes the connection.
  useEffect(
    () => () => {
      void chat?.disconnect();
      useChatStatus.getState().setStatus("idle");
    },
    [chat, userId],
  );
}
