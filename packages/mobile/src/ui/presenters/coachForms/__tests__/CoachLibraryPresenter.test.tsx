import { fireEvent } from "@testing-library/react-native";
import {
  CoachLibraryPresenter,
  LIBRARY_SEARCH_PLACEHOLDER,
  LIBRARY_SEGMENT_LABELS,
  LIBRARY_SEGMENTS,
  type LibrarySegment,
} from "../CoachLibraryPresenter";
import { renderWithTheme } from "../../../../../__tests__/test-utils";

const render = (segment: LibrarySegment, query = "") => {
  const fns = {
    onSegment: jest.fn(),
    onNewForm: jest.fn(),
    onNewWorkout: jest.fn(),
    onNewProgramme: jest.fn(),
    onNewExercise: jest.fn(),
    onQuery: jest.fn(),
  };
  const view = renderWithTheme(
    <CoachLibraryPresenter segment={segment} query={query} {...fns}>
      {null}
    </CoachLibraryPresenter>,
  );
  return { view, ...fns };
};

const ALL_NEW = [
  "coach-library-new-form",
  "coach-library-new-workout",
  "coach-library-new-programme",
  "coach-library-new-exercise",
];

/** Only `id` of the header + buttons is on screen (or none). */
const onlyNew = (view: ReturnType<typeof render>["view"], id: string) => {
  for (const other of ALL_NEW) {
    if (other === id) expect(view.getByTestId(other)).toBeTruthy();
    else expect(view.queryByTestId(other)).toBeNull();
  }
};

describe("CoachLibraryPresenter header +", () => {
  it("is New workout on Workouts", () => {
    const { view, onNewWorkout, onNewForm } = render("workouts");
    const btn = view.getByTestId("coach-library-new-workout");
    expect(btn.props.accessibilityLabel).toBe("New workout");
    fireEvent.press(btn);
    expect(onNewWorkout).toHaveBeenCalled();
    expect(onNewForm).not.toHaveBeenCalled();
    onlyNew(view, "coach-library-new-workout");
  });

  it("is New form on Forms", () => {
    const forms = render("forms");
    fireEvent.press(forms.view.getByTestId("coach-library-new-form"));
    expect(forms.onNewForm).toHaveBeenCalled();
    onlyNew(forms.view, "coach-library-new-form");
  });

  it("is New programme on Programmes and New exercise on Exercises (PER-198)", () => {
    const programmes = render("programmes");
    const p = programmes.view.getByTestId("coach-library-new-programme");
    expect(p.props.accessibilityLabel).toBe("New programme");
    fireEvent.press(p);
    expect(programmes.onNewProgramme).toHaveBeenCalled();
    onlyNew(programmes.view, "coach-library-new-programme");

    const exercises = render("exercises");
    const e = exercises.view.getByTestId("coach-library-new-exercise");
    expect(e.props.accessibilityLabel).toBe("New exercise");
    fireEvent.press(e);
    expect(exercises.onNewExercise).toHaveBeenCalled();
    onlyNew(exercises.view, "coach-library-new-exercise");
  });

  it("has no + on Meals or Resources (their bodies carry their own actions)", () => {
    onlyNew(render("meals").view, "none");
    onlyNew(render("resources").view, "none");
  });
});

describe("CoachLibraryPresenter tabs and search (PER-198, C5c)", () => {
  it("shows one tab per segment, Exercises included, and no other switcher", () => {
    const { view, onSegment } = render("programmes");
    expect(
      view.getAllByRole("tab").map((t) => t.props.testID as string),
    ).toEqual(LIBRARY_SEGMENTS.map((s) => `coach-library-segment-${s}`));
    expect(LIBRARY_SEGMENTS).toContain("exercises");
    expect(LIBRARY_SEGMENT_LABELS.exercises).toBe("Exercises");
    // The old hub's Programmes / Workouts / Exercises control is gone.
    expect(view.queryByTestId("coach-library-segment")).toBeNull();
    expect(view.queryByTestId("coach-library-hub")).toBeNull();
    fireEvent.press(view.getByTestId("coach-library-segment-exercises"));
    expect(onSegment).toHaveBeenCalledWith("exercises");
  });

  it("has C5c's search field, and typing reports the query", () => {
    const { view, onQuery } = render("forms", "upp");
    const field = view.getByTestId("coach-library-search");
    expect(field.props.placeholder).toBe(LIBRARY_SEARCH_PLACEHOLDER);
    expect(LIBRARY_SEARCH_PLACEHOLDER).toBe(
      "Search programmes, workouts, forms…",
    );
    expect(field.props.value).toBe("upp");
    fireEvent.changeText(field, "upper");
    expect(onQuery).toHaveBeenCalledWith("upper");
  });
});
