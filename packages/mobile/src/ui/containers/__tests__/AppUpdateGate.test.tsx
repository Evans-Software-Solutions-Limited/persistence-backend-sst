import { setCurrentLanguage } from "@persistence/i18n";
import React from "react";
import {
  Alert,
  Text,
  Platform,
  AppState,
  Linking,
  type AppStateStatus,
} from "react-native";
import { act, waitFor } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { AppUpdateGate } from "../AppUpdateGate";
import { Sentry, isSentryEnabled } from "@/lib/sentry";
import { fetchPolicy } from "@/adapters/appUpdate/loadPolicy";
import { restoreLanguage } from "@/application/language";
import { color } from "@/ui/theme/tokens";
import { provideWorkoutInProgress } from "@/state/workout-in-progress";
jest.mock("@/lib/sentry", () => ({
  isSentryEnabled: jest.fn(() => true),
  Sentry: { captureMessage: jest.fn() },
}));
jest.mock("@/application/language", () => ({ restoreLanguage: jest.fn() }));
let mockNative: Record<string, unknown>;
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    expoConfig: {
      version: "99.0.0",
      ios: { bundleIdentifier: "com.bradleyevans96.persistence" },
      android: { package: "com.bradleyevans96.persistence" },
    },
  },
}));
jest.mock("expo", () => ({
  requireOptionalNativeModule: (key: string) => mockNative[key] ?? null,
}));
jest.mock("@/adapters/api", () => ({ getApiBaseUrl: () => "https://stage" }));
jest.mock("@/adapters/appUpdate/loadPolicy", () => ({
  fetchPolicy: jest.fn(),
}));
jest.mock("@/ui/theme", () => ({
  usePalette: jest.requireActual("@/ui/theme/ColourMode").usePalette,
  ThemeProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/ui/components/PLogoDrawLoader", () => ({
  PLogoDrawLoader: () => {
    const { Text } = jest.requireActual("react-native");
    return <Text>Checking app</Text>;
  },
}));
const initialDev = __DEV__,
  initialOS = Platform.OS;
const policy = { iosMinimumVersion: "1.1.3", androidMinimumVersion: "1.1.3" };
let foreground: (state: AppStateStatus) => void;
let remove: jest.Mock;
/** Leaves the app and comes back to it. */
const comeBack = async () => {
  await act(async () => foreground("background"));
  await act(async () => foreground("active"));
};
/** The alerts asked for so far, newest last. */
const alerts = () =>
  jest
    .mocked(Alert.alert)
    .mock.calls.map(([title, body, buttons, options]) => ({
      title,
      body,
      buttons: buttons!.map((b) => b.text),
      options,
    }));
/** Taps the only button of the newest alert, which closes it. */
const tapAlert = () =>
  act(async () => {
    const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)![2]!;
    expect(buttons).toHaveLength(1);
    buttons[0]!.onPress!();
  });
/** Nothing that could show through the alert: no logo, text or loader. */
const expectPlainBackground = (r: ReturnType<typeof show>) => {
  const blocked = r.getByTestId("app-update-required");
  expect(blocked.children).toEqual([]);
  expect(blocked.props.style).toEqual({ flex: 1, backgroundColor: color.$bg });
  expect(r.queryByTestId("app-update-checking")).toBeNull();
};
const ASK = "A new version of Persistence is ready. Please update to continue.";
const show = () =>
  renderWithTheme(
    <AppUpdateGate>
      <Text>Private workout</Text>
    </AppUpdateGate>,
  );
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(isSentryEnabled).mockReturnValue(true);
  jest.mocked(Sentry.captureMessage).mockReset();
  Object.assign(global, { __DEV__: false });
  Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
  mockNative = {
    ExpoApplication: {
      nativeApplicationVersion: "1.1.3",
      applicationId: "com.bradleyevans96.persistence",
    },
    TogetherLan: {},
    TogetherNearby: {},
  };
  jest.mocked(restoreLanguage).mockResolvedValue(undefined);
  jest.mocked(fetchPolicy).mockResolvedValue(policy);
  remove = jest.fn();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, fn) => {
    foreground = fn;
    return { remove };
  });
  jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => {
  Object.assign(global, { __DEV__: initialDev });
  Object.defineProperty(Platform, "OS", {
    value: initialOS,
    configurable: true,
  });
  jest.restoreAllMocks();
  jest.useRealTimers();
});
it("withholds application bootstrap until the release policy resolves, then allows a compatible native binary", async () => {
  let finish!: (x: typeof policy) => void;
  jest.mocked(fetchPolicy).mockReturnValue(
    new Promise((r) => {
      finish = r;
    }),
  );
  const r = show();
  expect(r.queryByText("Private workout")).toBeNull();
  expect(r.getByText("Checking app")).toBeTruthy();
  // The first-launch loader fills the screen and sits in its centre.
  expect(r.getByTestId("app-update-checking").props.style).toEqual(
    expect.objectContaining({
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    }),
  );
  await act(async () => {});
  act(() => foreground("active"));
  expect(fetchPolicy).toHaveBeenCalledTimes(1);
  await act(async () => finish(policy));
  expect(r.getByText("Private workout")).toBeTruthy();
  r.unmount();
  expect(remove).toHaveBeenCalledTimes(1);
});
it.each(["old", "missing-native", "missing-metadata"])(
  "blocks %s release binaries without a dismiss path",
  async (kind) => {
    if (kind === "old")
      mockNative.ExpoApplication = {
        nativeApplicationVersion: "1.1.2",
        applicationId: "com.bradleyevans96.persistence",
      };
    if (kind === "missing-native") delete mockNative.TogetherNearby;
    if (kind === "missing-metadata") delete mockNative.ExpoApplication;
    const r = show();
    await waitFor(() =>
      expect(r.getByTestId("app-update-required")).toBeTruthy(),
    );
    expect(r.queryByText("Private workout")).toBeNull();
    expectPlainBackground(r);
    expect(alerts()).toEqual([
      {
        title: "Update required",
        body: ASK,
        buttons: ["Update now"],
        options: expect.objectContaining({ cancelable: false }),
      },
    ]);
    await tapAlert();
    expect(Linking.openURL).toHaveBeenCalledWith(
      "https://apps.apple.com/app/id6755091280",
    );
    expect(alerts()).toHaveLength(1);
  },
);
it("lets the person in when the server can't be reached, and asks again on each return", async () => {
  jest.mocked(fetchPolicy).mockRejectedValue(new Error("offline"));
  const r = show();
  await waitFor(() => expect(r.getByText("Private workout")).toBeTruthy());
  await act(async () => foreground("background"));
  expect(fetchPolicy).toHaveBeenCalledTimes(1);
  await act(async () => foreground("active"));
  expect(fetchPolicy).toHaveBeenCalledTimes(2);
  expect(r.getByText("Private workout")).toBeTruthy();
  jest
    .mocked(fetchPolicy)
    .mockResolvedValue({ ...policy, iosMinimumVersion: "2.0.0" });
  await comeBack();
  expect(r.getByTestId("app-update-required")).toBeTruthy();
});
it("lets someone in who loses their connection after being asked to update", async () => {
  jest
    .mocked(fetchPolicy)
    .mockResolvedValueOnce({ ...policy, iosMinimumVersion: "2.0.0" })
    .mockRejectedValue(new Error("offline"));
  const r = show();
  await waitFor(() =>
    expect(r.getByTestId("app-update-required")).toBeTruthy(),
  );
  await comeBack();
  expect(r.getByText("Private workout")).toBeTruthy();
});
it("ignores iOS's brief interruptions, such as the share sheet", async () => {
  const r = show();
  await waitFor(() => expect(r.getByText("Private workout")).toBeTruthy());
  await comeBack();
  expect(fetchPolicy).toHaveBeenCalledTimes(2);
  await act(async () => foreground("inactive"));
  await act(async () => foreground("active"));
  expect(fetchPolicy).toHaveBeenCalledTimes(2);
});
it("asks afresh when someone comes back while a check is still waiting", async () => {
  let late!: (p: typeof policy) => void;
  jest
    .mocked(fetchPolicy)
    .mockReturnValueOnce(new Promise((resolve) => (late = resolve)))
    .mockResolvedValue({ ...policy, iosMinimumVersion: "2.0.0" });
  const r = show();
  await act(async () => {});
  await comeBack();
  expect(jest.mocked(fetchPolicy).mock.calls[0]![1].aborted).toBe(true);
  expect(r.getByTestId("app-update-required")).toBeTruthy();
  // The answer to the old question no longer counts.
  await act(async () => late(policy));
  expect(r.getByTestId("app-update-required")).toBeTruthy();
});
it.each(["old", "missing-native"])(
  "still blocks a %s binary offline",
  async (kind) => {
    if (kind === "old")
      mockNative.ExpoApplication = {
        nativeApplicationVersion: "1.1.2",
        applicationId: "com.bradleyevans96.persistence",
      };
    else delete mockNative.TogetherLan;
    jest.mocked(fetchPolicy).mockRejectedValue(new Error("offline"));
    const r = show();
    await waitFor(() =>
      expect(r.getByTestId("app-update-required")).toBeTruthy(),
    );
    expect(r.queryByText("Private workout")).toBeNull();
  },
);
it("allows compatible offline launches and blocks an accepted higher foreground policy", async () => {
  jest.mocked(fetchPolicy).mockRejectedValueOnce(new Error("offline"));
  const r = show();
  await waitFor(() => expect(r.getByText("Private workout")).toBeTruthy());
  jest
    .mocked(fetchPolicy)
    .mockResolvedValue({ ...policy, iosMinimumVersion: "1.2.0" });
  await comeBack();
  expect(r.queryByText("Private workout")).toBeNull();
  expect(r.getByTestId("app-update-required")).toBeTruthy();
});
it("bounds network waiting and abandons late responses after unmount", async () => {
  jest.useFakeTimers();
  let signal!: AbortSignal;
  jest.mocked(fetchPolicy).mockImplementation(
    (_, s) =>
      new Promise((_, reject) => {
        signal = s;
        s.addEventListener("abort", () => reject(new Error("aborted")));
      }),
  );
  const r = show();
  await act(async () => {});
  await act(async () => jest.advanceTimersByTime(3000));
  expect(signal.aborted).toBe(true);
  expect(r.getByText("Private workout")).toBeTruthy();
  await comeBack();
  expect(signal.aborted).toBe(false);
  r.unmount();
  expect(signal.aborted).toBe(true);
  expect(remove).toHaveBeenCalledTimes(1);
});
it("asks again on Android when the store can't be opened", async () => {
  Object.defineProperty(Platform, "OS", {
    value: "android",
    configurable: true,
  });
  jest
    .mocked(fetchPolicy)
    .mockResolvedValue({ ...policy, androidMinimumVersion: "1.2.0" });
  jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error("no store"));
  show();
  await waitFor(() => expect(alerts()).toHaveLength(1));
  // Neither back nor a tap outside closes it.
  expect(alerts()[0]!.options!.cancelable).toBe(false);
  await tapAlert();
  expect(Linking.openURL).toHaveBeenCalledWith(
    "https://play.google.com/store/apps/details?id=com.bradleyevans96.persistence",
  );
  expect(alerts()).toHaveLength(2);
  expect(alerts()[1]).toMatchObject({
    title: "Update required",
    body: "Could not open the store. Try again, or update Persistence in your app store.",
    buttons: ["Update now"],
  });
  await tapAlert();
  expect(Linking.openURL).toHaveBeenCalledTimes(2);
  expect(alerts()).toHaveLength(2);
});
describe("coming back without having updated", () => {
  const raised = { ...policy, iosMinimumVersion: "2.0.0" };
  beforeEach(() => jest.mocked(fetchPolicy).mockResolvedValue(raised));

  it("checks again before asking again", async () => {
    show();
    await waitFor(() => expect(alerts()).toHaveLength(1));
    await tapAlert();
    let answer!: (p: typeof policy) => void;
    jest
      .mocked(fetchPolicy)
      .mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await comeBack();
    expect(alerts()).toHaveLength(1);
    await act(async () => answer(raised));
    expect(alerts()).toHaveLength(2);
    expect(alerts()[1]!.body).toBe(ASK);
  });

  it("never puts a second alert over one still open", async () => {
    show();
    await waitFor(() => expect(alerts()).toHaveLength(1));
    await comeBack();
    await comeBack();
    expect(fetchPolicy).toHaveBeenCalledTimes(3);
    expect(alerts()).toHaveLength(1);
  });

  it("replaces an open alert on Android, which can lose one with its screen", async () => {
    Object.defineProperty(Platform, "OS", {
      value: "android",
      configurable: true,
    });
    jest
      .mocked(fetchPolicy)
      .mockResolvedValue({ ...policy, androidMinimumVersion: "2.0.0" });
    show();
    await waitFor(() => expect(alerts()).toHaveLength(1));
    await comeBack();
    // Showing the second closes the first, whose late word changes nothing.
    expect(alerts()).toHaveLength(2);
    act(() => alerts()[0]!.options!.onDismiss!());
    await tapAlert();
    expect(Linking.openURL).toHaveBeenCalledTimes(1);
  });

  it("waits for the return when the answer arrives with the app away", async () => {
    let answer!: (p: typeof policy) => void;
    jest
      .mocked(fetchPolicy)
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const r = show();
    await act(async () => {});
    await act(async () => foreground("background"));
    await act(async () => answer(raised));
    expect(r.getByTestId("app-update-required")).toBeTruthy();
    expect(alerts()).toHaveLength(0);
    await act(async () => foreground("active"));
    expect(alerts()).toHaveLength(1);
  });

  it("asks when an app the system started in the background is first opened", async () => {
    const state = AppState.currentState;
    AppState.currentState = "background";
    const r = show();
    AppState.currentState = state;
    await waitFor(() =>
      expect(r.getByTestId("app-update-required")).toBeTruthy(),
    );
    expect(alerts()).toHaveLength(0);
    await act(async () => foreground("active"));
    expect(alerts()).toHaveLength(1);
  });

  it("asks again when the store opens beside the app, which is never left", async () => {
    jest.useFakeTimers();
    const r = show();
    await act(async () => {});
    await tapAlert();
    await act(async () => jest.advanceTimersByTime(3000));
    expect(alerts()).toHaveLength(2);
    // On a whole screen the return asks, not the clock.
    await tapAlert();
    await act(async () => foreground("background"));
    await act(async () => jest.advanceTimersByTime(3000));
    expect(alerts()).toHaveLength(2);
    await act(async () => foreground("active"));
    expect(alerts()).toHaveLength(3);
    await tapAlert();
    r.unmount();
    await act(async () => jest.advanceTimersByTime(3000));
    expect(alerts()).toHaveLength(3);
  });

  it("only closes an alert left over from before the app was let in", async () => {
    const r = show();
    await waitFor(() => expect(alerts()).toHaveLength(1));
    jest.mocked(fetchPolicy).mockResolvedValue(policy);
    await comeBack();
    expect(r.getByText("Private workout")).toBeTruthy();
    await tapAlert();
    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(alerts()).toHaveLength(1);
    // And it no longer counts as open.
    jest.mocked(fetchPolicy).mockResolvedValue(raised);
    await comeBack();
    expect(alerts()).toHaveLength(2);
  });
});
describe("the staging app on iPhone, updated from TestFlight", () => {
  const raised = { ...policy, iosMinimumVersion: "1.4.1" };
  const TESTFLIGHT = "itms-beta://beta.itunes.apple.com/v1/app/6790912063";
  const TESTING =
    "Install the latest build from your testing distribution, then reopen the app.";
  const install = (version: string) => {
    mockNative.ExpoApplication = {
      nativeApplicationVersion: version,
      applicationId: "com.bradleyevans96.persistence.staging",
    };
  };
  beforeEach(() => {
    install("1.4.0");
    jest.mocked(fetchPolicy).mockResolvedValue(raised);
  });

  it("opens TestFlight, and asks again until the update is installed", async () => {
    const canOpen = jest.spyOn(Linking, "canOpenURL");
    const r = show();
    await waitFor(() => expect(alerts()).toHaveLength(1));
    expectPlainBackground(r);
    expect(alerts()[0]).toMatchObject({
      title: "Update required",
      body: ASK,
      buttons: ["Update now"],
      options: { cancelable: false },
    });
    await tapAlert();
    expect(jest.mocked(Linking.openURL).mock.calls).toEqual([[TESTFLIGHT]]);
    // It answers no without an Info.plist entry this build doesn't have.
    expect(canOpen).not.toHaveBeenCalled();
    await comeBack();
    expect(fetchPolicy).toHaveBeenCalledTimes(2);
    expectPlainBackground(r);
    expect(alerts()).toHaveLength(2);
    expect(alerts()[1]).toMatchObject({ body: ASK, buttons: ["Update now"] });
    await tapAlert();
    install("1.4.1");
    await comeBack();
    expect(r.getByText("Private workout")).toBeTruthy();
    expect(alerts()).toHaveLength(2);
  });

  it("asks again when TestFlight opens beside the app", async () => {
    jest.useFakeTimers();
    show();
    await act(async () => {});
    await tapAlert();
    await act(async () => jest.advanceTimersByTime(3000));
    expect(alerts()).toHaveLength(2);
    expect(alerts()[1]!.body).toBe(ASK);
  });

  it("says where to get the build when TestFlight can't be opened", async () => {
    jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error("no app"));
    show();
    await waitFor(() => expect(alerts()).toHaveLength(1));
    await tapAlert();
    expect(alerts()).toHaveLength(2);
    expect(alerts()[1]).toMatchObject({
      title: "Update required",
      body: TESTING,
      buttons: ["Update now"],
    });
    await tapAlert();
    expect(jest.mocked(Linking.openURL).mock.calls).toEqual([
      [TESTFLIGHT],
      [TESTFLIGHT],
    ]);
  });
});
it("has nowhere to send the staging app on Android, and stops a check overtaken by unmount", async () => {
  Object.defineProperty(Platform, "OS", {
    value: "android",
    configurable: true,
  });
  mockNative.ExpoApplication = {
    nativeApplicationVersion: "1.1.2",
    applicationId: "com.bradleyevans96.persistence.staging",
  };
  const r = show();
  await waitFor(() => expect(alerts()).toHaveLength(1));
  expect(alerts()[0]).toMatchObject({
    title: "Update required",
    body: "Install the latest build from your testing distribution, then reopen the app.",
    buttons: ["Check again"],
  });
  // Still too old: it checks, then asks again.
  await tapAlert();
  expect(fetchPolicy).toHaveBeenCalledTimes(2);
  expect(alerts()).toHaveLength(2);
  expect(Linking.openURL).not.toHaveBeenCalled();
  r.unmount();
  let finish!: () => void;
  jest.mocked(restoreLanguage).mockReturnValue(
    new Promise((r) => {
      finish = r;
    }),
  );
  const next = show();
  next.unmount();
  const count = jest.mocked(fetchPolicy).mock.calls.length;
  await act(async () => finish());
  expect(fetchPolicy).toHaveBeenCalledTimes(count);
});
it.each(["development", "web"])(
  "does not force store updates in %s",
  (kind) => {
    if (kind === "development") Object.assign(global, { __DEV__: true });
    else
      Object.defineProperty(Platform, "OS", {
        value: "web",
        configurable: true,
      });
    const r = show();
    expect(r.getByText("Private workout")).toBeTruthy();
    expect(fetchPolicy).not.toHaveBeenCalled();
  },
);

it("reports the exact missing modules once while retaining the mandatory gate", async () => {
  delete mockNative.TogetherNearby;
  delete mockNative.TogetherLan;
  const r = show();
  await waitFor(() => expect(alerts()).toHaveLength(1));
  expect(Sentry.captureMessage).toHaveBeenCalledWith(
    "Required native modules missing",
    {
      level: "error",
      tags: { platform: "ios", missing_modules: "TogetherLan,TogetherNearby" },
    },
  );
  await tapAlert();
  await comeBack();
  expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
  expect(r.queryByText("Private workout")).toBeNull();
});
it.each(["disabled", "failed"])(
  "keeps the native update gate usable when telemetry is %s",
  async (mode) => {
    delete mockNative.TogetherNearby;
    if (mode === "disabled")
      jest.mocked(isSentryEnabled).mockReturnValue(false);
    else
      jest.mocked(Sentry.captureMessage).mockImplementation(() => {
        throw new Error("telemetry unavailable");
      });
    show();
    await waitFor(() => expect(alerts()).toHaveLength(1));
    if (mode === "disabled")
      expect(Sentry.captureMessage).not.toHaveBeenCalled();
  },
);
it("lets people back in once the server corrects a wrong minimum", async () => {
  jest
    .mocked(fetchPolicy)
    .mockResolvedValueOnce({ ...policy, iosMinimumVersion: "9.9.9" });
  const r = show();
  await waitFor(() => expect(alerts()).toHaveLength(1));
  await tapAlert();
  jest.mocked(fetchPolicy).mockResolvedValue(policy);
  await comeBack();
  await waitFor(() => expect(r.getByText("Private workout")).toBeTruthy());
  expect(Sentry.captureMessage).not.toHaveBeenCalled();
});

it("asks for the update in the phone's language, though the app below never starts", async () => {
  delete mockNative.TogetherNearby;
  jest.mocked(restoreLanguage).mockImplementation(async () => {
    setCurrentLanguage("de");
  });
  try {
    const r = show();
    await waitFor(() => expect(alerts()).toHaveLength(1));
    expect(alerts()[0]).toMatchObject({
      title: "Update erforderlich",
      body: "Eine neue Version von Persistence ist da. Bitte aktualisiere die App, um fortzufahren.",
      buttons: ["Jetzt aktualisieren"],
    });
    r.unmount();
  } finally {
    setCurrentLanguage("en");
  }
});
it("still opens when the language can't be restored", async () => {
  jest.mocked(restoreLanguage).mockRejectedValue(new Error("no locale"));
  const r = show();
  await waitFor(() => expect(r.getByText("Private workout")).toBeTruthy());
});

describe("a workout in progress (PER-164)", () => {
  const raised = { ...policy, iosMinimumVersion: "1.2.0" };
  let open: boolean | "unreadable";
  let mounts: number;
  /** The app below the gate: it answers for its own workouts while it runs. */
  function App() {
    React.useEffect(() => {
      mounts += 1;
      return provideWorkoutInProgress(() => {
        if (open === "unreadable") throw new Error("no such table");
        return open;
      });
    }, []);
    return <Text>Private workout</Text>;
  }
  const launch = async () => {
    const r = renderWithTheme(
      <AppUpdateGate>
        <App />
      </AppUpdateGate>,
    );
    await act(async () => {});
    return r;
  };
  beforeEach(() => {
    open = true;
    mounts = 0;
  });

  it("never swaps the open app during a workout, then asks on the first return after it", async () => {
    const r = await launch();
    jest.mocked(fetchPolicy).mockResolvedValue(raised);
    await comeBack();
    await comeBack();
    expect(fetchPolicy).toHaveBeenCalledTimes(3);
    expect(r.getByText("Private workout")).toBeTruthy();
    expect(Alert.alert).not.toHaveBeenCalled();
    // It ends, and its summary is read in peace.
    open = false;
    r.rerender(
      <AppUpdateGate>
        <App />
      </AppUpdateGate>,
    );
    expect(r.getByText("Private workout")).toBeTruthy();
    expect(mounts).toBe(1);
    await comeBack();
    expect(r.queryByText("Private workout")).toBeNull();
    expect(r.getByTestId("app-update-required")).toBeTruthy();
  });

  it("goes by whether a workout is open when the answer arrives", async () => {
    open = false;
    const r = await launch();
    let answer!: (p: typeof policy) => void;
    jest
      .mocked(fetchPolicy)
      .mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await comeBack();
    open = true;
    await act(async () => answer(raised));
    expect(r.getByText("Private workout")).toBeTruthy();
  });

  it("leaves the summary up when the workout ends before the answer arrives", async () => {
    const r = await launch();
    let answer!: (p: typeof policy) => void;
    jest
      .mocked(fetchPolicy)
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
      .mockResolvedValue(raised);
    await comeBack();
    open = false;
    await act(async () => answer(raised));
    expect(r.getByText("Private workout")).toBeTruthy();
    await comeBack();
    expect(r.getByTestId("app-update-required")).toBeTruthy();
  });

  it("asks on a fresh open, whatever was running before", async () => {
    jest.mocked(fetchPolicy).mockResolvedValue(raised);
    const r = await launch();
    expect(r.getByTestId("app-update-required")).toBeTruthy();
    expect(mounts).toBe(0);
  });

  it("asks on the first real open of an app the system started in the background", async () => {
    const state = AppState.currentState;
    AppState.currentState = "background";
    jest.mocked(fetchPolicy).mockRejectedValueOnce(new Error("offline"));
    const r = await launch();
    AppState.currentState = state;
    // Running, with a stored workout, but nobody has seen it.
    expect(mounts).toBe(1);
    jest.mocked(fetchPolicy).mockResolvedValue(raised);
    await act(async () => foreground("active"));
    expect(r.getByTestId("app-update-required")).toBeTruthy();
    expect(alerts()).toHaveLength(1);
  });

  it("keeps the workout of someone who left while a check was finishing", async () => {
    const r = await launch();
    let answer!: (p: typeof policy) => void;
    jest
      .mocked(fetchPolicy)
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
      .mockResolvedValue(raised);
    await comeBack();
    await act(async () => foreground("background"));
    await act(async () => answer(policy));
    await act(async () => foreground("active"));
    expect(fetchPolicy).toHaveBeenCalledTimes(3);
    expect(r.getByText("Private workout")).toBeTruthy();
    expect(mounts).toBe(1);
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it("asks when the workout can't be read", async () => {
    const r = await launch();
    open = "unreadable";
    jest.mocked(fetchPolicy).mockResolvedValue(raised);
    await comeBack();
    expect(r.getByTestId("app-update-required")).toBeTruthy();
  });
});
