import { StyleSheet, View, type ViewStyle } from "react-native";
import { act, within } from "@testing-library/react-native";
import { Text } from "@tamagui/core";

import {
  fireEvent,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { IconBell } from "../../icons";
import { color } from "@/ui/theme/tokens";
import {
  HeaderAvatar,
  HeaderBackButton,
  HeaderBar,
  HeaderIconButton,
  HeaderTabs,
  SubTabs,
  HeaderTabStrip,
  HeaderTextButton,
  HEADER_HEIGHT,
} from "../HeaderBar";

const flat = (n: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(n.props.style as ViewStyle) ?? {}) as Record<
    string,
    unknown
  >;

const TABS = [
  { id: "log", label: "Log", testID: "t-log" },
  { id: "plan", label: "Plan", testID: "t-plan" },
];

describe("HeaderBar · pushed page", () => {
  it("is one 52pt row: leading, a centred title that is a heading, trailing", () => {
    const v = renderWithTheme(
      <HeaderBar
        title="Workout"
        testID="hb"
        leading={<View testID="lead" />}
        trailing={<View testID="trail" />}
      />,
    );
    expect(flat(v.getByTestId("hb")).height).toBe(HEADER_HEIGHT);
    expect(HEADER_HEIGHT).toBe(52);
    expect(v.getByRole("header", { name: "Workout" })).toBeTruthy();
    expect(v.getByTestId("lead")).toBeTruthy();
    expect(v.getByTestId("trail")).toBeTruthy();
  });

  it("keeps a long title centred and clear of a wide action", () => {
    const v = renderWithTheme(
      <HeaderBar
        title="A very long workout name"
        testID="hb"
        trailing={<View testID="trail" />}
      />,
    );
    const titleBox = () =>
      flat(
        v
          .getByTestId("hb")
          .findAll(
            (n) =>
              typeof n.type === "string" && flat(n).position === "absolute",
          )[0]!,
      );
    const before = titleBox();
    expect(before.left).toBe(before.right);
    fireEvent(v.getByTestId("trail").parent!, "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 120.4, height: 44 } },
    });
    // The same room comes off both sides, so the title stays centred.
    expect(titleBox().right).toBe(137);
    expect(titleBox().left).toBe(137);
  });

  it("takes a control as its title, and it can be pressed", () => {
    const onPress = jest.fn();
    const v = renderWithTheme(
      <HeaderBar
        title={
          <Text onPress={onPress} testID="picker">
            Lunch
          </Text>
        }
      />,
    );
    fireEvent.press(v.getByTestId("picker"));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(v.queryByRole("header")).toBeNull();
  });

  it("renders with no title (slots-only header)", () => {
    const v = renderWithTheme(
      <HeaderBar testID="hb" leading={<View testID="lead" />} />,
    );
    expect(v.getByTestId("lead")).toBeTruthy();
    expect(v.queryByRole("header")).toBeNull();
  });
});

describe("HeaderBar · tab root", () => {
  it("puts the title beside the avatar", () => {
    const v = renderWithTheme(
      <HeaderBar variant="tab" title="Train" testID="hb" />,
    );
    expect(flat(v.getByTestId("hb")).height).toBe(HEADER_HEIGHT);
    expect(v.getByRole("header", { name: "Train" })).toBeTruthy();
  });

  it("shows section tabs in place of the title", () => {
    const onChange = jest.fn();
    const v = renderWithTheme(
      <HeaderBar variant="tab" tabs={{ tabs: TABS, value: "log", onChange }} />,
    );
    expect(v.queryByRole("header")).toBeNull();
    fireEvent.press(v.getByTestId("t-plan"));
    expect(onChange).toHaveBeenCalledWith("plan");
  });
});

describe("HeaderBar · onboarding (large)", () => {
  it("renders eyebrow, title and sub, once", () => {
    const v = renderWithTheme(
      <HeaderBar large eyebrow="STEP 2" title="Targets" sub="Set your day" />,
    );
    expect(v.getByText("STEP 2")).toBeTruthy();
    expect(v.getAllByText("Targets")).toHaveLength(1);
    expect(v.getByText("Set your day")).toBeTruthy();
  });

  it("renders without an eyebrow or sub", () => {
    const v = renderWithTheme(<HeaderBar large title="You" />);
    expect(v.getByText("You")).toBeTruthy();
  });
});

describe("HeaderTabs", () => {
  it.each([
    ["primary", color.$primary],
    ["trainer", color.$accentTrainer],
  ] as const)(
    "%s: only the open tab is selected and underlined",
    (accent, hex) => {
      const v = renderWithTheme(
        <HeaderTabs
          tabs={TABS}
          value="log"
          onChange={jest.fn()}
          accent={accent}
        />,
      );
      expect(v.getByRole("tab", { name: "Log", selected: true })).toBeTruthy();
      expect(
        v.getByRole("tab", { name: "Plan", selected: false }),
      ).toBeTruthy();
      expect(flat(v.getByTestId("t-log-underline")).backgroundColor).toBe(hex);
      expect(v.queryByTestId("t-plan-underline")).toBeNull();
    },
  );

  it("a tab's count shows beside it and is read out; zero shows nothing", () => {
    const { getByTestId, queryByTestId, getByLabelText } = renderWithTheme(
      <HeaderTabs
        tabs={[
          {
            id: "a",
            label: "Plan",
            badge: { count: 2, label: "2 unread" },
            testID: "plan",
          },
          {
            id: "b",
            label: "Together",
            badge: { count: 0, label: "0 waiting" },
            testID: "together",
          },
          { id: "c", label: "More", badge: { count: 5, label: "5 new" } },
        ]}
        value="b"
        onChange={jest.fn()}
      />,
    );
    expect(getByLabelText("Plan, 2 unread")).toBeTruthy();
    expect(within(getByTestId("plan-badge")).getByText("2")).toBeTruthy();
    expect(getByLabelText("Together")).toBeTruthy();
    expect(queryByTestId("together-badge")).toBeNull();
    expect(getByLabelText("More, 5 new")).toBeTruthy();
  });

  it("SubTabs: a second level that says which is open", () => {
    const onChange = jest.fn();
    const { getByLabelText, getAllByRole } = renderWithTheme(
      <SubTabs
        tabs={[
          { id: "a", label: "Workouts" },
          { id: "b", label: "Gyms" },
        ]}
        value="a"
        onChange={onChange}
        accessibilityLabel="Library"
      />,
    );
    expect(getByLabelText("Library")).toBeTruthy();
    expect(
      getAllByRole("tab").map((t) => t.props.accessibilityState.selected),
    ).toEqual([true, false]);
    fireEvent.press(getByLabelText("Gyms"));
    expect(onChange).toHaveBeenCalledWith("b");
  });

  it("works without testIDs", () => {
    const onChange = jest.fn();
    const v = renderWithTheme(
      <HeaderTabs
        tabs={[{ id: "a", label: "A" }]}
        value="a"
        onChange={onChange}
      />,
    );
    fireEvent.press(v.getByRole("tab", { name: "A" }));
    expect(onChange).toHaveBeenCalledWith("a");
  });

  it("the strip under a header scrolls sideways", () => {
    const v = renderWithTheme(
      <HeaderTabStrip
        tabs={TABS}
        value="plan"
        onChange={jest.fn()}
        testID="lib"
      />,
    );
    expect(v.getByTestId("lib-strip")).toBeTruthy();
    expect(v.getByRole("tab", { name: "Plan", selected: true })).toBeTruthy();
    const plain = renderWithTheme(
      <HeaderTabStrip tabs={TABS} value="plan" onChange={jest.fn()} />,
    );
    expect(plain.queryByTestId("lib-strip")).toBeNull();
  });
});

describe("header buttons", () => {
  it.each([
    ["primary", color.$primary],
    ["trainer", color.$accentTrainer],
  ] as const)("avatar: %s ring, opens the menu", (accent, hex) => {
    const onPress = jest.fn();
    const v = renderWithTheme(
      <HeaderAvatar
        initials="BE"
        accent={accent}
        onPress={onPress}
        testID="av"
      />,
    );
    expect(v.getByText("BE")).toBeTruthy();
    expect(flat(v.getByTestId("av-ring")).borderTopColor).toBe(hex);
    fireEvent.press(v.getByLabelText("Your menu"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("icon button: badge hidden at zero, capped at 99+", () => {
    const button = (badge?: number) => (
      <HeaderIconButton
        icon={IconBell}
        label="Notifications"
        onPress={jest.fn()}
        badge={badge}
        testID="bell"
      />
    );
    const v = renderWithTheme(button());
    expect(v.queryByTestId("bell-badge")).toBeNull();
    v.rerender(button(7));
    expect(v.getByText("7")).toBeTruthy();
    v.rerender(button(120));
    expect(v.getByText("99+")).toBeTruthy();
  });

  it("a disabled icon or text button can't be pressed", () => {
    const onPress = jest.fn();
    const v = renderWithTheme(
      <>
        <HeaderIconButton
          icon={IconBell}
          label="Invite"
          onPress={onPress}
          disabled
        />
        <HeaderTextButton label="Save" onPress={onPress} disabled />
      </>,
    );
    fireEvent.press(v.getByLabelText("Invite"));
    fireEvent.press(v.getByText("Save"));
    expect(onPress).not.toHaveBeenCalled();
  });

  it.each([
    ["primary", color.$primary],
    ["trainer", color.$accentTrainer],
    ["quiet", color.$text2],
  ] as const)("text button: %s colour, 44pt tall", (tone, hex) => {
    const onPress = jest.fn();
    const v = renderWithTheme(
      <HeaderTextButton
        label="Done"
        tone={tone}
        onPress={onPress}
        testID="done"
      />,
    );
    expect(flat(v.getByText("Done")).color).toBe(hex);
    expect(flat(v.getByTestId("done")).minHeight).toBe(44);
    fireEvent.press(v.getByTestId("done"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it.each(["back", "close", "minimise"] as const)(
    "%s button: says Back unless told otherwise",
    (kind) => {
      const onPress = jest.fn();
      const v = renderWithTheme(
        <>
          <HeaderBackButton kind={kind} onPress={onPress} />
          <HeaderBackButton
            kind={kind}
            label="Leave"
            onPress={onPress}
            disabled
          />
        </>,
      );
      fireEvent.press(v.getByLabelText("Back"));
      fireEvent.press(v.getByLabelText("Leave"));
      expect(onPress).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    [
      "avatar",
      <HeaderAvatar key="a" initials="BE" onPress={jest.fn()} testID="b" />,
    ],
    [
      "icon",
      <HeaderIconButton
        key="i"
        icon={IconBell}
        label="Bell"
        onPress={jest.fn()}
        testID="b"
      />,
    ],
    ["back", <HeaderBackButton key="k" onPress={jest.fn()} testID="b" />],
    [
      "text",
      <HeaderTextButton key="t" label="Save" onPress={jest.fn()} testID="b" />,
    ],
  ])("%s button dims while it's held", (_name, button) => {
    jest.useFakeTimers();
    try {
      const v = renderWithTheme(button);
      expect(flat(v.getByTestId("b")).opacity).toBe(1);
      fireEvent(v.getByTestId("b"), "responderGrant", {
        nativeEvent: {},
        persist: () => {},
        currentTarget: { measure: () => {} },
      });
      act(() => {
        jest.advanceTimersByTime(200);
      });
      expect(flat(v.getByTestId("b")).opacity).toBe(0.7);
    } finally {
      jest.useRealTimers();
    }
  });
});
