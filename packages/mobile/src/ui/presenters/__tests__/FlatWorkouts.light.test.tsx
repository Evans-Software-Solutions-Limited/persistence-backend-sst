import { act, fireEvent } from "@testing-library/react-native";
import React from "react";
import { Dimensions, StyleSheet } from "react-native";

import { lightColours } from "@/ui/theme/colours";
import {
  LoggingForClient,
  workoutScenes,
} from "../../../../tools/screens/scenes/workouts";
import { reorderableTestApi } from "../../../../__tests__/reorderable-test-api";
import { darkColoursIn, renderInLight } from "../../../../__tests__/test-utils";

/**
 * The flat workout screens in light (PER-261, canvas FW1 to FW4).
 *
 * The shared parts below follow light in the app frame's pull request (#798).
 * They're left out here so that this checks these screens' own colours. Take
 * the mocks away once that's in main.
 */
jest.mock("@/ui/components/foundation/RepRange", () => ({
  RepRange: () => null,
}));
jest.mock("@/ui/components/foundation/IconBtn", () => ({
  IconBtn: () => null,
}));
jest.mock("@/ui/components/foundation/Pill", () => ({ Pill: () => null }));
jest.mock("@/ui/components/foundation/Field", () => ({
  Field: (p: { children: unknown }) => p.children,
}));
jest.mock("@/ui/components/DatePickerField", () => ({
  DatePickerField: () => null,
}));
jest.mock("@/ui/components/workouts/ReorderControls", () => {
  const { Text } = jest.requireActual("react-native");
  const { createElement } = jest.requireActual("react");
  return {
    ReorderModeBar: () => null,
    ReorderButton: (p: { onPress(): void }) =>
      createElement(Text, { onPress: p.onPress, testID: "reorder-exercises" }),
  };
});
jest.mock("expo-router", () => ({
  __esModule: true,
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));

const before = Dimensions.get("window");
beforeEach(() =>
  act(() => Dimensions.set({ window: { ...before, fontScale: 1 } })),
);
afterEach(() => act(() => Dimensions.set({ window: before })));

it.each(Object.keys(workoutScenes).filter((n) => n !== "logging-for-client"))(
  "%s draws no dark-only colour",
  (name) => {
    const view = renderInLight(workoutScenes[name]!.render());
    expect(view.toJSON()).not.toBeNull();
    expect(darkColoursIn(view)).toEqual([]);
  },
);

it("a coach can see the library switch while it's off", () => {
  const view = renderInLight(workoutScenes["workout-editor-coach"]!.render());
  const track = view.getByTestId("show-in-owner-library-toggle");
  expect(track.props.value).toBe(false);
  expect(JSON.stringify(track.props)).toContain(lightColours.$controlLine);
});

it("says why a superset's rest is fixed in words dark enough to read", () => {
  const view = renderInLight(workoutScenes["workout-editor-error"]!.render());
  expect(
    StyleSheet.flatten(view.getByText("Inherited from superset").props.style)
      .color,
  ).toBe(lightColours.$text3);
});

/** The rest of the logging screen is another area's to convert. */
it("the coach's details box follows light", () => {
  const view = renderInLight(<LoggingForClient />);
  const styleOf = (id: string) =>
    StyleSheet.flatten(view.getByTestId(id).props.style);
  expect(styleOf("session-activity-meta").borderBottomColor).toBe(
    lightColours.$border2,
  );
  for (const id of ["session-location", "retrospective-workout-duration"])
    expect(styleOf(id)).toMatchObject({
      color: lightColours.$text,
      backgroundColor: lightColours.$surface2,
      borderColor: lightColours.$border,
    });
  expect(view.getByTestId("session-location").props.placeholderTextColor).toBe(
    lightColours.$text3,
  );
  expect(styleOf("session-environment-outdoor")).toMatchObject({
    borderColor: lightColours.$primaryLine,
    backgroundColor: lightColours.$primaryDim,
  });
  expect(styleOf("session-environment-indoor").backgroundColor).toBe(
    lightColours.$surface2,
  );
});

it("a lifted row is a white card in light, and what covers it is the page", () => {
  const view = renderInLight(<LoggingForClient />);
  fireEvent.press(view.getByTestId("reorder-exercises"));
  const row = () =>
    StyleSheet.flatten(
      view.getAllByTestId("compact-reorder-row")[0]!.props.style,
    );
  const id = reorderableTestApi.rows()[0]!;
  reorderableTestApi.dragStart(id);
  expect(row()).toMatchObject({
    backgroundColor: "#FFFFFF",
    shadowColor: lightColours.$shadow,
  });
  expect(row().shadowOpacity).toBeCloseTo(0.156);
  reorderableTestApi.drop(id, 0);
  expect(
    StyleSheet.flatten(
      view.getByTestId("compact-reorder-row-cover").props.style,
    ).backgroundColor,
  ).toBe(lightColours.$bg);
});
