import { setCurrentLanguage } from "@persistence/i18n";
import React from "react";
import {
  Alert,
  Modal,
  StyleSheet,
  Text,
  Platform,
  AppState,
  Linking,
  type AppStateStatus,
} from "react-native";
import { act, fireEvent, waitFor, within } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { AppUpdateGate } from "../AppUpdateGate";
import { Sentry, isSentryEnabled } from "@/lib/sentry";
import { fetchPolicy } from "@/adapters/appUpdate/loadPolicy";
import { restoreLanguage } from "@/application/language";
import { color } from "@/ui/theme/tokens";
import { PaletteMode } from "@/ui/theme/ColourMode";
import { PALETTES } from "@/ui/theme/palette";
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
const POP_UP = "app-update-pop-up";
/** What the pop-up says now, or nothing. */
const popUp = (r: ReturnType<typeof show>) => {
  if (!r.queryByTestId(POP_UP)) return null;
  const buttons = r.queryAllByTestId(new RegExp(`^${POP_UP}-button-\\d+$`));
  return {
    title: r.getByTestId(`${POP_UP}-title`).props.children,
    body: r.getByTestId(`${POP_UP}-body-0`).props.children,
    buttons: buttons.map(
      (button) => within(button).UNSAFE_getByType(Text).props.children,
    ),
  };
};
/** The drawn style of one part of the pop-up. */
const styleOf = (r: ReturnType<typeof show>, testID: string) => {
  const { style } = r.getByTestId(testID).props;
  return StyleSheet.flatten(
    typeof style === "function" ? style({ pressed: false }) : style,
  );
};
const locked = (r: ReturnType<typeof show>) =>
  r.getByTestId(`${POP_UP}-button-0`).props.accessibilityState.disabled;
const tap = (r: ReturnType<typeof show>) =>
  act(async () => {
    fireEvent.press(r.getByTestId(`${POP_UP}-button-0`));
  });
/** Nothing behind the pop-up: no logo, text or loader of the app's. */
const expectPlainBackground = (r: ReturnType<typeof show>) => {
  const blocked = r.getByTestId("app-update-required");
  expect(blocked.props.style).toEqual({ flex: 1, backgroundColor: color.$bg });
  expect(r.queryByTestId("app-update-checking")).toBeNull();
  expect(r.queryByText("Private workout")).toBeNull();
  expect(styleOf(r, `${POP_UP}-outside`).backgroundColor).toBe(color.$bg);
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
  // The gate draws its own pop-up: the system alert is never used.
  expect(Alert.alert).not.toHaveBeenCalled();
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
    expectPlainBackground(r);
    expect(popUp(r)).toEqual({
      title: "Update required",
      body: ASK,
      buttons: ["Update now"],
    });
    await tap(r);
    expect(Linking.openURL).toHaveBeenCalledWith(
      "https://apps.apple.com/app/id6755091280",
    );
    // It stays up: there is no closing it.
    expect(popUp(r)?.body).toBe(ASK);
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
it.each(["ios", "android"])(
  "can't be closed by tapping outside or going back on %s",
  async (os) => {
    Object.defineProperty(Platform, "OS", { value: os, configurable: true });
    jest.mocked(fetchPolicy).mockResolvedValue({
      iosMinimumVersion: "2.0.0",
      androidMinimumVersion: "2.0.0",
    });
    const r = show();
    await waitFor(() => expect(popUp(r)).toBeTruthy());
    await act(async () => {
      fireEvent.press(r.getByTestId(`${POP_UP}-outside`));
      fireEvent(r.getByTestId(POP_UP), "accessibilityEscape");
      if (os === "android")
        fireEvent(r.UNSAFE_getByType(Modal), "requestClose");
    });
    expect(popUp(r)).toMatchObject({ buttons: ["Update now"] });
    expect(Linking.openURL).not.toHaveBeenCalled();
  },
);
it("says so when the store can't be opened, until the next answer", async () => {
  Object.defineProperty(Platform, "OS", {
    value: "android",
    configurable: true,
  });
  jest
    .mocked(fetchPolicy)
    .mockResolvedValue({ ...policy, androidMinimumVersion: "1.2.0" });
  jest.mocked(Linking.openURL).mockRejectedValue(new Error("no store"));
  const r = show();
  await waitFor(() => expect(popUp(r)).toBeTruthy());
  await tap(r);
  expect(Linking.openURL).toHaveBeenCalledWith(
    "https://play.google.com/store/apps/details?id=com.bradleyevans96.persistence",
  );
  const failed = {
    title: "Update required",
    body: "Could not open the store. Try again, or update Persistence in your app store.",
    buttons: ["Update now"],
  };
  expect(popUp(r)).toEqual(failed);
  await tap(r);
  expect(Linking.openURL).toHaveBeenCalledTimes(2);
  expect(popUp(r)).toEqual(failed);
  // A store that then opens takes the message away.
  jest.mocked(Linking.openURL).mockResolvedValueOnce(undefined);
  await tap(r);
  expect(popUp(r)?.body).toBe(ASK);
  await tap(r);
  expect(popUp(r)).toEqual(failed);
  await comeBack();
  expect(popUp(r)?.body).toBe(ASK);
});
it("draws the pop-up in light colours in light mode", async () => {
  jest
    .mocked(fetchPolicy)
    .mockResolvedValue({ ...policy, iosMinimumVersion: "2.0.0" });
  const r = renderWithTheme(
    <PaletteMode mode="light">
      <AppUpdateGate>
        <Text>Private workout</Text>
      </AppUpdateGate>
    </PaletteMode>,
  );
  await waitFor(() => expect(r.getByTestId(POP_UP)).toBeTruthy());
  const light = PALETTES.light.color;
  expect(styleOf(r, `${POP_UP}-outside`).backgroundColor).toBe(light.$bg);
  expect(styleOf(r, `${POP_UP}-box`).backgroundColor).toBe(light.$surface);
  expect(styleOf(r, `${POP_UP}-button-0`)).toMatchObject({
    backgroundColor: light.$primary,
    borderColor: light.$primaryLine,
  });
});
describe("coming back without having updated", () => {
  const raised = { ...policy, iosMinimumVersion: "2.0.0" };
  beforeEach(() => jest.mocked(fetchPolicy).mockResolvedValue(raised));

  it("checks again on each return, and keeps asking meanwhile", async () => {
    const r = show();
    await waitFor(() => expect(popUp(r)).toBeTruthy());
    let answer!: (p: typeof policy) => void;
    jest
      .mocked(fetchPolicy)
      .mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await comeBack();
    expect(fetchPolicy).toHaveBeenCalledTimes(2);
    expect(popUp(r)?.body).toBe(ASK);
    await act(async () => answer(raised));
    expect(r.getAllByTestId(POP_UP)).toHaveLength(1);
  });

  it("asks when the answer arrived with the app away", async () => {
    let answer!: (p: typeof policy) => void;
    jest
      .mocked(fetchPolicy)
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const r = show();
    await act(async () => {});
    await act(async () => foreground("background"));
    await act(async () => answer(raised));
    await act(async () => foreground("active"));
    expect(popUp(r)?.body).toBe(ASK);
  });

  it("asks when an app the system started in the background is first opened", async () => {
    const state = AppState.currentState;
    AppState.currentState = "background";
    const r = show();
    AppState.currentState = state;
    await waitFor(() => expect(popUp(r)).toBeTruthy());
    await act(async () => foreground("active"));
    expect(fetchPolicy).toHaveBeenCalledTimes(2);
    expect(popUp(r)?.body).toBe(ASK);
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
    await waitFor(() => expect(popUp(r)).toBeTruthy());
    expectPlainBackground(r);
    expect(popUp(r)).toEqual({
      title: "Update required",
      body: ASK,
      buttons: ["Update now"],
    });
    await tap(r);
    expect(jest.mocked(Linking.openURL).mock.calls).toEqual([[TESTFLIGHT]]);
    // It answers no without an Info.plist entry this build doesn't have.
    expect(canOpen).not.toHaveBeenCalled();
    await comeBack();
    expect(fetchPolicy).toHaveBeenCalledTimes(2);
    expectPlainBackground(r);
    expect(popUp(r)).toMatchObject({ body: ASK, buttons: ["Update now"] });
    await tap(r);
    install("1.4.1");
    await comeBack();
    expect(r.getByText("Private workout")).toBeTruthy();
    expect(popUp(r)).toBeNull();
  });

  it("says where to get the build when TestFlight can't be opened", async () => {
    jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error("no app"));
    const r = show();
    await waitFor(() => expect(popUp(r)).toBeTruthy());
    await tap(r);
    expect(popUp(r)).toEqual({
      title: "Update required",
      body: TESTING,
      buttons: ["Update now"],
    });
    await tap(r);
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
  const asking = {
    title: "Update required",
    body: "Install the latest build from your testing distribution, then reopen the app.",
    buttons: ["Check again"],
  };
  await waitFor(() => expect(popUp(r)).toEqual(asking));
  // The button waits for the answer. Still too old: it asks on.
  let answer!: (p: typeof policy) => void;
  jest
    .mocked(fetchPolicy)
    .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  await tap(r);
  expect(fetchPolicy).toHaveBeenCalledTimes(2);
  expect(locked(r)).toBe(true);
  await act(async () => answer(policy));
  expect(locked(r)).toBe(false);
  expect(popUp(r)).toEqual(asking);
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
  await waitFor(() => expect(popUp(r)).toBeTruthy());
  expect(Sentry.captureMessage).toHaveBeenCalledWith(
    "Required native modules missing",
    {
      level: "error",
      tags: { platform: "ios", missing_modules: "TogetherLan,TogetherNearby" },
    },
  );
  await tap(r);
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
    const r = show();
    await waitFor(() => expect(popUp(r)).toBeTruthy());
    if (mode === "disabled")
      expect(Sentry.captureMessage).not.toHaveBeenCalled();
  },
);
it("lets people back in once the server corrects a wrong minimum", async () => {
  jest
    .mocked(fetchPolicy)
    .mockResolvedValueOnce({ ...policy, iosMinimumVersion: "9.9.9" });
  const r = show();
  await waitFor(() => expect(popUp(r)).toBeTruthy());
  await tap(r);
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
    await waitFor(() => expect(popUp(r)).toBeTruthy());
    expect(popUp(r)).toEqual({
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
    expect(popUp(r)?.body).toBe(ASK);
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
