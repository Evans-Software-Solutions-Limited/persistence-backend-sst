import { useCallback, useEffect, useRef } from "react";
import { useSegments } from "expo-router";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAppForeground } from "@/ui/hooks/useAppForeground";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnePhoneSender } from "@/ui/hooks/useOnePhoneSession";
import { usePartnerRequestOffer } from "@/ui/hooks/usePartnerRequestOffer";
import { useRefreshOnePhoneWaiting } from "@/ui/hooks/useOnePhoneWaiting";
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
import { PartnerRequestSheet } from "@/ui/presenters/onePhone/PartnerRequestSheet";

/**
 * Where a partner request may open its sheet: on the Together screens, or on
 * "any" screen. Open with Brad; this is the only thing to change.
 */
export const PARTNER_REQUEST_SCREENS: "together" | "any" = "together";

/** On a Together route, or the Train tab with Together showing. */
function useOnTogetherScreen(): boolean {
  const segments = useSegments() as readonly string[];
  const together = useTrainSegment((s) => s.segment === "Together");
  return (
    segments[1] === "together" ||
    (segments[1] === "(tabs)" && segments[2] === "train" && together)
  );
}

function PartnerRequests({ userId }: { userId: string }) {
  const { offer, busy, failed, accept, dismiss, check } =
    usePartnerRequestOffer(userId);
  const here = useOnTogetherScreen();
  const show = PARTNER_REQUEST_SCREENS === "any" || here;
  // Back on a Together screen, a request hidden by leaving is offered again,
  // unless it was answered or withdrawn meanwhile.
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
