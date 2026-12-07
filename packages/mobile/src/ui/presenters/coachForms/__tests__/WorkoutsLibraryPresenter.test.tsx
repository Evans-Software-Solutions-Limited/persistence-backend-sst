import { fireEvent } from "@testing-library/react-native";
import type { Workout } from "@/domain/models/workout";
import {
  WorkoutsLibraryPresenter,
  type WorkoutsLibraryPresenterProps,
} from "../WorkoutsLibraryPresenter";
import { renderWithTheme } from "../../../../../__tests__/test-utils";

const workout = (id: string, name: string, over: Partial<Workout> = {}) =>
  ({
    id,
    name,
    description: null,
    createdBy: "coach",
    visibility: "private",
    estimatedDurationMinutes: 60,
    showInOwnerLibrary: true,
    exercises: [
      {
        id: `${id}-e1`,
        exerciseId: "bench",
        sortOrder: 0,
        supersetGroup: null,
        targetSets: 4,
        targetRepsMin: 6,
        targetRepsMax: 8,
        targetDurationSeconds: null,
        restSeconds: null,
        notes: null,
        exercise: null,
      },
    ],
    createdAt: "2026-10-20T00:00:00Z",
    updatedAt: "2026-10-20T00:00:00Z",
    ...over,
  }) as Workout;

function setup(over: Partial<WorkoutsLibraryPresenterProps> = {}) {
  const props: WorkoutsLibraryPresenterProps = {
    workouts: [],
    isLoading: false,
    isRefreshing: false,
    error: null,
    hasCache: false,
    offline: false,
    onRefresh: jest.fn(),
    onOpen: jest.fn(),
    onCreate: jest.fn(),
    ...over,
  };
  return {
    props,
    view: renderWithTheme(<WorkoutsLibraryPresenter {...props} />),
  };
}

describe("WorkoutsLibraryPresenter (PER-215, canvas C5c row)", () => {
  it("lists each workout as a C5c row: violet icon, name, facts line, chevron", () => {
    const { props, view } = setup({
      workouts: [
        workout("w1", "Upper A"),
        workout("w2", "Mobility reset", { showInOwnerLibrary: false }),
      ],
    });
    expect(view.getByText("Upper A")).toBeTruthy();
    expect(view.getByText("1 exercise · 4 sets")).toBeTruthy();
    expect(
      view.getByText("1 exercise · 4 sets · Hidden from my workouts"),
    ).toBeTruthy();
    const row = view.getByTestId("workouts-row-w1");
    expect(row.props.accessibilityLabel).toBe("Upper A, 1 exercise · 4 sets");
    fireEvent.press(row);
    expect(props.onOpen).toHaveBeenCalledWith("w1");
    expect(view.queryByTestId("workouts-library-empty")).toBeNull();
    expect(view.queryByTestId("workouts-library-offline")).toBeNull();
  });

  it("shows the loader only while nothing is cached", () => {
    expect(
      setup({ isLoading: true }).view.getByTestId("workouts-library-loader"),
    ).toBeTruthy();
    const cached = setup({
      isLoading: true,
      workouts: [workout("w1", "Upper A")],
    }).view;
    expect(cached.queryByTestId("workouts-library-loader")).toBeNull();
    expect(cached.getByText("Upper A")).toBeTruthy();
  });

  it("none yet: says so and offers Create workout", () => {
    const { props, view } = setup();
    expect(view.getByText("No workouts yet")).toBeTruthy();
    expect(
      view.getByText(
        "Build a workout to assign to your clients or keep for yourself.",
      ),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId("workouts-library-empty-action"));
    expect(props.onCreate).toHaveBeenCalled();
  });

  it("an empty cache with a failed refresh is still None yet, not Couldn't load", () => {
    const { view } = setup({ error: "Network down", hasCache: true });
    expect(view.getByText("No workouts yet")).toBeTruthy();
    expect(view.queryByTestId("workouts-library-error")).toBeNull();
  });

  it("nothing cached and the read failed: Couldn't load, Try again refreshes", () => {
    const { props, view } = setup({ error: "Network down" });
    expect(view.getByText("Couldn't load your workouts.")).toBeTruthy();
    expect(view.queryByText("No workouts yet")).toBeNull();
    fireEvent.press(view.getByTestId("workouts-library-error-action"));
    expect(props.onRefresh).toHaveBeenCalled();
  });

  it("a failed refresh keeps the cached list; offline shows the note", () => {
    const { view } = setup({
      error: "Network down",
      offline: true,
      workouts: [workout("w1", "Upper A")],
    });
    expect(view.getByText("Upper A")).toBeTruthy();
    expect(view.queryByTestId("workouts-library-error")).toBeNull();
    expect(view.getByTestId("workouts-library-offline")).toBeTruthy();
  });
});
