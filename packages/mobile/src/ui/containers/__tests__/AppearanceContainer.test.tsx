import { setCurrentLanguage, type Language } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";

import {
  darkColoursIn,
  renderInLight,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import AppearanceScreen from "../../../../app/(app)/profile/appearance";
import { useAppearance } from "@/ui/theme/appearance";

const mockExtra: { appVariant?: string } = {};
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockExtra };
    },
  },
}));
const mockBack = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ back: mockBack }) }));
const dev = __DEV__;

beforeEach(() => {
  Object.assign(global, { __DEV__: false });
  mockExtra.appVariant = "production";
  useAppearance.setState({ preference: "dark", isLoaded: true });
});
afterEach(() => {
  Object.assign(global, { __DEV__: dev });
  act(() => setCurrentLanguage("en"));
});

it.each<[Language, string, string[]]>([
  ["en", "Appearance", ["Automatic", "Light", "Dark"]],
  ["de", "Erscheinungsbild", ["Automatisch", "Hell", "Dunkel"]],
])("lists the three choices in order (%s)", (language, title, names) => {
  setCurrentLanguage(language);
  const view = renderWithTheme(<AppearanceScreen />);
  expect(view.getByText(title)).toBeTruthy();
  const rows = view.getAllByRole("radio");
  expect(rows.map((row) => row.props.accessibilityLabel)).toEqual(names);
  expect(rows.map((row) => row.props.accessibilityState.checked)).toEqual([
    false,
    false,
    true,
  ]);
  expect(view.queryByTestId("appearance-footer")).toBeNull();
});

it("applies a tap at once", () => {
  const view = renderWithTheme(<AppearanceScreen />);
  fireEvent.press(view.getByRole("radio", { name: "Automatic" }));
  expect(useAppearance.getState().preference).toBe("system");
  expect(
    view.getByRole("radio", { name: "Automatic" }).props.accessibilityState,
  ).toMatchObject({ checked: true });
});

it("goes back", () => {
  const view = renderWithTheme(<AppearanceScreen />);
  fireEvent.press(view.getByLabelText("Back"));
  expect(mockBack).toHaveBeenCalledTimes(1);
});

it("is light in light mode", () => {
  const view = renderInLight(<AppearanceScreen />);
  expect(darkColoursIn(view)).toEqual([]);
});
