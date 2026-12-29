import { Dimensions, StyleSheet, View } from "react-native";
import { Text } from "@tamagui/core";

import { fireEvent, renderWithTheme } from "../../../../__tests__/test-utils";
import { withPlatform } from "../../../../__tests__/platform-utils";
import { TabChromeContext, type TabChrome } from "@/ui/navigation/TabChrome";
import { color } from "@/ui/theme/tokens";
import { ScreenShell, type ScreenShellProps } from "../ScreenShell";

const chrome = (over: Partial<TabChrome> = {}): TabChrome => ({
  mode: "athlete",
  initials: "BE",
  unread: 0,
  messages: null,
  onOpenMenu: jest.fn(),
  onOpenNotifications: jest.fn(),
  ...over,
});

const flat = (n: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(n.props.style as never) ?? {}) as Record<string, unknown>;

const render = (props: ScreenShellProps, value = chrome()) =>
  renderWithTheme(
    <TabChromeContext.Provider value={value}>
      <ScreenShell testID="page" {...props}>
        <Text>body</Text>
      </ScreenShell>
    </TabChromeContext.Provider>,
  );

describe("ScreenShell · tab", () => {
  it.each([
    ["athlete", color.$primary],
    ["coach", color.$accentTrainer],
  ] as const)(
    "%s: avatar opens the menu, title, bell opens notifications",
    (mode, ring) => {
      const value = chrome({ mode, unread: 3 });
      const v = render({ template: "tab", title: "Train" }, value);
      expect(v.getByTestId("screen-shell-tab")).toBeTruthy();
      expect(v.getByRole("header", { name: "Train" })).toBeTruthy();
      expect(v.getByText("body")).toBeTruthy();
      expect(flat(v.getByTestId("header-avatar-ring")).borderTopColor).toBe(
        ring,
      );
      fireEvent.press(v.getByLabelText("Your menu"));
      expect(value.onOpenMenu).toHaveBeenCalledTimes(1);
      fireEvent.press(v.getByLabelText("Notifications, 3 new"));
      expect(value.onOpenNotifications).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["athlete", color.$primary],
    ["coach", color.$accentTrainer],
  ] as const)("%s: section tabs take the mode's colour", (mode, hex) => {
    const onChange = jest.fn();
    const v = render(
      {
        template: "tab",
        tabs: {
          tabs: [
            { id: "a", label: "Log", testID: "a" },
            { id: "b", label: "Plan", testID: "b" },
          ],
          value: "a",
          onChange,
        },
      },
      chrome({ mode }),
    );
    expect(flat(v.getByTestId("a-underline")).backgroundColor).toBe(hex);
    fireEvent.press(v.getByTestId("b"));
    expect(onChange).toHaveBeenCalledWith("b");
  });

  it("puts the tab's own icons before the bell, which has no count at zero", () => {
    const v = render({
      template: "tab",
      title: "Fuel",
      actions: <View testID="own" />,
    });
    const ids = v
      .getAllByTestId(/^(own|header-bell)$/)
      .map((n) => n.props.testID);
    expect(ids).toEqual(["own", "header-bell"]);
    expect(v.getByLabelText("Notifications")).toBeTruthy();
    expect(v.queryByTestId("header-bell-badge")).toBeNull();
  });

  it("clears the status bar, unless something above it already has", () => {
    expect(
      flat(render({ template: "tab", title: "A" }).getByTestId("page"))
        .paddingTop,
    ).toBe(44);
    expect(
      flat(
        render({ template: "tab", title: "A", topInset: false }).getByTestId(
          "page",
        ),
      ).paddingTop,
    ).toBe(0);
  });
});

describe("ScreenShell · pushed", () => {
  it("back, centred title, one action; no menu or bell", () => {
    const onBack = jest.fn();
    const v = render({
      template: "pushed",
      title: "Set targets",
      onBack,
      backLabel: "Back to Fuel",
      backTestID: "back",
      action: <View testID="action" />,
    });
    expect(v.getByRole("header", { name: "Set targets" })).toBeTruthy();
    expect(v.getByTestId("action")).toBeTruthy();
    expect(v.queryByTestId("header-avatar")).toBeNull();
    expect(v.queryByTestId("header-bell")).toBeNull();
    fireEvent.press(v.getByLabelText("Back to Fuel"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("has no back button on a page with nowhere to go, and can hold it while saving", () => {
    expect(
      render({ template: "pushed", title: "Done" }).queryByLabelText("Back"),
    ).toBeNull();
    const onBack = jest.fn();
    const v = render({
      template: "pushed",
      title: "Edit",
      onBack,
      backDisabled: true,
    });
    fireEvent.press(v.getByLabelText("Back"));
    expect(onBack).not.toHaveBeenCalled();
  });

  it("clears the home indicator only when asked", () => {
    const paddings = (props: Partial<ScreenShellProps>) =>
      render({ template: "pushed", title: "A", ...props } as ScreenShellProps)
        .getByTestId("page")
        .findAll((n) => typeof n.type === "string")
        .map((n) => flat(n).paddingBottom);
    expect(paddings({ bottomInset: true })).toContain(34);
    expect(paddings({})).not.toContain(34);
  });
});

describe("ScreenShell · a pushed page on a modal route", () => {
  const laidOut = (os: "ios" | "android", height: number) =>
    withPlatform({ OS: os }, () => {
      const v = render({ template: "pushed", title: "A", topInset: "card" });
      fireEvent(v.getByTestId("page"), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
      });
      return flat(v.getByTestId("page")).paddingTop;
    });
  const full = Dimensions.get("window").height;

  it("leaves a card alone on an iPhone: it's already below the status bar", () => {
    expect(laidOut("ios", full - 54)).toBe(0);
    // Exactly the room under the status bar still fits below it.
    expect(laidOut("ios", full - 44)).toBe(0);
  });

  it("clears the status bar when the iPhone opened it full screen", () => {
    expect(laidOut("ios", full)).toBe(44);
  });

  it("always clears it on Android, where every modal is full screen", () => {
    expect(laidOut("android", full - 54)).toBe(44);
  });
});

describe("ScreenShell · sheet", () => {
  it("closes with a cross", () => {
    const onClose = jest.fn();
    const v = render({ template: "sheet", title: "Recap", onClose });
    fireEvent.press(v.getByLabelText("Close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    // A full-screen modal sits under the status bar on both.
    ["ios", false, 44],
    ["android", false, 44],
    // A card is already below it on iOS, and full screen on Android.
    ["ios", true, 0],
    ["android", true, 44],
  ] as const)("on %s with card=%s pads the top by %s", (os, card, top) => {
    withPlatform({ OS: os }, () => {
      const v = render({
        template: "sheet",
        title: "Recap",
        card,
        onClose: jest.fn(),
      });
      expect(flat(v.getByTestId("page")).paddingTop).toBe(top);
    });
  });
});
