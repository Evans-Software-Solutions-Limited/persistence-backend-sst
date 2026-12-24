import { act, fireEvent } from "@testing-library/react-native";
import { Platform } from "react-native";

import { useHealthSync } from "@/state/health-sync";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useOnboarding } from "@/ui/state/OnboardingProvider";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { OnboardingHealthConnectContainer } from "../OnboardingHealthConnectContainer";

const mockRouter = { back: jest.fn(), replace: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@/ui/containers/OnboardingPageContainer", () => ({
  ONBOARDING_ROUTES: { role: "/(onboarding)/role" },
}));
jest.mock("@/ui/hooks/useAdapters");
jest.mock("@/ui/state/OnboardingProvider");

const requestPermissions = jest.fn();
const completePage = jest.fn();
async function open() {
  const view = renderWithTheme(<OnboardingHealthConnectContainer />);
  await act(async () => {});
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  completePage.mockResolvedValue("role");
  (useAdapters as jest.Mock).mockReturnValue({
    health: { requestPermissions },
  });
  (useOnboarding as jest.Mock).mockReturnValue({
    completePage,
    state: { userId: "user-a" },
  });
});

it.each([
  ["allowed", { ok: true, value: { steps: "granted" } }],
  ["refused", { ok: true, value: { steps: "denied" } }],
  ["closed", { ok: false, error: { kind: "health", code: "denied" } }],
])("asks once and carries on when the sheet is %s", async (_, answer) => {
  requestPermissions.mockResolvedValue(answer);
  const before = useHealthSync.getState().revision;
  const view = await open();
  expect(requestPermissions).toHaveBeenCalledTimes(1);
  expect(completePage).toHaveBeenCalledWith("health");
  expect(mockRouter.replace).toHaveBeenCalledWith("/(onboarding)/role");
  // Home then reads whatever was allowed.
  expect(useHealthSync.getState().revision).toBe(before + 1);
  expect(view.queryByText(/denied|refused|declined/i)).toBeNull();
});

it("carries on when asking fails", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  requestPermissions.mockRejectedValue(new Error("no sheet"));
  await open();
  expect(mockRouter.replace).toHaveBeenCalledWith("/(onboarding)/role");
  expect(warn).toHaveBeenCalledTimes(1);
  warn.mockRestore();
});

it("lets someone go back when the phone never answers", async () => {
  let answer!: (value: unknown) => void;
  requestPermissions.mockReturnValue(
    new Promise((resolve) => (answer = resolve)),
  );
  const view = await open();
  expect(mockRouter.replace).not.toHaveBeenCalled();
  fireEvent.press(view.getByTestId("health-settings-back"));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
  view.unmount();
  // A late answer must not move the page they are on now.
  await act(async () => answer({ ok: true, value: {} }));
  expect(completePage).not.toHaveBeenCalled();
});

it("leaves the next account's journey alone", async () => {
  let answer!: (value: unknown) => void;
  requestPermissions.mockReturnValue(
    new Promise((resolve) => (answer = resolve)),
  );
  const view = await open();
  (useOnboarding as jest.Mock).mockReturnValue({
    completePage: jest.fn(),
    state: { userId: "user-b" },
  });
  view.rerender(<OnboardingHealthConnectContainer />);
  await act(async () => answer({ ok: true, value: {} }));
  expect(completePage).not.toHaveBeenCalled();
  expect(mockRouter.replace).not.toHaveBeenCalled();
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
  expect(requestPermissions).toHaveBeenCalledTimes(1);
});

it("names Health Connect on Android", async () => {
  const platform = jest.replaceProperty(Platform, "OS", "android");
  requestPermissions.mockReturnValue(new Promise(() => {}));
  const view = await open();
  expect(view.getByText("Connect Health Connect")).toBeTruthy();
  platform.restore();
});
