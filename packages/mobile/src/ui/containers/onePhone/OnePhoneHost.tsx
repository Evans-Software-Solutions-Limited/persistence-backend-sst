import { useCallback, useEffect, useMemo, useRef } from "react";
import { useSegments } from "expo-router";
import { useActiveWorkout } from "@/state/active-workout";
import { useFuelSheets } from "@/state/fuel-sheets";
import { useHomeSheets } from "@/state/home-sheets";
import { usePartnerRequests } from "@/state/partner-requests";
import { useQuickActions } from "@/state/quick-actions";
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
function useWorkoutNow(userId: string): { onScreen: boolean; open: boolean } {
  const { storage } = useAdapters();
  const segments = useSegments() as readonly string[];
  // The whole store: ending a workout it never heard of must still re-render.
  useActiveWorkout();
  return {
    onScreen: segments[1] === "session" && segments[2] !== "summary",
    open: storage.getActiveSession(userId) != null,
  };
}

/** P's menu is up, or a sheet one of its actions opens (PER-242). */
function useQuickActionsUp(): boolean {
  const menu = useQuickActions((s) => s.panelOpen || s.sheet !== null);
  const quickLog = useHomeSheets((s) => s.sheet !== null);
  const food = useFuelSheets((s) => s.sheet !== null);
  return menu || quickLog || food;
}

/**
 * On any screen, but never during a workout (Brad, 23 Dec 2026), unless this
 * person has their own QR open: then they are asking for it, and the screen
 * with the QR draws the sheet (`OwnQrRequestSheet`). It also waits for P's menu
 * and the sheets opened from it to close.
 */
function PartnerRequests({ userId }: { userId: string }) {
  const { offer, busy, failed, accept, dismiss, check } =
    usePartnerRequestOffer(userId);
  const workout = useWorkoutNow(userId);
  const ownQrVisible = usePartnerRequests((s) => s.ownQrVisible);
  const quickActionsUp = useQuickActionsUp();
  const here = !workout.onScreen && !workout.open && !quickActionsUp;
  const atQr = !workout.onScreen && workout.open && ownQrVisible;
  const show = here || atQr;
  // Afterwards, a request it hid is offered again, unless it was
  // answered or withdrawn meanwhile.
  const shown = useRef(show);
  useEffect(() => {
    if (show && !shown.current) void check();
    shown.current = show;
  }, [show, check]);
  const sheet = useMemo(
    () => ({
      offer,
      busy,
      failed,
      onAccept: () => void accept(),
      onNotNow: dismiss,
    }),
    [offer, busy, failed, accept, dismiss],
  );
  useEffect(() => {
    if (!atQr) return;
    usePartnerRequests.setState({ atQr: sheet });
    return () => usePartnerRequests.setState({ atQr: null });
  }, [atQr, sheet]);
  return <PartnerRequestSheet {...sheet} offer={here ? offer : null} />;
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
