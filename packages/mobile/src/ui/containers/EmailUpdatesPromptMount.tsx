import { t } from "@persistence/i18n";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { trackingRequestPossibleThisSession } from "@/application/analytics/metaAttribution";
import {
  answerFor,
  hasPendingAnswer,
  holdEmailAnswer,
  markAsked,
  promptSurface,
  sendPendingAnswer,
  setSignedInEmail,
  wasAsked,
} from "@/application/emailUpdates/emailUpdates";
import { workoutInProgress } from "@/state/workout-in-progress";
import {
  showPopUp,
  type PopUpHandle,
} from "@/ui/components/foundation/popUpQueue";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useOptionalOnboarding } from "@/ui/state/OnboardingProvider";
import { shouldAutoShowOnboarding } from "@/ui/state/onboardingEligibility";

/**
 * The one-time "email updates?" question (PER-266, canvas 3a and 3b). Mounted
 * on the athlete's Home; renders nothing itself.
 *
 * Asked once per account, and only when the server has no answer for it. Never
 * during a workout or onboarding, and never in a session where the iPhone
 * tracking request could be shown. Two equal answers: tapping outside does
 * nothing, and Android back closes it without recording anything.
 */
export function EmailUpdatesPromptMount() {
  const router = useRouter();
  const { api, storage } = useAdapters();
  const { session, isLoading } = useAuth();
  const onboarding = useOptionalOnboarding();
  const profile = useProfilePage().payload?.profile;

  const userId = session?.userId ?? null;
  const email = session?.email || null;
  // A held answer only goes out while its own address is signed in. Not while
  // this is still reading the session: "don't know yet" is not "signed out",
  // and saying so would stop an answer that is on its way.
  if (!isLoading) setSignedInEmail(email);
  // Just after an account switch the page can still be the last person's.
  const createdAt = profile?.id === userId ? profile?.createdAt : undefined;
  const onboarded =
    !!onboarding &&
    !onboarding.isLoading &&
    onboarding.state !== null &&
    !shouldAutoShowOnboarding({ state: onboarding.state });

  const [focused, setFocused] = useState(false);
  const shown = useRef<PopUpHandle | null>(null);
  const routerRef = useRef(router);
  routerRef.current = router;

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => {
        setFocused(false);
        // It belongs to Home: a link that leaves takes it away.
        shown.current?.dismiss();
      };
    }, []),
  );
  useEffect(() => () => shown.current?.dismiss(), []);

  useEffect(() => {
    if (!focused || !onboarded || !userId || !email || !createdAt) return;
    let current = true;
    const working = () =>
      workoutInProgress() || storage.getActiveSession(userId) !== null;

    void (async () => {
      if (working() || (await wasAsked(userId))) return;
      if (await trackingRequestPossibleThisSession()) return;
      // The sign-up box's answer may still be on its way.
      await sendPendingAnswer(api, email);
      if (await hasPendingAnswer(email)) return;
      const answer = await api.getEmailUpdates();
      if (!answer.ok || answer.value.status !== "not_asked") return;
      if (!current || working()) return;

      const surface = promptSurface(createdAt);
      const reply = (wants: boolean) => async () => {
        await holdEmailAnswer(email, answerFor(wants, surface));
        await sendPendingAnswer(api, email);
      };
      const existing = surface === "app_prompt_existing";
      shown.current = showPopUp(
        existing
          ? t("account:emailUpdates.existingTitle")
          : t("account:emailUpdates.newTitle"),
        existing
          ? t("account:emailUpdates.existingBody")
          : t("account:emailUpdates.newBody"),
        [
          { text: t("account:emailUpdates.yes"), onPress: reply(true) },
          { text: t("account:emailUpdates.no"), onPress: reply(false) },
        ],
        {
          androidBack: "close",
          footer: {
            text: t("account:emailUpdates.changeIn"),
            link: t("account:privacy.title"),
            onPress: () =>
              routerRef.current.push("/(app)/profile/privacy-settings" as Href),
          },
          testID: "email-updates-prompt",
          // Asked once it is on screen, not when it joined the queue: one
          // taken away while waiting behind another pop-up was never seen.
          onShown: () => void markAsked(userId),
        },
      );
    })();

    return () => {
      current = false;
    };
  }, [api, createdAt, email, focused, onboarded, storage, userId]);

  return null;
}
