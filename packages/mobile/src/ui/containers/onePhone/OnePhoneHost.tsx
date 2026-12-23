import { useCallback, useEffect, useRef } from "react";
import { useSegments } from "expo-router";
import { useActiveWorkout } from "@/state/active-workout";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAppForeground } from "@/ui/hooks/useAppForeground";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnePhoneSender } from "@/ui/hooks/useOnePhoneSession";
import { usePartnerRequestOffer } from "@/ui/hooks/usePartnerRequestOffer";
import { useRefreshOnePhoneWaiting } from "@/ui/hooks/useOnePhoneWaiting";
import { PartnerRequestSheet } from "@/ui/presenters/onePhone/PartnerRequestSheet";

/**
 * A workout is open (minimised too), or being logged, rated or reviewed. The
 * summary comes after it. Read on each render, so it follows every start, end
 * and change of screen.
 */
function useDuringWorkout(userId: string): boolean {
  const { storage } = useAdapters();
  const segments = useSegments() as readonly string[];
  // The whole store: ending a workout it never heard of must still re-render.
  useActiveWorkout();
  return (
    (segments[1] === "session" && segments[2] !== "summary") ||
    storage.getActiveSession(userId) != null
  );
}

/** On any screen, but never during a workout (Brad, 23 Dec 2026). */
function PartnerRequests({ userId }: { userId: string }) {
  const { offer, busy, failed, accept, dismiss, check } =
    usePartnerRequestOffer(userId);
  const show = !useDuringWorkout(userId);
  // After the workout, a request it hid is offered again, unless it was
  // answered or withdrawn meanwhile.
  const shown = useRef(show);
  useEffect(() => {
    if (show && !shown.current) void check();
    shown.current = show;
  }, [show, check]);
  return (
    <PartnerRequestSheet
      offer={show ? offer : null}
      busy={busy}
      failed={failed}
      onAccept={() => void accept()}
      onNotNow={dismiss}
    />
  );
}

/** Keeps the waiting list fresh: on launch, on each return, and on its push. */
function WaitingWorkoutsRefresh() {
  const { notifications } = useAdapters();
  const refresh = useRefreshOnePhoneWaiting();
  useEffect(() => refresh(), [refresh]);
  useAppForeground(refresh);
  const onReceived = useCallback(
    (info?: { type: string | null }) => {
      if (info?.type === "sent_workout") refresh();
    },
    [refresh],
  );
  useEffect(
    () => notifications.addNotificationReceivedListener(onReceived),
    [notifications, onReceived],
  );
  return null;
}

/** Partners' halves of my own one-phone workouts, sent once there's a way. */
function OnePhoneSender({ userId }: { userId: string }) {
  useOnePhoneSender(userId);
  return null;
}

/** One per signed-in app, above the screens (PER-254). */
export function OnePhoneHost() {
  const userId = useAuth().session?.userId ?? null;
  if (!userId) return null;
  return (
    <>
      <WaitingWorkoutsRefresh key={`waiting:${userId}`} />
      <OnePhoneSender key={`sender:${userId}`} userId={userId} />
      <PartnerRequests key={`requests:${userId}`} userId={userId} />
    </>
  );
}
