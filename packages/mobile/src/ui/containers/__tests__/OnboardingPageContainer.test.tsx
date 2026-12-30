import type { ReactElement } from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { Alert, BackHandler } from "react-native";
import { TamaguiProvider } from "@tamagui/core";

import tamaguiConfig from "../../../../tamagui.config";
import type {
  OnboardingPage,
  OnboardingState,
} from "@/domain/models/onboarding";
import type { SubscriptionSelectionContainerProps } from "@/ui/containers/SubscriptionSelectionContainer";
import { OnboardingPageContainer } from "@/ui/containers/OnboardingPageContainer";
import {
  safeAnswer,
  type PopUpButton,
} from "@/ui/components/foundation/popUpQueue";

// The off state: production while `release.json` has German switched off.
jest.mock("../../../../../i18n/src/release.json", () => ({
  germanInProduction: false,
  germanFoodsInProduction: false,
}));

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockDismissTo = jest.fn();
const mockTrack = jest.fn();
const mockGoBack = jest.fn();
const mockCompletePage = jest.fn();
const mockSkipPage = jest.fn();
const mockDismissJourney = jest.fn();
const mockCompleteJourney = jest.fn();
let mockSubscriptionProps: SubscriptionSelectionContainerProps | null = null;
let mockIntentProps: {
  onContinue: () => void;
  onChange: (intent: string) => void;
  onBack: () => void;
  onSkip: () => void;
} | null = null;
let mockSetupProps: {
  onComplete: () => void;
  onBack: () => void;
  onSkip: () => void;
} | null = null;
let mockWelcomeContinue: (() => void) | null = null;
let mockWelcomeBack: (() => void) | undefined;
const mockSetPath = jest.fn();
const mockSetIntentChoice = jest.fn();
let mockConfirmationProps: {
  tierDisplayName: string;
  expiresAt: string | null;
  onContinue: () => void;
} | null = null;
let mockOfflinePlansProps: {
  onFinish: () => void;
  onRetry: () => void;
  onBack: () => void;
} | null = null;
let mockCurrentPage: OnboardingPage = "recommendation";
let mockStateOverrides: Partial<OnboardingState> = {};
let mockIsFocused = true;
const mockRefetch = jest.fn();
let mockSubscriptionData:
  | { tierName: string; tierDisplayName?: string; expiresAt?: string | null }
  | undefined = { tierName: "free" };
let mockSubscriptionIsError = false;
let mockIsOnline = true;

const mockExtra: { appVariant?: string } = {};
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockExtra };
    },
  },
}));
let mockHasHealthStep = false;
const mockPassHealth = jest.fn();
type MockLeave = {
  active?: boolean;
  onNothingToAsk?: () => void;
  onContinue?: () => void;
  onBack?: () => void;
  onSkip: () => void;
};
let mockLeave: MockLeave | null = null;
jest.mock("@/ui/containers/onboarding/OnboardingLanguageContainer", () => ({
  OnboardingLanguageContainer: (props: MockLeave) => {
    mockLeave = props;
    return null;
  },
}));
jest.mock("@/ui/containers/onboarding/OnboardingHealthContainer", () => ({
  OnboardingHealthContainer: (props: MockLeave) => {
    mockLeave = props;
    return null;
  },
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: mockPush,
    dismissTo: mockDismissTo,
  }),
  useFocusEffect: (callback: () => void | (() => void)) => {
    const React = jest.requireActual("react");
    const focused = mockIsFocused;
    React.useEffect(() => {
      if (!focused) return;
      return callback();
    }, [callback, focused]);
  },
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock("@/ui/presenters/OnboardingPresenter", () => {
  const actual = jest.requireActual("@/ui/presenters/OnboardingPresenter");
  const React = jest.requireActual("react");
  const { Pressable } = jest.requireActual("react-native");
  return {
    ...actual,
    OnboardingWelcomePresenter: ({
      onSkip,
      onContinue,
      onBack,
    }: {
      onSkip: () => void;
      onContinue: () => void;
      onBack?: () => void;
    }) => {
      mockWelcomeContinue = onContinue;
      mockWelcomeBack = onBack;
      return React.createElement(Pressable, {
        onPress: onSkip,
        testID: "onboarding-welcome-skip",
      });
    },
    OnboardingIntentPresenter: (props: NonNullable<typeof mockIntentProps>) => {
      mockIntentProps = props;
      return null;
    },
    OnboardingOfflinePlansPresenter: (props: {
      onFinish: () => void;
      onRetry: () => void;
      onBack: () => void;
    }) => {
      mockOfflinePlansProps = props;
      return null;
    },
    OnboardingAccountConfirmationPresenter: (props: {
      tierDisplayName: string;
      expiresAt: string | null;
      onContinue: () => void;
    }) => {
      mockConfirmationProps = props;
      return React.createElement(Pressable, {
        onPress: props.onContinue,
        testID: "onboarding-account-confirmation-continue",
      });
    },
  };
});

jest.mock("@/ui/hooks/useMySubscription", () => ({
  useMySubscription: () => ({
    data: mockSubscriptionData
      ? {
          workoutLimit: null,
          aiAccess: true,
          isTrainerTier: false,
          trainerClientLimit: null,
          ...mockSubscriptionData,
        }
      : undefined,
    isError: mockSubscriptionIsError,
    refetch: mockRefetch,
  }),
}));

jest.mock("@/ui/hooks/useOnlineStatus", () => ({
  useOnlineStatus: () => mockIsOnline,
}));

jest.mock("@/ui/state/OnboardingProvider", () => ({
  useOnboarding: () => ({
    state: {
      userId: "user-a",
      version: 1,
      currentPage: mockCurrentPage,
      completedPages: [
        "welcome",
        "profile",
        "role",
        "habits",
        "nutrition",
        "train",
      ],
      skippedPages: [],
      status: "in_progress",
      path: "athlete",
      coachClientBand: null,
      intentKeys: ["nutrition_mealprint", "training_loadout"],
      completedAt: null,
      dismissedAt: null,
      updatedAt: "2026-09-01T12:00:00.000Z",
      ...mockStateOverrides,
    },
    isLoading: false,
    hasHealthStep: mockHasHealthStep,
    goBack: mockGoBack,
    completePage: mockCompletePage,
    skipPage: mockSkipPage,
    passHealth: mockPassHealth,
    dismissJourney: mockDismissJourney,
    completeJourney: mockCompleteJourney,
    setPath: mockSetPath,
    setIntentChoice: mockSetIntentChoice,
    track: mockTrack,
  }),
}));

jest.mock("@/ui/containers/SubscriptionSelectionContainer", () => ({
  SubscriptionSelectionContainer: (
    props: SubscriptionSelectionContainerProps,
  ) => {
    mockSubscriptionProps = props;
    return null;
  },
}));

jest.mock("@/ui/containers/EditProfileContainer", () => ({
  EditProfileContainer: (props: NonNullable<typeof mockSetupProps>) => {
    mockSetupProps = props;
    return null;
  },
}));
jest.mock("@/ui/containers/HabitSetupContainer", () => ({
  HabitSetupContainer: (props: NonNullable<typeof mockSetupProps>) => {
    mockSetupProps = props;
    return null;
  },
}));

// Not `__tests__/test-utils`'s `renderWithTheme` — that also wraps with
// `SafeAreaProvider`, which this file's own `react-native-safe-area-context`
// mock above replaces entirely (only `useSafeAreaInsets` survives), leaving
// `SafeAreaProvider` undefined. This local wrapper only needs the Tamagui
// config the loader's real `View`/`Text` require.
function renderWithTamagui(ui: ReactElement) {
  return render(
    <TamaguiProvider config={tamaguiConfig} defaultTheme="dark">
      {ui}
    </TamaguiProvider>,
  );
}

describe("OnboardingPageContainer recommendation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSubscriptionProps = null;
    mockIntentProps = null;
    mockConfirmationProps = null;
    mockOfflinePlansProps = null;
    mockCurrentPage = "recommendation";
    mockHasHealthStep = false;
    mockExtra.appVariant = "production";
    mockLeave = null;
    mockStateOverrides = {};
    mockIsFocused = true;
    mockSkipPage.mockResolvedValue(null);
    mockDismissJourney.mockResolvedValue(undefined);
    mockCompleteJourney.mockResolvedValue(undefined);
    mockGoBack.mockResolvedValue("train");
    mockCompletePage.mockResolvedValue("recommendation");
    mockSubscriptionData = { tierName: "free" };
    mockSubscriptionIsError = false;
    mockIsOnline = true;
    mockRefetch.mockReset();
  });

  it("starts at language where there is one to choose (PER-242)", async () => {
    mockExtra.appVariant = "staging";
    const onHardwareBack = jest.spyOn(BackHandler, "addEventListener");
    mockCurrentPage = "language";
    mockCompletePage.mockResolvedValue("welcome");
    mockSkipPage.mockResolvedValue("welcome");
    render(<OnboardingPageContainer page="language" />);
    // The first page has no Back, so Android's leaves the app.
    expect(onHardwareBack).not.toHaveBeenCalled();
    await act(async () => mockLeave?.onContinue?.());
    expect(mockCompletePage).toHaveBeenCalledWith("language");
    await act(async () => mockLeave?.onSkip());
    expect(mockSkipPage).toHaveBeenCalledWith("language");
    expect(mockPush.mock.calls).toEqual([
      ["/(onboarding)/welcome"],
      ["/(onboarding)/welcome"],
    ]);

    mockCurrentPage = "welcome";
    mockGoBack.mockResolvedValue("language");
    render(<OnboardingPageContainer page="welcome" />);
    expect(onHardwareBack).toHaveBeenCalled();
    await act(async () => mockWelcomeBack?.());
    expect(mockDismissTo).toHaveBeenCalledWith("/(onboarding)/language");
    onHardwareBack.mockRestore();
  });

  it("starts at welcome, with no Back, when language is skipped (PER-242)", () => {
    const onHardwareBack = jest.spyOn(BackHandler, "addEventListener");
    mockCurrentPage = "welcome";
    render(<OnboardingPageContainer page="welcome" />);
    expect(mockWelcomeBack).toBeUndefined();
    expect(onHardwareBack).not.toHaveBeenCalled();
    onHardwareBack.mockRestore();
  });

  it("resumes on health, and Not now or Back leaves it (PER-242)", async () => {
    mockCurrentPage = "health";
    render(<OnboardingPageContainer page="profile" />);
    expect(mockReplace).toHaveBeenCalledWith("/(onboarding)/health");

    render(<OnboardingPageContainer page="health" />);
    mockSkipPage.mockResolvedValue("role");
    await act(async () => mockLeave?.onSkip());
    expect(mockSkipPage).toHaveBeenCalledWith("health");
    expect(mockPush).toHaveBeenCalledWith("/(onboarding)/role");
    mockGoBack.mockResolvedValue("profile");
    await act(async () => mockLeave?.onBack?.());
    expect(mockDismissTo).toHaveBeenCalledWith("/(onboarding)/profile");
  });

  it("lets the health page move on only while it is on screen (PER-242)", () => {
    mockCurrentPage = "health";
    render(<OnboardingPageContainer page="health" />);
    expect(mockLeave?.active).toBe(true);
    mockLeave?.onNothingToAsk?.();
    expect(mockPassHealth).toHaveBeenCalledTimes(1);

    // Under a later page: first on top of it, then back in focus too early.
    mockIsFocused = false;
    render(<OnboardingPageContainer page="health" />);
    expect(mockLeave?.active).toBe(false);
    mockIsFocused = true;
    mockCurrentPage = "recommendation";
    render(<OnboardingPageContainer page="health" />);
    expect(mockLeave?.active).toBe(false);
  });

  it.each(["onComplete", "onSkip", "onBack"] as const)(
    "sends an account that signed in during %s to its own page (PER-242)",
    async (leave) => {
      mockCurrentPage = "profile";
      let answer!: (page: OnboardingPage) => void;
      const moved = new Promise((resolve) => (answer = resolve));
      for (const mock of [mockCompletePage, mockSkipPage, mockGoBack])
        mock.mockReturnValue(moved);
      const view = render(<OnboardingPageContainer page="profile" />);
      act(() => mockSetupProps?.[leave]());
      // The next account's journey arrives before the phone answers.
      mockCurrentPage = "welcome";
      view.rerender(<OnboardingPageContainer page="profile" />);
      expect(mockReplace).not.toHaveBeenCalled();
      await act(async () => answer("profile"));
      expect(mockReplace).toHaveBeenCalledWith("/(onboarding)/welcome");
      expect(mockPush).not.toHaveBeenCalled();
      expect(mockDismissTo).not.toHaveBeenCalled();
    },
  );

  it("opens the next page once when Continue is tapped twice (PER-242)", async () => {
    mockCurrentPage = "profile";
    let answer!: (page: OnboardingPage) => void;
    mockCompletePage.mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    render(<OnboardingPageContainer page="profile" />);
    act(() => {
      mockSetupProps?.onComplete();
      mockSetupProps?.onComplete();
      mockSetupProps?.onSkip();
      mockSetupProps?.onBack();
    });
    await act(async () => answer("health"));
    expect(mockCompletePage).toHaveBeenCalledTimes(1);
    expect(mockSkipPage).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockPush.mock.calls).toEqual([["/(onboarding)/health"]]);
  });

  it.each([
    ["profile", "Step 1 of 6"],
    ["habits", "Step 4 of 6"],
  ] as const)("counts the health step on %s (PER-242)", (page, step) => {
    mockCurrentPage = page;
    render(<OnboardingPageContainer page={page} />);
    expect(mockSetupProps).toMatchObject({ step: undefined });
    mockHasHealthStep = true;
    render(<OnboardingPageContainer page={page} />);
    expect(mockSetupProps).toMatchObject({ step });
  });

  it("continues from welcome to the next saved page", async () => {
    mockCurrentPage = "welcome";
    render(<OnboardingPageContainer page="welcome" />);
    await act(async () => {
      mockWelcomeContinue?.();
    });
    expect(mockCompletePage).toHaveBeenCalledWith("welcome");
    expect(mockPush).toHaveBeenCalledWith("/(onboarding)/recommendation");
  });

  it.each(["profile", "habits"] as const)(
    "wires %s completion, back and skip into onboarding",
    async (page) => {
      mockCurrentPage = page;
      render(<OnboardingPageContainer page={page} />);
      await act(async () => {
        mockSetupProps?.onComplete();
      });
      expect(mockCompletePage).toHaveBeenCalledWith(page);
      await act(async () => {
        mockSetupProps?.onBack();
      });
      expect(mockDismissTo).toHaveBeenCalledWith("/(onboarding)/train");
      mockSkipPage.mockResolvedValue("train");
      await act(async () => {
        mockSetupProps?.onSkip();
      });
      expect(mockSkipPage).toHaveBeenCalledWith(page);
      expect(mockPush).toHaveBeenCalledWith("/(onboarding)/train");
    },
  );

  it("saves coaching choices and connects role navigation", async () => {
    mockCurrentPage = "role";
    const screen = renderWithTamagui(<OnboardingPageContainer page="role" />);
    fireEvent.press(screen.getByTestId("onboarding-role-coach"));
    // Choosing Coach seeds both answers: 1–5 clients, trains too.
    expect(mockSetPath).toHaveBeenCalledWith("coach", "1_5", true);
    fireEvent.press(screen.getByTestId("onboarding-role-athlete"));
    expect(mockSetPath).toHaveBeenCalledWith("athlete", null, null);
    await act(async () => {
      fireEvent.press(screen.getByTestId("onboarding-role-continue"));
    });
    expect(mockCompletePage).toHaveBeenCalledWith("role");
    await act(async () => {
      fireEvent.press(screen.getByLabelText("Back"));
    });
    expect(mockGoBack).toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByText("Skip"));
    });
    expect(mockSkipPage).toHaveBeenCalledWith("role");
  });

  it.each(["nutrition", "train"] as const)(
    "saves %s preferences and navigation",
    async (page) => {
      mockCurrentPage = page;
      render(<OnboardingPageContainer page={page} />);
      const intent =
        page === "nutrition" ? "nutrition_barcode" : "training_three_workouts";
      await act(async () => {
        mockIntentProps?.onChange(intent);
        mockIntentProps?.onBack();
      });
      expect(mockSetIntentChoice).toHaveBeenCalledWith(
        page === "nutrition" ? "nutrition" : "training",
        intent,
      );
      expect(mockGoBack).toHaveBeenCalled();
      await act(async () => {
        mockIntentProps?.onSkip();
      });
      expect(mockSkipPage).toHaveBeenCalledWith(page);
    },
  );

  it("keeps each coach answer when the other changes", () => {
    mockCurrentPage = "role";
    mockStateOverrides = {
      path: "coach",
      coachClientBand: "6_15",
      coachTrainsSelf: true,
    };
    const screen = renderWithTamagui(<OnboardingPageContainer page="role" />);
    fireEvent.press(screen.getByTestId("onboarding-trains-self-no"));
    expect(mockSetPath).toHaveBeenCalledWith("coach", "6_15", false);
    fireEvent.press(screen.getByTestId("onboarding-band-16_30"));
    expect(mockSetPath).toHaveBeenCalledWith("coach", "16_30", true);
  });

  it("recommends a coach plan from the band and the self-training answer", () => {
    mockStateOverrides = {
      path: "coach",
      coachClientBand: "1_5",
      coachTrainsSelf: false,
    };
    render(<OnboardingPageContainer page="recommendation" />);
    expect(
      mockSubscriptionProps?.onboardingRecommendation?.recommendedTier,
    ).toBe("individual_trainer");
  });

  it.each(["nutrition", "train"] as const)(
    "moves a coach restored onto the athlete %s page on to the plan",
    (page) => {
      mockCurrentPage = page;
      mockStateOverrides = { path: "coach", coachClientBand: "1_5" };
      render(<OnboardingPageContainer page={page} />);
      expect(mockSkipPage).toHaveBeenCalledWith(page);
      expect(mockIntentProps).toBeNull();
    },
  );

  it("says the plan is based on answers only when some were given", () => {
    const view = render(<OnboardingPageContainer page="recommendation" />);
    expect(mockSubscriptionProps?.onboardingRecommendation?.fromAnswers).toBe(
      true,
    );
    // One skipped page still leaves an answer.
    mockStateOverrides = { skippedPages: ["nutrition"] };
    view.rerender(<OnboardingPageContainer page="recommendation" />);
    expect(mockSubscriptionProps?.onboardingRecommendation?.fromAnswers).toBe(
      true,
    );
    mockStateOverrides = {
      skippedPages: ["nutrition", "train"],
      completedPages: [],
    };
    view.rerender(<OnboardingPageContainer page="recommendation" />);
    expect(mockSubscriptionProps?.onboardingRecommendation?.fromAnswers).toBe(
      false,
    );
    // A coach's answers are on the role page.
    mockStateOverrides = {
      path: "coach",
      coachClientBand: "16_30",
      skippedPages: ["role"],
      completedPages: [],
    };
    view.rerender(<OnboardingPageContainer page="recommendation" />);
    expect(mockSubscriptionProps?.onboardingRecommendation?.fromAnswers).toBe(
      false,
    );
    // "The plan with every feature" is never said of a lower plan: a tap
    // saved before Skip still chose it.
    mockStateOverrides = {
      path: "coach",
      coachClientBand: "1_5",
      skippedPages: ["role"],
      completedPages: [],
    };
    view.rerender(<OnboardingPageContainer page="recommendation" />);
    expect(mockSubscriptionProps?.onboardingRecommendation?.fromAnswers).toBe(
      true,
    );
    mockStateOverrides = {
      intentKeys: ["nutrition_barcode", "training_three_workouts"],
      skippedPages: ["nutrition", "train"],
      completedPages: [],
    };
    view.rerender(<OnboardingPageContainer page="recommendation" />);
    expect(mockSubscriptionProps?.onboardingRecommendation?.fromAnswers).toBe(
      true,
    );
    // Skipped, then gone back and answered: that page counts as answered.
    mockStateOverrides = {
      skippedPages: ["nutrition", "train"],
      completedPages: ["train"],
    };
    view.rerender(<OnboardingPageContainer page="recommendation" />);
    expect(mockSubscriptionProps?.onboardingRecommendation?.fromAnswers).toBe(
      true,
    );
    mockStateOverrides = {
      path: "coach",
      skippedPages: ["role"],
      completedPages: ["role"],
    };
    view.rerender(<OnboardingPageContainer page="recommendation" />);
    expect(mockSubscriptionProps?.onboardingRecommendation?.fromAnswers).toBe(
      true,
    );
  });

  it("finishes on Free from the plan page", async () => {
    render(<OnboardingPageContainer page="recommendation" />);
    await act(async () => {
      mockSubscriptionProps?.onboardingRecommendation?.onContinueFree?.();
    });
    expect(mockCompletePage).toHaveBeenCalledWith("recommendation");
    expect(mockCompleteJourney).toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith("/(app)/(tabs)");
  });

  it("offers the offline plan picker instead of the paywall when offline", async () => {
    mockIsOnline = false;
    mockSubscriptionData = undefined;

    render(<OnboardingPageContainer page="recommendation" />);

    // The paywall needs plans and an entitlement, neither of which exists.
    expect(mockOfflinePlansProps).not.toBeNull();
    expect(mockSubscriptionProps).toBeNull();
    expect(mockConfirmationProps).toBeNull();
  });

  it("does not wait on an entitlement read that cannot settle while offline", async () => {
    // `data === undefined && !isError` is the "still unknown" shape. Online
    // that must hold the loader; offline it never resolves, so it must not.
    mockIsOnline = false;
    mockSubscriptionData = undefined;
    mockSubscriptionIsError = false;

    render(<OnboardingPageContainer page="recommendation" />);

    expect(mockOfflinePlansProps).not.toBeNull();
  });

  it("completes the journey from the offline plan picker and opens Home", async () => {
    mockIsOnline = false;
    mockSubscriptionData = undefined;
    render(<OnboardingPageContainer page="recommendation" />);

    await act(async () => {
      mockOfflinePlansProps?.onFinish();
    });

    // Both writes are local-first and survive being offline.
    expect(mockCompletePage).toHaveBeenCalledWith("recommendation");
    expect(mockCompleteJourney).toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith("/(app)/(tabs)");
  });

  it("retries the entitlement read from the offline plan picker", async () => {
    mockIsOnline = false;
    mockSubscriptionData = undefined;
    render(<OnboardingPageContainer page="recommendation" />);

    await act(async () => {
      mockOfflinePlansProps?.onRetry();
    });

    expect(mockRefetch).toHaveBeenCalled();
  });

  it("goes back from the offline plan picker through persisted state", async () => {
    mockIsOnline = false;
    mockSubscriptionData = undefined;
    render(<OnboardingPageContainer page="recommendation" />);

    await act(async () => {
      mockOfflinePlansProps?.onBack();
    });

    expect(mockGoBack).toHaveBeenCalled();
  });

  it("still honours a known paid entitlement while offline", async () => {
    // A cached entitlement is a real answer — do not downgrade it to the
    // offline state just because the device currently has no connection.
    mockIsOnline = false;
    mockSubscriptionData = { tierName: "premium", tierDisplayName: "Premium" };

    render(<OnboardingPageContainer page="recommendation" />);

    expect(mockConfirmationProps).not.toBeNull();
    expect(mockOfflinePlansProps).toBeNull();
  });

  it("shows the paywall, not the offline state, when online", async () => {
    mockIsOnline = true;
    mockSubscriptionData = { tierName: "free" };

    render(<OnboardingPageContainer page="recommendation" />);

    expect(mockOfflinePlansProps).toBeNull();
    expect(mockSubscriptionProps).not.toBeNull();
  });

  it("warns before dismissing the whole journey from the Welcome header", async () => {
    mockCurrentPage = "welcome";
    const alert = jest.spyOn(Alert, "alert");
    const { getByTestId } = render(<OnboardingPageContainer page="welcome" />);

    fireEvent.press(getByTestId("onboarding-welcome-skip"));

    expect(mockDismissJourney).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(
      "Skip setup?",
      expect.stringContaining("takes you straight to Home"),
      expect.arrayContaining([
        expect.objectContaining({ text: "Keep setting up", style: "cancel" }),
        expect.objectContaining({ text: "Skip setup", style: "destructive" }),
      ]),
      expect.any(Object),
    );

    const buttons = alert.mock.calls[0]?.[2];
    const confirm = buttons?.find((button) => button.text === "Skip setup");
    // What a tap outside presses: never the destructive one.
    expect(safeAnswer(buttons! as PopUpButton[])?.text).toBe("Keep setting up");
    act(() => void confirm?.onPress?.());

    await waitFor(() => {
      expect(mockDismissJourney).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith("/(app)/(tabs)");
    });
  });

  it("uses selectedTier for plan-selection analytics", () => {
    render(<OnboardingPageContainer page="recommendation" />);

    mockSubscriptionProps?.onboardingRecommendation?.onPlanSelected?.(
      "premium_plus",
    );
    expect(mockTrack).toHaveBeenCalledWith("onboarding_plan_selected", {
      selectedTier: "premium_plus",
    });
  });

  it("does not redirect an inactive onboarding screen after a forward push", () => {
    mockCurrentPage = "train";
    mockIsFocused = false;

    render(<OnboardingPageContainer page="nutrition" />);

    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("reconciles provider state after a pushed screen loses and regains focus", async () => {
    mockCurrentPage = "train";
    const screen = render(<OnboardingPageContainer page="train" />);
    act(() => mockIntentProps?.onContinue());
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/(onboarding)/recommendation");
    });

    mockCurrentPage = "recommendation";
    mockIsFocused = false;
    screen.rerender(<OnboardingPageContainer page="train" />);
    mockReplace.mockClear();

    mockIsFocused = true;
    screen.rerender(<OnboardingPageContainer page="train" />);
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(onboarding)/recommendation");
    });
  });

  it("routes Android system Back through persisted onboarding state", async () => {
    let hardwareBack: (() => boolean | null | undefined) | undefined;
    jest
      .spyOn(BackHandler, "addEventListener")
      .mockImplementation((_event, handler) => {
        hardwareBack = handler as typeof hardwareBack;
        return { remove: jest.fn() };
      });

    render(<OnboardingPageContainer page="recommendation" />);
    expect(hardwareBack?.()).toBe(true);

    await waitFor(() => {
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockDismissTo).toHaveBeenCalledWith("/(onboarding)/train");
    });
  });

  it("pushes forward and dismisses backward for native direction-aware transitions", async () => {
    const recommendation = render(
      <OnboardingPageContainer page="recommendation" />,
    );

    act(() => {
      mockSubscriptionProps?.onboardingRecommendation?.onBack();
    });
    await waitFor(() => {
      expect(mockDismissTo).toHaveBeenCalledWith("/(onboarding)/train");
    });

    recommendation.unmount();
    mockCurrentPage = "train";
    mockCompletePage.mockResolvedValue("recommendation");
    render(<OnboardingPageContainer page="train" />);
    act(() => mockIntentProps?.onContinue());
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/(onboarding)/recommendation");
    });
  });

  it("skips the recommendation, records it, and opens Home", async () => {
    render(<OnboardingPageContainer page="recommendation" />);

    act(() => {
      mockSubscriptionProps?.onboardingRecommendation?.onSkip();
    });

    await waitFor(() => {
      expect(mockSkipPage).toHaveBeenCalledWith("recommendation");
      expect(mockCompleteJourney).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith("/(app)/(tabs)");
    });
  });

  it("shows the loader instead of any onboarding page while the entitlement is still unknown", () => {
    mockCurrentPage = "welcome";
    mockSubscriptionData = undefined;
    const { getByTestId, queryByTestId } = renderWithTamagui(
      <OnboardingPageContainer page="welcome" />,
    );

    expect(getByTestId("logo-loader")).toBeTruthy();
    expect(queryByTestId("onboarding-welcome-skip")).toBeNull();
  });

  it("carries on when the entitlement read has failed for good", () => {
    // The query stops after its retries, so `data` stays undefined forever.
    // Waiting on it would strand a brand-new user on a loading screen for the
    // rest of the session over one bad request or a moment offline. An
    // entitlement that arrives late is applied on the next launch; an
    // onboarding that never renders leaves nowhere to go.
    mockCurrentPage = "welcome";
    mockSubscriptionData = undefined;
    mockSubscriptionIsError = true;
    const { getByTestId, queryByTestId } = renderWithTamagui(
      <OnboardingPageContainer page="welcome" />,
    );

    expect(queryByTestId("logo-loader")).toBeNull();
    expect(getByTestId("onboarding-welcome-skip")).toBeTruthy();
  });

  it("does not treat a failed read as an entitlement", () => {
    // Failing OPEN on the loader must not fail open on access: a failed read
    // is not a paid account, and confirming access nobody has would be worse
    // than showing the plans.
    mockSubscriptionData = undefined;
    mockSubscriptionIsError = true;
    render(<OnboardingPageContainer page="recommendation" />);
    expect(mockSubscriptionProps).not.toBeNull();
  });

  it("replaces the recommendation page with an account-only confirmation for a paid entitlement", async () => {
    mockSubscriptionData = {
      tierName: "premium_plus",
      tierDisplayName: "Premium+",
      expiresAt: "2026-12-25T00:00:00.000Z",
    };

    const { getByTestId } = render(
      <OnboardingPageContainer page="recommendation" />,
    );

    expect(mockSubscriptionProps).toBeNull();
    expect(mockConfirmationProps).toEqual({
      tierDisplayName: "Premium+",
      expiresAt: "2026-12-25T00:00:00.000Z",
      benefits: expect.arrayContaining([
        expect.objectContaining({ title: "Loadout" }),
        expect.objectContaining({ title: "Mealprint" }),
      ]),
      onContinue: expect.any(Function),
    });

    fireEvent.press(getByTestId("onboarding-account-confirmation-continue"));

    await waitFor(() => {
      expect(mockCompletePage).toHaveBeenCalledWith("recommendation");
      expect(mockCompleteJourney).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith("/(app)/(tabs)");
    });

    expect(mockTrack).not.toHaveBeenCalledWith(
      "onboarding_plan_selected",
      expect.anything(),
    );
  });

  it("tracks the account-only mode instead of a plan selection when the page is first viewed entitled", () => {
    mockSubscriptionData = { tierName: "premium", tierDisplayName: "Premium" };

    render(<OnboardingPageContainer page="recommendation" />);

    expect(mockTrack).toHaveBeenCalledWith("onboarding_recommendation_viewed", {
      onboarding_mode: "account_only",
    });
  });

  it("tracks a plain recommendation view (no account-only property) for a free user", () => {
    render(<OnboardingPageContainer page="recommendation" />);

    expect(mockTrack).toHaveBeenCalledWith(
      "onboarding_recommendation_viewed",
      undefined,
    );
  });

  it("re-checks the entitlement on arrival at the recommendation page", () => {
    render(<OnboardingPageContainer page="recommendation" />);
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it("does not re-check the entitlement on an earlier onboarding page", () => {
    mockCurrentPage = "welcome";
    render(<OnboardingPageContainer page="welcome" />);
    expect(mockRefetch).not.toHaveBeenCalled();
  });

  it("switches from the paywall to the confirmation once a mid-journey entitlement resolves", () => {
    const screen = render(<OnboardingPageContainer page="recommendation" />);
    expect(mockSubscriptionProps).not.toBeNull();

    // Reset the mock's capture so a re-render that DIDN'T re-invoke
    // SubscriptionSelectionContainer can't be mistaken for one that did.
    mockSubscriptionProps = null;
    mockSubscriptionData = {
      tierName: "premium",
      tierDisplayName: "Premium",
      expiresAt: "2026-12-25T00:00:00.000Z",
    };
    screen.rerender(<OnboardingPageContainer page="recommendation" />);

    expect(mockSubscriptionProps).toBeNull();
    expect(mockConfirmationProps).toMatchObject({
      tierDisplayName: "Premium",
      expiresAt: "2026-12-25T00:00:00.000Z",
    });
  });
});
