import { act, fireEvent } from "@testing-library/react-native";
import { Platform } from "react-native";

import { useAdapters } from "@/ui/hooks/useAdapters";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { OnboardingHealthContainer } from "../OnboardingHealthContainer";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/ui/hooks/useAdapters");

const health = {
  isAvailable: jest.fn(),
  getPermissionStatus: jest.fn(),
  requestPermissions: jest.fn(),
};
const leave = {
  onBack: jest.fn(),
  onSkip: jest.fn(),
  onNothingToAsk: jest.fn(),
};
async function open(active = true) {
  const view = renderWithTheme(
    <OnboardingHealthContainer active={active} {...leave} />,
  );
  await act(async () => {});
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  health.isAvailable.mockResolvedValue(true);
  health.getPermissionStatus.mockResolvedValue({ steps: "not_determined" });
  (useAdapters as jest.Mock).mockReturnValue({ health });
});

it("offers Connect, Not now and Back, and asks for nothing itself", async () => {
  const view = await open();
  expect(view.getByText("Step 2 of 6")).toBeTruthy();
  expect(view.getByText(/come in from Apple Health/)).toBeTruthy();
  fireEvent.press(view.getByText("Connect"));
  expect(mockPush).toHaveBeenCalledWith("/(onboarding)/health-connect");
  expect(leave.onSkip).not.toHaveBeenCalled();
  fireEvent.press(view.getByText("Not now"));
  expect(leave.onSkip).toHaveBeenCalledTimes(1);
  fireEvent.press(view.getByLabelText("Back"));
  expect(leave.onBack).toHaveBeenCalledTimes(1);
  expect(health.requestPermissions).not.toHaveBeenCalled();
});

it.each([
  ["has no health data", false, "not_determined"],
  ["is already connected", true, "granted"],
  ["was already asked", true, "denied"],
])("moves on when resumed on a phone that %s", async (_, has, steps) => {
  health.isAvailable.mockResolvedValue(has);
  health.getPermissionStatus.mockResolvedValue({ steps });
  const view = await open();
  expect(leave.onNothingToAsk).toHaveBeenCalledTimes(1);
  expect(leave.onSkip).not.toHaveBeenCalled();
  expect(view.queryByText("Connect")).toBeNull();
});

it("doesn't move on from a page already left", async () => {
  let answer!: (has: boolean) => void;
  health.isAvailable.mockReturnValue(
    new Promise((resolve) => (answer = resolve)),
  );
  const view = await open();
  view.unmount();
  await act(async () => answer(false));
  expect(leave.onNothingToAsk).not.toHaveBeenCalled();
});

it("moves nobody from under a later page, even when it opens again", async () => {
  health.getPermissionStatus.mockResolvedValue({ steps: "granted" });
  await open(false);
  expect(leave.onNothingToAsk).not.toHaveBeenCalled();
});

it("names Health Connect on Android", async () => {
  const platform = jest.replaceProperty(Platform, "OS", "android");
  const view = await open();
  expect(view.getByText(/come in from Health Connect/)).toBeTruthy();
  platform.restore();
});
