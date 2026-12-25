/**
 * PER-261: sign-in, onboarding and plans in light, in every state the preview
 * scenes draw, and for someone who has signed out.
 */
import { act } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import {
  darkColoursIn,
  fireEvent,
  render,
  renderInLight,
  renderWithTheme,
  waitFor,
} from "../../../../__tests__/test-utils";
import { accountScenes } from "../../../../tools/screens/scenes/account";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { Adapters } from "@/shared/types";
import { OAuthButton } from "@/ui/components/OAuthButton";
import { ReferralCodeEntry } from "@/ui/components/subscription/ReferralCodeEntry";
import { SetNewPasswordPresenter } from "@/ui/presenters/SetNewPasswordPresenter";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { AppMode } from "@/ui/theme/AppMode";
import { chooseAppearance, useAppearance } from "@/ui/theme/appearance";
import { darkColours, lightColours } from "@/ui/theme/colours";
import { ThemeProvider } from "@/ui/theme/ThemeProvider";

// The shared stand-in drops an icon's colour, which is what's checked here.
jest.mock("@expo/vector-icons", () => {
  const { View } = jest.requireActual("react-native");
  return { Ionicons: (props: object) => <View {...props} /> };
});
/** What's saved on the phone. The shared stand-in forgets it. */
const mockSaved = new Map<string, string>();
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockSaved.get(key) ?? null,
    setItem: async (key: string, value: string) =>
      void mockSaved.set(key, value),
    removeItem: async (key: string) => void mockSaved.delete(key),
    multiRemove: async (keys: string[]) =>
      keys.forEach((key) => mockSaved.delete(key)),
    clear: async () => mockSaved.clear(),
  },
}));
const mockExtra = { appVariant: "staging" };
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockExtra };
    },
  },
}));
jest.mock("@/ui/theme/useAppFonts", () => ({
  useAppFonts: () => [true, null],
}));

const mockApplied: { data: { code: string; label: string } | null } = {
  data: null,
};
const mockClaim = {
  mutateAsync: jest.fn(),
  reset: jest.fn(),
  cancel: jest.fn(),
  isPending: false,
  error: null as Error | null,
};
jest.mock("@/ui/hooks/useAppliedReferral", () => ({
  useAppliedReferral: () => mockApplied,
}));
jest.mock("@/ui/hooks/useClaimReferral", () => ({
  useClaimReferral: () => mockClaim,
}));

const styleOf = (node: { props: Record<string, unknown> }) =>
  (StyleSheet.flatten(node.props.style as object) ?? {}) as Record<
    string,
    unknown
  >;

/** Hidden from a screen reader, as the button already says Google. */
const googleMark = (view: ReturnType<typeof render>) =>
  view.queryByTestId("google-mark", { includeHiddenElements: true });

describe("the account screens in light", () => {
  it.each(Object.keys(accountScenes))("%s has nothing dark left", (name) => {
    const view = renderInLight(accountScenes[name]!.render());
    expect(darkColoursIn(view)).toEqual([]);
  });

  const { $primary, $accentTrainer, $gold, $error } = lightColours;
  const fills: string[] = [$primary, $accentTrainer, $gold, $error];
  /** The rim around each solid fill on a screen. */
  const rims = (view: ReturnType<typeof renderInLight>) =>
    view.UNSAFE_root.findAll((n) => typeof n.type === "string").flatMap((n) => {
      const style = styleOf(n);
      const fill = style.backgroundColor as string;
      if (!fills.includes(fill)) return [];
      return [
        style.outlineWidth === 1
          ? style.outlineColor
          : (style.borderTopWidth ?? style.borderWidth) === 1
            ? (style.borderTopColor ?? style.borderColor)
            : "no rim",
      ];
    });

  it.each(Object.keys(accountScenes))(
    "%s has a rim on every solid fill in light, and no new one in dark",
    (name) => {
      const { $primaryEdge, $accentTrainerEdge, $goldEdge, $errorEdge } =
        lightColours;
      const edges = [$primaryEdge, $accentTrainerEdge, $goldEdge, $errorEdge];
      const scene = accountScenes[name]!;
      const light = rims(renderInLight(scene.render()));
      expect(light.filter((rim) => !edges.includes(rim as never))).toEqual([]);
      const outlines = renderWithTheme(scene.render())
        .UNSAFE_root.findAll((n) => typeof n.type === "string")
        .map((n) => styleOf(n).outlineColor);
      expect(outlines.filter((c) => c && c !== "transparent")).toEqual([]);
    },
  );
});

describe("the sign-in buttons", () => {
  const scene = accountScenes["account-sign-in"]!;

  it("light has Google's own G on white, and Apple's black button", async () => {
    const view = renderInLight(scene.render());
    expect(googleMark(view)).toBeTruthy();
    expect(view.queryByText("G")).toBeNull();
    await waitFor(() =>
      expect(view.getByTestId("apple-oauth").props.buttonStyle).toBe(2),
    );
  });

  it("dark keeps the G it had, and Apple's white button", async () => {
    const view = renderWithTheme(scene.render());
    expect(googleMark(view)).toBeNull();
    expect(view.getByText("G")).toBeTruthy();
    await waitFor(() =>
      expect(view.getByTestId("apple-oauth").props.buttonStyle).toBe(0),
    );
  });
});

it.each([
  ["account-plans", darkColours.$primaryText],
  ["account-plans-coach", darkColours.$accentTrainerText],
  ["account-card-plans", darkColours.$primaryText],
  ["account-card-plans-coach", darkColours.$primaryText],
])("%s ticks a plan's features in green in light only", (name, dark) => {
  const ticks = (view: ReturnType<typeof renderInLight>) => {
    const all = view.UNSAFE_root.findAll(
      (n) => typeof n.type === "string" && n.props.name === "checkmark",
    );
    return [...new Set(all.map((n) => n.props.color))];
  };
  const scene = accountScenes[name]!;
  expect(ticks(renderInLight(scene.render()))).toEqual([
    lightColours.$successText,
  ]);
  expect(ticks(renderWithTheme(scene.render()))).toEqual([dark]);
});

it.each([
  ["Sunny-day-1", "Passwords match"],
  ["Sunny-day-2", "Passwords do not match"],
])("says whether the new passwords match, in light (%s)", (again, says) => {
  const view = renderInLight(
    <SetNewPasswordPresenter
      password="Sunny-day-1"
      confirmPassword={again}
      onPasswordChange={jest.fn()}
      onConfirmPasswordChange={jest.fn()}
      onSubmit={jest.fn()}
      isLoading={false}
      error={null}
      isSuccess={false}
    />,
  );
  expect(view.getByText(says)).toBeTruthy();
  expect(darkColoursIn(view)).toEqual([]);
});

it.each([
  [undefined, 0],
  ["sm", 4],
  ["md", 8],
  ["lg", 12],
  ["xl", 16],
] as const)("the Google button keeps its space above (%s)", (space, above) => {
  const view = renderInLight(
    <OAuthButton
      icon="G"
      label="Continue with Google"
      onPress={jest.fn()}
      isLoading={false}
      isDisabled={false}
      marginTop={space}
      testID="google"
    />,
  );
  expect(styleOf(view.getByTestId("google")).marginTop).toBe(above);
});

describe("the referral code", () => {
  beforeEach(() => {
    mockApplied.data = null;
    mockClaim.error = null;
    mockClaim.isPending = false;
  });
  const openForm = (view: ReturnType<typeof renderInLight>) =>
    fireEvent.press(view.getByTestId("referral-entry-toggle"));

  it("has nothing dark left, closed, open, refused, busy or applied", () => {
    const closed = renderInLight(<ReferralCodeEntry />);
    expect(darkColoursIn(closed)).toEqual([]);
    mockClaim.error = new Error("That code isn't valid");
    openForm(closed);
    expect(closed.getByText("That code isn't valid")).toBeTruthy();
    expect(darkColoursIn(closed)).toEqual([]);

    mockClaim.isPending = true;
    const busy = renderInLight(<ReferralCodeEntry />);
    openForm(busy);
    expect(busy.queryByText("Apply")).toBeNull();
    expect(darkColoursIn(busy)).toEqual([]);

    mockApplied.data = { code: "SAM10", label: "SAM10" };
    const applied = renderInLight(<ReferralCodeEntry />);
    expect(applied.getByTestId("referral-applied")).toBeTruthy();
    expect(darkColoursIn(applied)).toEqual([]);
  });

  it("is drawn in dark as it was", () => {
    const view = renderWithTheme(<ReferralCodeEntry />);
    openForm(view);
    const input = view.getByTestId("referral-code-input");
    expect(input.props.placeholderTextColor).toBe(darkColours.$text4);
    expect(styleOf(input)).toMatchObject({
      backgroundColor: darkColours.$bg,
      borderColor: darkColours.$surface3,
      color: darkColours.$text,
    });
    expect(styleOf(view.getByTestId("referral-code-apply"))).toMatchObject({
      backgroundColor: darkColours.$primary,
      outlineColor: "transparent",
    });
    expect(styleOf(view.getByText("Apply")).color).toBe(darkColours.$bg);
  });
});

describe("the mode someone signs in with", () => {
  const dev = __DEV__;
  beforeEach(() => {
    Object.assign(global, { __DEV__: false });
    useAppearance.setState({ preference: "dark", isLoaded: false });
  });
  afterEach(() => {
    Object.assign(global, { __DEV__: dev });
    mockSaved.clear();
  });

  const adapters: Adapters = {
    api: new InMemoryApiAdapter(),
    auth: new InMemoryAuthAdapter(),
    storage: new InMemoryStorageAdapter(),
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(),
  };
  let auth: ReturnType<typeof useAuth>;
  /** The app's own mode and theme around the sign-in page. */
  function App() {
    auth = useAuth();
    return (
      <AppMode>
        <ThemeProvider>
          {accountScenes["account-sign-in"]!.render()}
        </ThemeProvider>
      </AppMode>
    );
  }
  const open = async () => {
    const view = render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 44, left: 0, right: 0, bottom: 34 },
        }}
      >
        <AdapterProvider adapters={adapters}>
          <App />
        </AdapterProvider>
      </SafeAreaProvider>,
    );
    await waitFor(() => expect(auth.isLoading).toBe(false));
    return view;
  };

  it("is dark for someone who has made no choice", async () => {
    const view = await open();
    expect(googleMark(view)).toBeNull();
    expect(view.getByText("G")).toBeTruthy();
  });

  it("stays light after signing out, and when the app is opened again", async () => {
    const view = await open();
    await act(() => auth.signIn("sam@example.com", "password"));
    act(() => chooseAppearance("light"));
    await act(() => auth.signOut());
    expect(auth.session).toBeNull();
    expect(googleMark(view)).toBeTruthy();
    expect(darkColoursIn(view)).toEqual([]);

    view.unmount();
    useAppearance.setState({ preference: "dark", isLoaded: false });
    const again = await open();
    await waitFor(() => expect(googleMark(again)).toBeTruthy());
  });
});
