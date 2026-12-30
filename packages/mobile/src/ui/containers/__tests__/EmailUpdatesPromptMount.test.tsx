import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { trackingRequestPossibleThisSession } from "@/application/analytics/metaAttribution";
import {
  answerFor,
  holdEmailAnswer,
  sendPendingAnswer,
  setSignedInEmail,
} from "@/application/emailUpdates/emailUpdates";
import { provideWorkoutInProgress } from "@/state/workout-in-progress";
import { PopUpHost } from "@/ui/components/foundation/PopUpHost";
import {
  currentPopUp,
  resetPopUpsForTests,
  showPopUp,
} from "@/ui/components/foundation/popUpQueue";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useOptionalOnboarding } from "@/ui/state/OnboardingProvider";
import { EmailUpdatesPromptMount } from "../EmailUpdatesPromptMount";

const mockRouter = { push: jest.fn() };
/** Leaves Home, as the router's focus effect would. */
let mockBlur: () => void = () => undefined;
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useRouter: () => mockRouter,
    useFocusEffect: (effect: () => void | (() => void)) => {
      useEffect(() => {
        const cleanup = effect();
        mockBlur = () => cleanup?.();
        return cleanup;
      }, [effect]);
    },
  };
});
jest.mock("@/application/analytics/metaAttribution", () => ({
  trackingRequestPossibleThisSession: jest.fn(),
}));
jest.mock("@/ui/hooks/useAdapters");
jest.mock("@/ui/hooks/useAuth");
jest.mock("@/ui/hooks/useProfilePage");
jest.mock("@/ui/state/OnboardingProvider", () => ({
  useOptionalOnboarding: jest.fn(),
}));

const store = new Map<string, string>();
let api: InMemoryApiAdapter;
const getActiveSession = jest.fn<unknown, [string]>();

function signedIn(createdAt = "2026-03-01T00:00:00Z", userId = "u1") {
  jest.mocked(useAuth).mockReturnValue({
    session: { userId, email: "sam@example.com" },
  } as never);
  jest.mocked(useProfilePage).mockReturnValue({
    payload: { profile: { id: userId, createdAt } },
  } as never);
}

function onboarding(status: string | null, isLoading = false) {
  jest.mocked(useOptionalOnboarding).mockReturnValue({
    isLoading,
    state: status === null ? null : { status },
  } as never);
}

const settle = () =>
  act(async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  });

async function open() {
  const view = render(
    <>
      <EmailUpdatesPromptMount />
      <PopUpHost />
    </>,
  );
  await settle();
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetPopUpsForTests();
  store.clear();
  jest
    .mocked(AsyncStorage.getItem)
    .mockImplementation(async (key) => store.get(key) ?? null);
  jest.mocked(AsyncStorage.setItem).mockImplementation(async (key, value) => {
    store.set(key, value);
  });
  jest.mocked(AsyncStorage.removeItem).mockImplementation(async (key) => {
    store.delete(key);
  });
  jest.mocked(trackingRequestPossibleThisSession).mockResolvedValue(false);
  api = new InMemoryApiAdapter();
  getActiveSession.mockReturnValue(null);
  jest
    .mocked(useAdapters)
    .mockReturnValue({ api, storage: { getActiveSession } } as never);
  signedIn();
  onboarding("completed");
});

describe("EmailUpdatesPromptMount", () => {
  it("asks an existing user, with two equal buttons and the link (3a)", async () => {
    await open();

    expect(screen.getByText("You were here before we could ask")).toBeTruthy();
    expect(
      screen.getByText(
        "You joined before we had email updates. Want product updates, tips and offers in 2027? You can unsubscribe at any time.",
      ),
    ).toBeTruthy();
    const buttons = currentPopUp()!.buttons;
    expect(buttons.map((b) => b.text)).toEqual(["Yes, email me", "No thanks"]);
    expect(buttons.every((b) => !b.style && !b.look)).toBe(true);
    expect(screen.getByText("Privacy Settings")).toBeTruthy();
    // Nothing is recorded by asking.
    expect(api.emailAnswers).toEqual([]);
  });

  it("asks a new Google or Apple sign-up in its own words (3b)", async () => {
    signedIn("2027-02-01T00:00:00Z");
    await open();

    expect(screen.getByText("Hear about new features first")).toBeTruthy();
    fireEvent.press(screen.getByText("Yes, email me"));
    await settle();

    expect(api.emailAnswers).toEqual([
      { wants: true, surface: "app_prompt_new", wording: "prompt-new-1" },
    ]);
  });

  it("remembers a no, and never asks that account again", async () => {
    const view = await open();
    fireEvent.press(screen.getByText("No thanks"));
    await settle();
    expect(api.emailAnswers).toEqual([
      {
        wants: false,
        surface: "app_prompt_existing",
        wording: "prompt-existing-1",
      },
    ]);
    view.unmount();

    await open();
    expect(currentPopUp()).toBeNull();
  });

  it("is shown once per account, answered or not", async () => {
    const view = await open();
    view.unmount();
    expect(currentPopUp()).toBeNull();

    await open();
    expect(currentPopUp()).toBeNull();

    resetPopUpsForTests();
    signedIn("2026-03-01T00:00:00Z", "u2");
    await open();
    expect(currentPopUp()).not.toBeNull();
  });

  it("isn't counted as asked when it never reached the screen", async () => {
    // Another pop-up is up, so the question waits behind it.
    render(<PopUpHost />);
    let saved = { dismiss: () => {} };
    act(() => {
      saved = showPopUp("Saved");
    });
    const home = render(<EmailUpdatesPromptMount />);
    await settle();
    expect(currentPopUp()?.title).toBe("Saved");

    // They leave Home before it gets its turn, then close the other one.
    home.unmount();
    act(() => saved.dismiss());
    await settle();
    expect(currentPopUp()).toBeNull();

    // Back on Home: still to be asked.
    render(<EmailUpdatesPromptMount />);
    await settle();
    expect(currentPopUp()?.options.testID).toBe("email-updates-prompt");
  });

  it("doesn't stop an answer on its way while Home is still reading the session", async () => {
    // Signed in, with a yes from the sign-up form waiting to be sent.
    setSignedInEmail("sam@example.com");
    await holdEmailAnswer("sam@example.com", answerFor(true, "app_sign_up"));
    jest
      .mocked(useAuth)
      .mockReturnValue({ session: null, isLoading: true } as never);

    await open();
    await sendPendingAnswer(api, "sam@example.com");

    expect(api.emailAnswers).toEqual([
      { wants: true, surface: "app_sign_up", wording: "box-1" },
    ]);
  });

  it("does nothing on a tap outside", async () => {
    await open();
    fireEvent.press(
      screen.getByTestId("email-updates-prompt-outside", {
        includeHiddenElements: true,
      }),
    );
    await settle();

    expect(currentPopUp()).not.toBeNull();
    expect(api.emailAnswers).toEqual([]);
  });

  it("closes on Android back without recording anything", async () => {
    await open();
    expect(currentPopUp()!.options.androidBack).toBe("close");
    expect(api.emailAnswers).toEqual([]);
  });

  it("goes to Privacy Settings from the link, with no answer", async () => {
    await open();
    fireEvent.press(screen.getByTestId("email-updates-prompt-link"));
    await settle();

    expect(currentPopUp()).toBeNull();
    expect(mockRouter.push).toHaveBeenCalledWith(
      "/(app)/profile/privacy-settings",
    );
    expect(api.emailAnswers).toEqual([]);
  });

  it("leaves with Home when something else takes the screen", async () => {
    await open();
    act(() => mockBlur());
    expect(currentPopUp()).toBeNull();
    expect(api.emailAnswers).toEqual([]);
  });

  it.each([
    ["onboarding is under way", () => onboarding("in_progress")],
    ["onboarding is still loading", () => onboarding("completed", true)],
    ["onboarding is unknown", () => onboarding(null)],
    [
      "there is no onboarding provider",
      () => jest.mocked(useOptionalOnboarding).mockReturnValue(null),
    ],
    [
      "a workout is saved as running",
      () => getActiveSession.mockReturnValue({ id: "s1" }),
    ],
    [
      "the tracking request could show this session",
      () =>
        jest.mocked(trackingRequestPossibleThisSession).mockResolvedValue(true),
    ],
    [
      "the account has already said yes",
      () => {
        api.emailUpdates = {
          status: "on",
          basis: "consent",
          answeredAt: null,
        };
      },
    ],
    [
      "the account has already said no",
      () => {
        api.emailUpdates = { status: "off", basis: null, answeredAt: null };
      },
    ],
    [
      "nobody is signed in",
      () => jest.mocked(useAuth).mockReturnValue({ session: null } as never),
    ],
    [
      "the profile is still the last account's",
      () =>
        jest.mocked(useProfilePage).mockReturnValue({
          payload: { profile: { id: "other", createdAt: "2026-01-01" } },
        } as never),
    ],
  ])("is not asked while %s", async (_why, arrange) => {
    arrange();
    await open();
    expect(currentPopUp()).toBeNull();
  });

  it("is not asked while a workout screen is open", async () => {
    const release = provideWorkoutInProgress(() => true);
    await open();
    expect(currentPopUp()).toBeNull();
    release();
  });

  it("is not asked, or counted, when the server can't be reached", async () => {
    jest.spyOn(api, "getEmailUpdates").mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "network", message: "offline" },
    });
    await open();
    expect(currentPopUp()).toBeNull();
    expect(store.size).toBe(0);
  });

  it("is not asked while the sign-up box's answer is still waiting", async () => {
    jest.spyOn(api, "setEmailUpdates").mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "server", message: "not confirmed" },
    });
    await holdEmailAnswer("sam@example.com", answerFor(true, "app_sign_up"));
    await open();
    expect(currentPopUp()).toBeNull();
  });
});
