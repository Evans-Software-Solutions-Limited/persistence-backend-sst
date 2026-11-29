import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { releasePendingChatDeviceCommand } from "@/application/commands/chat-device.command";
import { useAdapters } from "./useAdapters";
import { useOnlineStatus } from "./useOnlineStatus";

/**
 * PER-153: finish a sign-out's Stream push release. An athlete who signed out
 * offline (or before chat connected) leaves a "release pending" record; this
 * asks the server to release that token whenever the phone is online and in
 * the foreground: at launch, on reconnecting and on coming back to the app,
 * signed in or not. Mounted at the root, outside the signed-in tabs. Does
 * nothing when no record is pending.
 */
export function useChatDeviceRelease(): void {
  const { api } = useAdapters();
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

  useEffect(() => {
    if (online && foreground) void releasePendingChatDeviceCommand(api);
  }, [api, online, foreground]);
}
