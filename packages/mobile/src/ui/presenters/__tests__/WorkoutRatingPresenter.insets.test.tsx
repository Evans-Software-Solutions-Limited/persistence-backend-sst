/**
 * The rating route is a "modal": an iOS page sheet, but a full-screen,
 * edge-to-edge screen on Android, where a Together guest's Back and
 * "Discard without saving" sat under the status bar.
 */
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { Platform, StyleSheet } from "react-native";
import { WorkoutRatingPresenter } from "../WorkoutRatingPresenter";

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 48, bottom: 24, left: 0, right: 0 }),
}));

const noop = () => undefined;
const original = Platform.OS;
afterEach(() => {
  Platform.OS = original;
});

it.each([
  ["android", 48],
  ["ios", 0],
] as const)("on %s pads the header by %s", (os, expected) => {
  Platform.OS = os;
  const { getByTestId } = renderWithTheme(
    <WorkoutRatingPresenter onSubmit={noop} onBack={noop} onDiscard={noop} />,
  );
  const style = StyleSheet.flatten(
    getByTestId("workout-rating-screen").props.style,
  );
  expect(style.paddingTop).toBe(expected);
  expect(getByTestId("workout-rating-discard")).toBeTruthy();
});
