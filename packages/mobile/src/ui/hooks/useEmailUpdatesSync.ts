import { useEffect } from "react";
import { sendPendingAnswer } from "@/application/emailUpdates/emailUpdates";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useOnlineStatus } from "./useOnlineStatus";

/**
 * Sends an email answer still waiting on this phone once its account is signed
 * in (PER-266): the sign-up box's answer, given before there was a session, or
 * one given offline. Mounted once, at the root.
 */
export function useEmailUpdatesSync(): void {
  const { api } = useAdapters();
  const { session } = useAuth();
  const online = useOnlineStatus();
  const email = session?.email ?? null;

  useEffect(() => {
    if (email && online) void sendPendingAnswer(api, email);
  }, [api, email, online]);
}
