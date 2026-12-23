import { fireEvent } from "@testing-library/react-native";
import React from "react";
import { RefreshControl } from "react-native";

import type { Workout } from "@/domain/models/workout";
import { workoutLine } from "@/domain/services/workoutLibrary.service";
import { WorkoutsListPresenter } from "../WorkoutsListPresenter";
import { renderWithTheme as render } from "../../../../__tests__/test-utils";

const buildWorkout = (overrides: Partial<Workout> = {}): Workout => ({
  id: "wo-1",
  name: "Push Day",
  description: null,
  createdBy: "test-user",
  visibility: "private",
  estimatedDurationMinutes: 45,
  showInOwnerLibrary: overrides.showInOwnerLibrary ?? true,
  exercises: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

const items = (list: Workout[]) =>
  list.map((workout) => ({ workout, detail: workoutLine(workout) }));

const baseProps = {
  isInitialLoading: false,
  error: null,
  isRefreshing: false,
  assigned: items([]),
  mine: items([]),
  templates: items([]),
  userWorkoutLimit: undefined,
  isAtLimit: false,
  currentUserId: "test-user",
  onStartEmpty: jest.fn(),
  onLogPast: jest.fn(),
  onCreate: jest.fn(),
  onUpgrade: jest.fn(),
  onOpen: jest.fn(),
  onStart: jest.fn(),
  onLongPress: jest.fn(),
  onRetry: jest.fn(),
  onRefresh: jest.fn(),
};

describe("WorkoutsListPresenter", () => {
  it("renders the loading splash on initial cold start", () => {
    const { getByText } = render(
      <WorkoutsListPresenter {...baseProps} isInitialLoading />,
    );
    expect(getByText("Loading workouts...")).toBeTruthy();
  });

  it("renders a blocking ErrorState when refresh fails with empty cache", () => {
    const { getByText } = render(
      <WorkoutsListPresenter
        {...baseProps}
        error={{ kind: "api", code: "network", message: "Lost connection" }}
      />,
    );
    expect(getByText("Failed to load workouts")).toBeTruthy();
    expect(getByText("Lost connection")).toBeTruthy();
  });

  it("renders the cached list (not the error wall) when an error arrives with cached data", () => {
    const { getByText, queryByText } = render(
      <WorkoutsListPresenter
        {...baseProps}
        error={{ kind: "api", code: "network", message: "Lost connection" }}
        mine={items([buildWorkout({ id: "wo-1", name: "Cached Push" })])}
      />,
    );
    expect(getByText("Cached Push")).toBeTruthy();
    expect(queryByText("Failed to load workouts")).toBeNull();
  });

  it("renders the empty My Workouts state with no Create CTA inside it", () => {
    const { getByText, queryByText, getByTestId } = render(
      <WorkoutsListPresenter {...baseProps} />,
    );
    expect(getByText("My workouts 0")).toBeTruthy();
    expect(getByText("No workouts yet")).toBeTruthy();
    // The only Create path is in the heading — the empty state has no button.
    expect(getByTestId("create-workout-cta")).toBeTruthy();
    // No Browse Exercises button (prototype has none) + no Templates section.
    expect(queryByText("Browse Exercises")).toBeNull();
    expect(queryByText(/^Templates/)).toBeNull();
  });

  it("shows Assigned, My workouts and Templates, shortened until Show all", () => {
    const named = (prefix: string, n: number, createdBy: string) =>
      items(
        Array.from({ length: n }, (_, i) =>
          buildWorkout({
            id: `${prefix}${i + 1}`,
            name: `${prefix} ${i + 1}`,
            createdBy,
          }),
        ),
      );
    const { getByText, queryByText, getByTestId, queryByTestId } = render(
      <WorkoutsListPresenter
        {...baseProps}
        assigned={named("Coach", 4, "t1")}
        assignedFrom="from Jordan"
        mine={named("Own", 7, "test-user")}
        templates={named("Template", 2, "system")}
      />,
    );
    expect(getByText("Assigned from Jordan · 4")).toBeTruthy();
    expect(getByText("My workouts 7")).toBeTruthy();
    expect(getByText("Templates 2")).toBeTruthy();
    expect(getByText("Coach 2")).toBeTruthy();
    expect(queryByText("Coach 3")).toBeNull();
    expect(queryByText("Own 3")).toBeNull();
    expect(queryByText("Template 2")).toBeNull();

    fireEvent.press(getByText("Show all 4 assigned"));
    expect(getByText("Coach 4")).toBeTruthy();
    expect(queryByTestId("workouts-assigned-all")).toBeNull();
    // The other sections stay short.
    expect(queryByText("Own 3")).toBeNull();
    fireEvent.press(getByText("Show all 7 workouts"));
    expect(getByText("Own 7")).toBeTruthy();
    fireEvent.press(getByTestId("workouts-templates-all"));
    expect(getByText("Template 2")).toBeTruthy();
  });

  it("offers no Show all when everything already shows, and only a count without one coach", () => {
    const { getByText, queryByText } = render(
      <WorkoutsListPresenter
        {...baseProps}
        assigned={items([buildWorkout({ createdBy: "t1" })])}
      />,
    );
    expect(getByText("Assigned 1")).toBeTruthy();
    expect(queryByText(/^Show all/)).toBeNull();
  });

  it("starts an empty workout and opens Log past workout from the top", () => {
    const onStartEmpty = jest.fn();
    const onLogPast = jest.fn();
    const { getByLabelText, getByTestId } = render(
      <WorkoutsListPresenter
        {...baseProps}
        onStartEmpty={onStartEmpty}
        onLogPast={onLogPast}
      />,
    );
    fireEvent.press(getByLabelText("Start an empty workout"));
    expect(onStartEmpty).toHaveBeenCalledTimes(1);
    fireEvent.press(getByTestId("log-past-workout-cta"));
    expect(onLogPast).toHaveBeenCalledTimes(1);
  });

  it("renders the WorkoutLimitIndicator when isAtLimit is true", () => {
    const { getByText } = render(
      <WorkoutsListPresenter {...baseProps} userWorkoutLimit={3} isAtLimit />,
    );
    expect(getByText("Workout Limit Reached")).toBeTruthy();
  });

  it("fires onCreate from Create in the heading", () => {
    const onCreate = jest.fn();
    const { getByTestId } = render(
      <WorkoutsListPresenter {...baseProps} onCreate={onCreate} />,
    );
    fireEvent.press(getByTestId("create-workout-cta"));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it("disables Create at the cap (isAtLimit) and does not fire onCreate", () => {
    const onCreate = jest.fn();
    const { getByTestId } = render(
      <WorkoutsListPresenter
        {...baseProps}
        userWorkoutLimit={3}
        isAtLimit
        onCreate={onCreate}
      />,
    );
    const cta = getByTestId("create-workout-cta");
    expect(cta.props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(cta);
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("fires onUpgrade from the limit indicator", () => {
    const onUpgrade = jest.fn();
    const { getByText } = render(
      <WorkoutsListPresenter
        {...baseProps}
        userWorkoutLimit={3}
        isAtLimit
        onUpgrade={onUpgrade}
      />,
    );
    fireEvent.press(getByText("Upgrade Now"));
    expect(onUpgrade).toHaveBeenCalledTimes(1);
  });

  it("opens a saved workout on row press and starts it from the Play button", () => {
    const onOpen = jest.fn();
    const onStart = jest.fn();
    const { getByTestId, getByLabelText } = render(
      <WorkoutsListPresenter
        {...baseProps}
        mine={items([buildWorkout({ id: "wo-7", name: "Upper Body" })])}
        onOpen={onOpen}
        onStart={onStart}
      />,
    );
    fireEvent.press(getByTestId("workout-row-wo-7"));
    expect(onOpen).toHaveBeenCalledWith("wo-7");
    fireEvent.press(getByLabelText("Start Upper Body"));
    expect(onStart).toHaveBeenCalledWith("wo-7");
  });

  it("opens a template on press and starts it from Play", () => {
    const onOpen = jest.fn();
    const onStart = jest.fn();
    const { getByTestId, getByLabelText } = render(
      <WorkoutsListPresenter
        {...baseProps}
        templates={items([
          buildWorkout({ id: "tpl-1", name: "PPL Push", createdBy: "system" }),
        ])}
        onOpen={onOpen}
        onStart={onStart}
      />,
    );
    fireEvent.press(getByTestId("workout-row-tpl-1"));
    expect(onOpen).toHaveBeenCalledWith("tpl-1");
    fireEvent.press(getByLabelText("Start PPL Push"));
    expect(onStart).toHaveBeenCalledWith("tpl-1");
  });

  it("wires long-press only on saved rows the current user owns", () => {
    const onLongPress = jest.fn();
    const { getByTestId } = render(
      <WorkoutsListPresenter
        {...baseProps}
        currentUserId="test-user"
        mine={items([buildWorkout({ id: "wo-mine", createdBy: "test-user" })])}
        assigned={items([buildWorkout({ id: "wo-coach", createdBy: "t1" })])}
        onLongPress={onLongPress}
      />,
    );
    fireEvent(getByTestId("workout-row-wo-coach"), "longPress");
    fireEvent(getByTestId("workout-row-wo-mine"), "longPress");
    // fireEvent climbs to the presenter's own prop when a row has no handler,
    // so go by the workout each call names.
    const asked = onLongPress.mock.calls.map(([w]) => w?.id).filter(Boolean);
    expect(asked).toEqual(["wo-mine"]);
  });

  it("invokes onRefresh from the RefreshControl", () => {
    const onRefresh = jest.fn();
    const { UNSAFE_getByType } = render(
      <WorkoutsListPresenter {...baseProps} onRefresh={onRefresh} />,
    );
    fireEvent(UNSAFE_getByType(RefreshControl), "refresh");
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});
