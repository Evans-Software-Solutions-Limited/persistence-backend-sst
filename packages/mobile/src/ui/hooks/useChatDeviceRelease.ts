import { useEffect, useState } from "react";
import { AppState } from "react-native";

import {
  releasePendingChatDeviceCommand,
  releaseStaleChatDeviceCommand,
} from "@/application/commands/chat-device.command";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useOnlineStatus } from "./useOnlineStatus";

/**
 * PER-153: finish a sign-out's Stream push release. An athlete who signed out
 * offline (or before chat connected) leaves a "release pending" record; this
 * asks the server to release that token whenever the phone is online and in
 * the foreground: at launch, on reconnecting and on coming back to the app,
 * signed in or not. Mounted at the root, outside the signed-in tabs. Does
 * nothing when no record is pending.
 *
 * It also releases a registration an earlier launch stored for someone who
 * is no longer signed in (their session ended with the app closed), as soon
 * as auth has settled. Waiting for the next sign-out would leave their
 * coach's messages reaching whoever uses the phone meanwhile, and a phone
 * left signed out would never release it.
 */
export function useChatDeviceRelease(): void {
  const { api } = useAdapters();
  const { session, isLoading } = useAuth();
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

  // Online or not: offline it writes the release record, which the effect
  // below sends on reconnecting. While auth restores, a session about to
  // come back looks like nobody, so it waits.
  useEffect(() => {
    if (isLoading) return;
    void releaseStaleChatDeviceCommand(api, userId);
  }, [api, isLoading, userId]);

  useEffect(() => {
    if (online && foreground) void releasePendingChatDeviceCommand(api);
  }, [api, online, foreground]);
}
