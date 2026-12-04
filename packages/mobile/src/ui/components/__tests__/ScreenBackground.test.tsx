import { act, fireEvent } from "@testing-library/react-native";
import { View as TamaguiView } from "@tamagui/core";
import { useState } from "react";
import { Pressable, Text } from "react-native";

import {
  expectOneVisibleGlow,
  inScreenLayout,
  opaqueScreenFills,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import { useUserMode } from "@/state/user-mode";
import {
  ScreenBackground,
  authScreenLayout,
  screenBackgroundLayout,
} from "../ScreenBackground";

/**
 * PER-167: the one shared screen background. Navigators wrap every screen in
 * it, so the glow is drawn once per screen, cyan in athlete mode and violet
 * in coach mode.
 */

const glows = (view: ReturnType<typeof renderWithTheme>) =>
  view.queryAllByTestId("screen-glow", { includeHiddenElements: true });

afterEach(() => {
  act(() => useUserMode.setState({ mode: "athlete" }));
});

describe("ScreenBackground", () => {
  it("draws the cyan glow behind the screen in athlete mode", () => {
    useUserMode.setState({ mode: "athlete" });
    const view = renderWithTheme(
      <ScreenBackground>
        <Text>Home</Text>
      </ScreenBackground>,
    );
    expectOneVisibleGlow(view, "athlete");
    expect(view.getByText("Home")).toBeTruthy();
  });

  it("draws the violet glow in coach mode, and follows a mode switch", () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    const view = renderWithTheme(
      <ScreenBackground>
        <Text>Today</Text>
      </ScreenBackground>,
    );
    expectOneVisibleGlow(view, "coach");

    act(() => useUserMode.setState({ mode: "athlete" }));
    expectOneVisibleGlow(view, "athlete");
  });

  it("keeps a fixed tone whatever the mode (sign in, onboarding)", () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    const view = renderWithTheme(
      <ScreenBackground tone="athlete">
        <Text>Sign in</Text>
      </ScreenBackground>,
    );
    expectOneVisibleGlow(view, "athlete");
  });

  it("draws one glow when navigators nest: only the innermost background draws", () => {
    const view = renderWithTheme(
      <ScreenBackground>
        <ScreenBackground>
          <ScreenBackground>
            <Text>Tab</Text>
          </ScreenBackground>
        </ScreenBackground>
      </ScreenBackground>,
    );
    expect(view.getAllByTestId("screen-background")).toHaveLength(3);
    expect(glows(view)).toHaveLength(1);
    // The one glow belongs to the innermost background.
    const innermost = view.getAllByTestId("screen-background")[2]!;
    expect(
      innermost.findAll((n) => n.props.testID === "screen-glow").length,
    ).toBeGreaterThan(0);
  });

  it("gives the glow back to the outer background when the nested one goes", () => {
    function Toggle() {
      const [nested, setNested] = useState(true);
      return (
        <ScreenBackground>
          <Pressable testID="toggle" onPress={() => setNested(false)} />
          {nested ? (
            <ScreenBackground>
              <Text>Nested</Text>
            </ScreenBackground>
          ) : null}
        </ScreenBackground>
      );
    }
    const view = renderWithTheme(<Toggle />);
    expect(glows(view)).toHaveLength(1);
    fireEvent.press(view.getByTestId("toggle"));
    expect(view.queryByText("Nested")).toBeNull();
    expect(glows(view)).toHaveLength(1);
  });

  it("sibling screens (a stack's pushed pages) each draw their own", () => {
    const view = renderWithTheme(
      <ScreenBackground>
        <ScreenBackground>
          <Text>Below</Text>
        </ScreenBackground>
        <ScreenBackground>
          <Text>Top</Text>
        </ScreenBackground>
      </ScreenBackground>,
    );
    expect(glows(view)).toHaveLength(2);
  });
});

describe("screenBackgroundLayout", () => {
  it("wraps a navigator's screen in the shared background", () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    const layout = screenBackgroundLayout();
    const view = renderWithTheme(layout({ children: <Text>Clients</Text> }));
    expectOneVisibleGlow(view, "coach");
    expect(view.getByText("Clients")).toBeTruthy();
  });

  it("passes a fixed tone through", () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    const view = renderWithTheme(
      screenBackgroundLayout("athlete")({ children: <Text>Welcome</Text> }),
    );
    expectOneVisibleGlow(view, "athlete");
  });
});

describe("authScreenLayout ((auth) group)", () => {
  const screen = (name: string) =>
    authScreenLayout({
      route: { name },
      children: <Text>{name}</Text>,
    });

  it("keeps the signed-out screens cyan even if coach mode lingers", () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    for (const name of [
      "sign-in",
      "sign-up",
      "forgot-password",
      "set-new-password",
    ]) {
      const view = renderWithTheme(screen(name));
      expectOneVisibleGlow(view, "athlete");
      view.unmount();
    }
  });

  it("gives a signed-in coach the violet glow on subscription-selection and success", () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    for (const name of ["subscription-selection", "success"]) {
      const view = renderWithTheme(screen(name));
      expect(view.getByText(name)).toBeTruthy();
      expectOneVisibleGlow(view, "coach");
      view.unmount();
    }
  });

  it("keeps subscription-selection cyan for an athlete", () => {
    useUserMode.setState({ mode: "athlete" });
    expectOneVisibleGlow(
      renderWithTheme(screen("subscription-selection")),
      "athlete",
    );
  });
});

describe("opaqueScreenFills (test helper)", () => {
  it("finds a screen root that paints $bg over the glow", () => {
    const view = renderWithTheme(
      inScreenLayout(
        <TamaguiView flex={1} backgroundColor="$bg" testID="opaque-root" />,
      ),
    );
    expect(opaqueScreenFills(view).map((n) => n.props.testID)).toEqual([
      "opaque-root",
    ]);
  });
});
