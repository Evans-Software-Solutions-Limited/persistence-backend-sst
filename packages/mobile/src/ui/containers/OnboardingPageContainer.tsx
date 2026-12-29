import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { BackHandler } from "react-native";

import { offersLanguageStep } from "@/application/onboardingOffers";
import {
  onboardingStep,
  type CoachClientBand,
  type OnboardingIntentKey,
  type OnboardingPage,
  type OnboardingPath,
} from "@/domain/models/onboarding";
import { recommendOnboardingPlan } from "@/domain/services/onboardingRecommendation";
import { getOnboardingBenefits } from "@/domain/services/onboardingBenefits";
import { showPopUp } from "@/ui/components/foundation";
import { EditProfileContainer } from "@/ui/containers/EditProfileContainer";
import { HabitSetupContainer } from "@/ui/containers/HabitSetupContainer";
import { OnboardingHealthContainer } from "@/ui/containers/onboarding/OnboardingHealthContainer";
import { OnboardingLanguageContainer } from "@/ui/containers/onboarding/OnboardingLanguageContainer";
import { SubscriptionSelectionContainer } from "@/ui/containers/SubscriptionSelectionContainer";
import { useMySubscription } from "@/ui/hooks/useMySubscription";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import {
  NUTRITION_ONBOARDING_OPTIONS,
  OnboardingAccountConfirmationPresenter,
  OnboardingIntentPresenter,
  OnboardingOfflinePlansPresenter,
  OnboardingRolePresenter,
  OnboardingWelcomePresenter,
  TRAINING_ONBOARDING_OPTIONS,
} from "@/ui/presenters/OnboardingPresenter";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import { View } from "@tamagui/core";
import { useOnboarding } from "@/ui/state/OnboardingProvider";
import { t } from "@persistence/i18n";
import { useLanguage } from "@/ui/hooks/useT";

export const ONBOARDING_ROUTES: Record<OnboardingPage, string> = {
  language: "/(onboarding)/language",
  welcome: "/(onboarding)/welcome",
  profile: "/(onboarding)/profile",
  health: "/(onboarding)/health",
  role: "/(onboarding)/role",
  habits: "/(onboarding)/habits",
  nutrition: "/(onboarding)/nutrition",
  train: "/(onboarding)/train",
  recommendation: "/(onboarding)/recommendation",
};

export function OnboardingPageContainer({ page }: { page: OnboardingPage }) {
  const router = useRouter();
  const onboarding = useOnboarding();
  const subscription = useMySubscription();
  // Still in flight: treat as UNKNOWN, never as free. The read applies a
  // pending founding grant server-side, so the journey waits on it rather
  // than risk showing the paywall to somebody who has already paid.
  //
  // A SETTLED FAILURE is not "unknown", though — it is an answer we could not
  // get, and it never becomes one on its own (the query retries three times
  // and then stops). Blocking on it would strand a new user on a loading
  // screen for the rest of the session over one bad request or a moment
  // offline, which is a worse failure than the one this guard exists to
  // prevent: an entitlement that arrives late is applied on the next launch,
  // whereas an onboarding that never renders leaves nowhere to go.
  const isOnline = useOnlineStatus();
  const isSubscriptionUnknown =
    subscription.data === undefined && !subscription.isError;
  // Offline, the entitlement read cannot settle at all — a hanging request
  // never even becomes `isError`. Waiting on it is how the plan picker turned
  // into an indefinite spinner, so offline we stop waiting and degrade the one
  // page that needs the network (see the `recommendation` branch below).
  const isWaitingOnSubscription = isSubscriptionUnknown && isOnline;
  const isEntitled =
    subscription.data !== undefined && subscription.data.tierName !== "free";
  const [isFocused, setIsFocused] = useState(false);
  const viewedRef = useRef<OnboardingPage | null>(null);
  const navigationInFlightRef = useRef(false);
  const [staysPut, setStaysPut] = useState(0);

  const state = onboarding.state;

  // Expo Router owns the navigation dependency, so this also works in a clean
  // install without importing React Navigation transitively. The callback is
  // stable: its cleanup runs on a real blur, not on each provider state update.
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => {
        setIsFocused(false);
        navigationInFlightRef.current = false;
      };
    }, []),
  );

  useEffect(() => {
    if (
      !isFocused ||
      navigationInFlightRef.current ||
      !state ||
      onboarding.isLoading ||
      state.status !== "in_progress"
    )
      return;
    if (state.currentPage !== page) {
      router.replace(ONBOARDING_ROUTES[state.currentPage] as Href);
      return;
    }
    if (viewedRef.current !== page) {
      viewedRef.current = page;
      onboarding.track("onboarding_page_viewed", { page });
      if (page === "recommendation") {
        onboarding.track(
          "onboarding_recommendation_viewed",
          isEntitled ? { onboarding_mode: "account_only" } : undefined,
        );
      }
    }
  }, [state, onboarding, page, router, isFocused, isEntitled, staysPut]);

  // Re-check the entitlement on arrival at the recommendation page, in case
  // it landed mid-journey (e.g. the user confirmed their email — and the
  // founding grant redeemed against it — in another app while onboarding).
  // The subscription read is otherwise only kept fresh by a foreground
  // listener mounted at the authenticated app root, which isn't mounted
  // while this onboarding stack is.
  useEffect(() => {
    if (page === "recommendation" && isFocused) {
      void subscription.refetch();
    }
    // Deliberately keyed on [page, isFocused] only — `subscription` is a new
    // Tanstack Query result object on every render (including the refetch
    // this effect itself triggers), so including it would refetch in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, isFocused]);

  // This journey didn't move: another account signed in while it was leaving.
  // Checks again which page the one signed in now belongs on.
  const stay = useCallback(() => {
    navigationInFlightRef.current = false;
    setStaysPut((n) => n + 1);
  }, []);
  const goTo = (next: OnboardingPage | null) => {
    if (next === page) stay();
    else if (next) router.push(ONBOARDING_ROUTES[next] as Href);
  };

  // Leaving a page can wait on the phone's health answer: a second tap
  // meanwhile must not open the next page twice.
  const leavingRef = useRef(false);
  const complete = async () => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    navigationInFlightRef.current = true;
    try {
      goTo(await onboarding.completePage(page));
    } catch (error) {
      navigationInFlightRef.current = false;
      throw error;
    } finally {
      leavingRef.current = false;
    }
  };
  const skip = async () => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    navigationInFlightRef.current = true;
    try {
      const next = await onboarding.skipPage(page);
      if (next) goTo(next);
      else {
        await onboarding.completeJourney();
        router.replace("/(app)/(tabs)");
      }
    } catch (error) {
      navigationInFlightRef.current = false;
      throw error;
    } finally {
      leavingRef.current = false;
    }
  };
  const back = useCallback(async () => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    navigationInFlightRef.current = true;
    try {
      const previous = await onboarding.goBack();
      // Pop to a previously visited onboarding page so the native stack uses
      // its reverse transition. On a resumed journey where that page is not in
      // this process's history, dismissTo safely falls back to replace.
      if (previous === page) stay();
      else router.dismissTo(ONBOARDING_ROUTES[previous] as Href);
    } catch (error) {
      navigationInFlightRef.current = false;
      throw error;
    } finally {
      leavingRef.current = false;
    }
  }, [onboarding, page, router, stay]);

  // Nothing is before the first page: no Back there, and Android leaves the app.
  const isFirstPage =
    page === "language" || (page === "welcome" && !offersLanguageStep());
  useFocusEffect(
    useCallback(() => {
      if (isFirstPage) return;
      const backHandlerSubscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          void back();
          return true;
        },
      );
      return () => backHandlerSubscription.remove();
    }, [back, isFirstPage]),
  );

  const confirmDismissJourney = () => {
    showPopUp(
      t("account:onboarding.skipTitle"),
      t("account:onboarding.skipBody"),
      [
        {
          text: t("account:onboarding.keepGoing"),
          style: "cancel",
          look: "choice",
        },
        {
          text: t("account:onboarding.skipSetup"),
          style: "destructive",
          onPress: () => {
            void onboarding
              .dismissJourney()
              .then(() => router.replace("/(app)/(tabs)"));
          },
        },
      ],
    );
  };

  // The reasons are text, so they follow the language too.
  const language = useLanguage();
  const recommendation = useMemo(() => {
    if (!state) return null;
    return recommendOnboardingPlan({
      path: state.path ?? "athlete",
      coachClientBand: state.coachClientBand,
      coachTrainsSelf: state.coachTrainsSelf ?? null,
      intentKeys: state.intentKeys,
      currentTier: subscription.data?.tierName ?? "free",
    });
    // oxlint-disable-next-line react/exhaustive-deps -- re-read in the new language
  }, [state, subscription.data?.tierName, language]);

  // A coach has no use for the athlete question pages. One restored onto them
  // (a journey saved before the coach path left them out, or a switch to Coach
  // after answering) is moved on to the plan page.
  const offCoachPath =
    state?.path === "coach" &&
    state.status === "in_progress" &&
    (state.currentPage === "nutrition" || state.currentPage === "train");
  const offPathPage = offCoachPath ? state.currentPage : null;
  const skipPage = onboarding.skipPage;
  useEffect(() => {
    if (offPathPage) void skipPage(offPathPage);
  }, [offPathPage, skipPage]);

  // The plan page says "based on your answers" only when there were some. An
  // athlete who skipped both question pages is shown the same plan under an
  // honest heading. A coach's answers are on the role page.
  // A page skipped and later answered counts as answered.
  const wasSkipped = (page: OnboardingPage): boolean =>
    !!state &&
    state.skippedPages.includes(page) &&
    !state.completedPages.includes(page);
  // "The plan with every feature" is only said of the top plan for the path.
  // A tap saved before Skip can still lower the recommendation, and that plan
  // did come from what the user chose.
  const skippedQuestions =
    state?.path === "coach"
      ? wasSkipped("role")
      : wasSkipped("nutrition") && wasSkipped("train");
  const topTier = state?.path === "coach" ? "coach_pro" : "premium_plus";
  const fromAnswers = !(
    skippedQuestions && recommendation?.tierName === topTier
  );

  if (
    onboarding.isLoading ||
    isWaitingOnSubscription ||
    offCoachPath ||
    !state ||
    !recommendation
  ) {
    return (
      <View flex={1} alignItems="center" justifyContent="center">
        <PLogoDrawLoader />
      </View>
    );
  }

  // The steps say "of 5" themselves; only the health step changes the count.
  const { hasHealthStep } = onboarding;
  const step = hasHealthStep
    ? t("account:onboarding.stepOf", onboardingStep(page, true))
    : undefined;

  if (page === "language") {
    return (
      <OnboardingLanguageContainer
        onContinue={() => void complete()}
        onSkip={() => void skip()}
      />
    );
  }

  if (page === "welcome") {
    return (
      <OnboardingWelcomePresenter
        hasHealthStep={hasHealthStep}
        onBack={isFirstPage ? undefined : () => void back()}
        onContinue={() => void complete()}
        onSkip={confirmDismissJourney}
      />
    );
  }

  if (page === "profile") {
    return (
      <EditProfileContainer
        onboarding
        step={step}
        onComplete={() => void complete()}
        onBack={() => void back()}
        onSkip={() => void skip()}
      />
    );
  }

  if (page === "health") {
    return (
      <OnboardingHealthContainer
        // It stays mounted under the pages after it.
        active={isFocused && state.currentPage === page}
        onNothingToAsk={() => void onboarding.passHealth()}
        onBack={() => void back()}
        onSkip={() => void skip()}
      />
    );
  }

  if (page === "role") {
    // Choosing Coach seeds both answers (1–5 clients, trains too) so the page
    // is never stuck on a disabled Continue; each stays one tap to change.
    const changePath = (path: OnboardingPath) => {
      void onboarding.setPath(
        path,
        path === "coach" ? (state.coachClientBand ?? "1_5") : null,
        path === "coach" ? (state.coachTrainsSelf ?? true) : null,
      );
    };
    const changeBand = (band: CoachClientBand) => {
      void onboarding.setPath("coach", band, state.coachTrainsSelf ?? true);
    };
    const changeTrainsSelf = (trainsSelf: boolean) => {
      void onboarding.setPath(
        "coach",
        state.coachClientBand ?? "1_5",
        trainsSelf,
      );
    };
    return (
      <OnboardingRolePresenter
        step={step}
        path={state.path}
        band={state.coachClientBand}
        trainsSelf={state.coachTrainsSelf ?? null}
        onPathChange={changePath}
        onBandChange={changeBand}
        onTrainsSelfChange={changeTrainsSelf}
        onBack={() => void back()}
        onContinue={() => void complete()}
        onSkip={() => void skip()}
      />
    );
  }

  if (page === "habits") {
    return (
      <HabitSetupContainer
        onboarding
        step={step}
        onComplete={() => void complete()}
        onBack={() => void back()}
        onSkip={() => void skip()}
      />
    );
  }

  if (page === "nutrition" || page === "train") {
    const kind = page === "nutrition" ? "nutrition" : "training";
    const options =
      kind === "nutrition"
        ? NUTRITION_ONBOARDING_OPTIONS
        : TRAINING_ONBOARDING_OPTIONS;
    const selected = state.intentKeys.find((intent) =>
      intent.startsWith(`${kind}_`),
    ) as OnboardingIntentKey | undefined;
    const value = selected ?? options[options.length - 1].intent;
    return (
      <OnboardingIntentPresenter
        step={step}
        kind={kind}
        value={value}
        onChange={(intent) => void onboarding.setIntentChoice(kind, intent)}
        onBack={() => void back()}
        onContinue={() => void complete()}
        onSkip={() => void skip()}
      />
    );
  }

  // The plan picker is the only page that genuinely cannot work offline:
  // plans and entitlements are both server-owned. Everything before it is
  // local-first and has already been saved. So rather than block the journey,
  // offer the two honest outcomes — finish now and pick a plan later, or
  // reconnect and retry.
  //
  // `isEntitled` is checked first below, but only ever true from a read that
  // succeeded; offline it is false because the data is absent, not free.
  if (!isEntitled && !isOnline) {
    const finishWithoutPlan = async () => {
      await onboarding.completePage("recommendation");
      await onboarding.completeJourney();
      router.replace("/(app)/(tabs)");
    };
    return (
      <OnboardingOfflinePlansPresenter
        onFinish={() => void finishWithoutPlan()}
        onRetry={() => void subscription.refetch()}
        onBack={() => void back()}
      />
    );
  }

  if (isEntitled && subscription.data) {
    const finishAccountOnlyJourney = async () => {
      await onboarding.completePage("recommendation");
      await onboarding.completeJourney();
      router.replace("/(app)/(tabs)");
    };
    return (
      <OnboardingAccountConfirmationPresenter
        tierDisplayName={subscription.data.tierDisplayName}
        expiresAt={subscription.data.expiresAt}
        benefits={getOnboardingBenefits(subscription.data)}
        onContinue={() => void finishAccountOnlyJourney()}
      />
    );
  }

  return (
    <SubscriptionSelectionContainer
      onboardingRecommendation={{
        recommendedTier: recommendation.tierName,
        reasons: recommendation.reasons,
        fromAnswers,
        onPlanSelected: (tier) =>
          onboarding.track("onboarding_plan_selected", {
            selectedTier: tier,
          }),
        onContinueFree: () => {
          void (async () => {
            await onboarding.completePage("recommendation");
            await onboarding.completeJourney();
            router.replace("/(app)/(tabs)");
          })();
        },
        onBack: () => void back(),
        onSkip: () => void skip(),
      }}
    />
  );
}
