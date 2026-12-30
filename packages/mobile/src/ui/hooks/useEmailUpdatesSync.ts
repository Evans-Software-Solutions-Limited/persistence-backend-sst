import { useEffect } from "react";
import {
  sendPendingAnswer,
  setSignedInEmail,
} from "@/application/emailUpdates/emailUpdates";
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
  const { session, isLoading } = useAuth();
  const online = useOnlineStatus();
  const email = session?.email ?? null;
  // Before any effect below or in a child can send: a held answer only goes
  // out while its own address is the one signed in. Not while the session is
  // still being read: "don't know yet" is not "signed out".
  if (!isLoading) setSignedInEmail(email);

  useEffect(() => {
    if (email && online) void sendPendingAnswer(api, email);
  }, [api, email, online]);
}
