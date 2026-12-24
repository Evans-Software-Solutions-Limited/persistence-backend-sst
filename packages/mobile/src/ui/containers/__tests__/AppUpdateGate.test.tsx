import { setCurrentLanguage } from "@persistence/i18n";
import React from "react";
import {
  Text,
  Platform,
  AppState,
  Linking,
  type AppStateStatus,
} from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { AppUpdateGate } from "../AppUpdateGate";
import { Sentry, isSentryEnabled } from "@/lib/sentry";
import { fetchPolicy } from "@/adapters/appUpdate/loadPolicy";
import { restoreLanguage } from "@/application/language";
import { provideWorkoutInProgress } from "@/state/workout-in-progress";
import { RequiredUpdatePresenter } from "../../presenters/RequiredUpdatePresenter";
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
      expect(r.getByTestId("required-app-update")).toBeTruthy(),
    );
    expect(r.queryByText("Private workout")).toBeNull();
    expect(r.queryByText("Back")).toBeNull();
    fireEvent.press(r.getByText("Update app"));
    await waitFor(() =>
      expect(Linking.openURL).toHaveBeenCalledWith(
        "https://apps.apple.com/app/id6755091280",
      ),
    );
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
  expect(r.getByText(/Version 2.0.0/)).toBeTruthy();
});
it("lets someone in who loses their connection on the update screen", async () => {
  jest
    .mocked(fetchPolicy)
    .mockResolvedValueOnce({ ...policy, iosMinimumVersion: "2.0.0" })
    .mockRejectedValue(new Error("offline"));
  const r = show();
  await waitFor(() => expect(r.getByText(/Version 2.0.0/)).toBeTruthy());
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
  expect(r.getByText(/Version 2.0.0/)).toBeTruthy();
  // The answer to the old question no longer counts.
  await act(async () => late(policy));
  expect(r.getByText(/Version 2.0.0/)).toBeTruthy();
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
    await waitFor(() => expect(r.getByText(/Version 1.1.3/)).toBeTruthy());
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
  expect(r.getByText(/Version 1.2.0/)).toBeTruthy();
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
it("supports Android and surfaces store failure with a repeatable update action", async () => {
  Object.defineProperty(Platform, "OS", {
    value: "android",
    configurable: true,
  });
  jest
    .mocked(fetchPolicy)
    .mockResolvedValue({ ...policy, androidMinimumVersion: "1.2.0" });
  jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error("no store"));
  const r = show();
  await waitFor(() => expect(r.getByText("Update app")).toBeTruthy());
  fireEvent.press(r.getByText("Update app"));
  await waitFor(() =>
    expect(r.getByText(/Could not open the store/)).toBeTruthy(),
  );
  expect(Linking.openURL).toHaveBeenCalledWith(
    "https://play.google.com/store/apps/details?id=com.bradleyevans96.persistence",
  );
  jest.mocked(fetchPolicy).mockResolvedValue(policy);
  fireEvent.press(r.getByText("Check again"));
  await waitFor(() => expect(r.getByText("Private workout")).toBeTruthy());
});
it("does not open a production store for internal variants and stops a check overtaken by unmount", async () => {
  mockNative.ExpoApplication = {
    nativeApplicationVersion: "1.1.2",
    applicationId: "com.bradleyevans96.persistence.staging",
  };
  const r = show();
  await waitFor(() => expect(r.getByText(/testing distribution/)).toBeTruthy());
  const controls = r.UNSAFE_getByType(RequiredUpdatePresenter).props;
  void act(() => controls.onUpdate());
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
  await waitFor(() => expect(r.getByText("Update app")).toBeTruthy());
  expect(Sentry.captureMessage).toHaveBeenCalledWith(
    "Required native modules missing",
    {
      level: "error",
      tags: { platform: "ios", missing_modules: "TogetherLan,TogetherNearby" },
    },
  );
  fireEvent.press(r.getByText("Check again"));
  await act(async () => {});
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
    await waitFor(() => expect(r.getByText("Update app")).toBeTruthy());
    if (mode === "disabled")
      expect(Sentry.captureMessage).not.toHaveBeenCalled();
  },
);
it("lets people back in once the server corrects a wrong minimum", async () => {
  jest
    .mocked(fetchPolicy)
    .mockResolvedValueOnce({ ...policy, iosMinimumVersion: "9.9.9" });
  const r = show();
  await waitFor(() => expect(r.getByText("Update app")).toBeTruthy());
  jest.mocked(fetchPolicy).mockResolvedValue(policy);
  fireEvent.press(r.getByText("Check again"));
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
    await waitFor(() => expect(r.getByText("App aktualisieren")).toBeTruthy());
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
    expect(r.getByText(/Version 1.2.0/)).toBeTruthy();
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
    expect(r.getByTestId("required-app-update")).toBeTruthy();
  });

  it("asks on a fresh open, whatever was running before", async () => {
    jest.mocked(fetchPolicy).mockResolvedValue(raised);
    const r = await launch();
    expect(r.getByTestId("required-app-update")).toBeTruthy();
    expect(mounts).toBe(0);
  });

  it("asks when the workout can't be read", async () => {
    const r = await launch();
    open = "unreadable";
    jest.mocked(fetchPolicy).mockResolvedValue(raised);
    await comeBack();
    expect(r.getByTestId("required-app-update")).toBeTruthy();
  });
});
