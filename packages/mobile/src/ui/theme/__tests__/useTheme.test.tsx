import { renderHook, waitFor } from "@testing-library/react-native";

import { useTheme } from "../useTheme";
import { AppMode } from "../AppMode";
import { ThemeProvider } from "../ThemeProvider";
import type { ReactNode } from "react";

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
}));

describe("useTheme", () => {
  it("throws when used outside ThemeProvider", () => {
    // Silence console.error from the expected thrown error
    const consoleSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => {});

    expect(() => {
      renderHook(() => useTheme());
    }).toThrow("useTheme must be used within a ThemeProvider");

    consoleSpy.mockRestore();
  });

  it("returns theme values when inside ThemeProvider", async () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AppMode>
        <ThemeProvider>{children}</ThemeProvider>
      </AppMode>
    );

    const { result } = renderHook(() => useTheme(), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());

    expect(result.current.themePreference).toBe("dark");
    expect(result.current.effectiveTheme).toBeDefined();
    expect(typeof result.current.isDark).toBe("boolean");
    expect(typeof result.current.setThemePreference).toBe("function");
  });
});
