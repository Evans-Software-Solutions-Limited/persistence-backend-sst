import AsyncStorage from "@react-native-async-storage/async-storage";
import { render, waitFor, act } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Text, useColorScheme } from "react-native";

import { AppMode } from "../AppMode";
import { useAppearance } from "../appearance";
import { ThemeProvider as Provider } from "../ThemeProvider";
import type { ThemePreference } from "../theme.types";
import { useTheme } from "../useTheme";

const mockFonts = jest.fn((): [boolean, Error | null] => [true, null]);
jest.mock("../useAppFonts", () => ({ useAppFonts: () => mockFonts() }));

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
}));

const mockUseColorScheme = useColorScheme as jest.Mock;

const ThemeProvider = ({ children }: { children: ReactNode }) => (
  <AppMode>
    <Provider>{children}</Provider>
  </AppMode>
);

function ThemeConsumer({
  onSetPreference,
}: {
  onSetPreference?: (set: (p: ThemePreference) => void) => void;
}) {
  const { effectiveTheme, isDark, themePreference, setThemePreference } =
    useTheme();
  onSetPreference?.(setThemePreference);
  return (
    <>
      <Text testID="effective">{effectiveTheme}</Text>
      <Text testID="isDark">{isDark.toString()}</Text>
      <Text testID="preference">{themePreference}</Text>
    </>
  );
}

describe("ThemeProvider", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppearance.setState({ preference: "dark", isLoaded: false });
    mockUseColorScheme.mockReturnValue("dark");
  });

  it("renders children", async () => {
    const { getByText } = render(
      <ThemeProvider>
        <Text>Hello</Text>
      </ThemeProvider>,
    );
    await act(async () => {});
    expect(getByText("Hello")).toBeTruthy();
  });

  it("defaults to dark theme preference", async () => {
    const { getByTestId } = render(
      <ThemeProvider>
        <ThemeConsumer />
      </ThemeProvider>,
    );
    await act(async () => {});
    expect(getByTestId("preference").props.children).toBe("dark");
    expect(getByTestId("effective").props.children).toBe("dark");
    expect(getByTestId("isDark").props.children).toBe("true");
  });

  it("reads persisted preference from AsyncStorage on mount", async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce("light");
    const { getByTestId } = render(
      <ThemeProvider>
        <ThemeConsumer />
      </ThemeProvider>,
    );
    await waitFor(() => {
      expect(getByTestId("effective").props.children).toBe("light");
    });
    expect(AsyncStorage.getItem).toHaveBeenCalledWith(
      "@persistence/theme-preference",
    );
  });

  it("persists manual override to AsyncStorage", async () => {
    let setPreference: ((p: ThemePreference) => void) | undefined;
    render(
      <ThemeProvider>
        <ThemeConsumer
          onSetPreference={(set) => {
            setPreference = set;
          }}
        />
      </ThemeProvider>,
    );
    await act(async () => {});
    // Call setThemePreference — wrap in act() since it triggers a state update
    await act(async () => {
      setPreference!("light");
    });
    await waitFor(() => {
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        "@persistence/theme-preference",
        "light",
      );
    });
  });

  it("resolves system preference to light when device is light", async () => {
    mockUseColorScheme.mockReturnValue("light");
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce("system");

    const { getByTestId } = render(
      <ThemeProvider>
        <ThemeConsumer />
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(getByTestId("effective").props.children).toBe("light");
    });
    expect(getByTestId("isDark").props.children).toBe("false");
    expect(getByTestId("preference").props.children).toBe("system");
  });

  it("resolves system preference to dark when device is dark", async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce("system");

    const { getByTestId } = render(
      <ThemeProvider>
        <ThemeConsumer />
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(getByTestId("preference").props.children).toBe("system");
    });
    expect(getByTestId("effective").props.children).toBe("dark");
    expect(getByTestId("isDark").props.children).toBe("true");
  });

  it("handles AsyncStorage read failure gracefully", async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(
      new Error("storage error"),
    );
    const { getByTestId } = render(
      <ThemeProvider>
        <ThemeConsumer />
      </ThemeProvider>,
    );
    await act(async () => {});
    // Should still work with default dark theme
    expect(getByTestId("preference").props.children).toBe("dark");
  });

  it("draws nothing until the fonts are in, and carries on if they fail", async () => {
    mockFonts.mockReturnValue([false, null]);
    const tree = () => (
      <ThemeProvider>
        <Text>Hello</Text>
      </ThemeProvider>
    );
    const view = render(tree());
    await act(async () => {});
    expect(view.queryByText("Hello")).toBeNull();
    mockFonts.mockReturnValue([false, new Error("no font")]);
    view.rerender(tree());
    expect(view.getByText("Hello")).toBeTruthy();
    mockFonts.mockReturnValue([true, null]);
  });
});
