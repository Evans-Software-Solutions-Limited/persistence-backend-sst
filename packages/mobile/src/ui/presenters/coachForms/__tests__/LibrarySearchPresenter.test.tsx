import { fireEvent } from "@testing-library/react-native";
import type { CoachForm } from "@/domain/models/coachForms";
import type { CoachResource } from "@/domain/models/coachResources";
import type { ProgramSummary } from "@/domain/models/program";
import type { Workout } from "@/domain/models/workout";
import type { LibrarySearchResults } from "@/domain/services/coachLibrarySearch.service";
import {
  LibrarySearchPresenter,
  type LibrarySearchPresenterProps,
} from "../LibrarySearchPresenter";
import { renderWithTheme } from "../../../../../__tests__/test-utils";

const programme: ProgramSummary = {
  id: "p1",
  name: "Lean bulk · Upper / Lower",
  description: null,
  durationWeeks: 12,
  daysPerWeek: 4,
  workoutCount: 8,
  activeClientCount: 5,
  createdAt: null,
  updatedAt: null,
};
const workout = {
  id: "w1",
  name: "Upper A",
  showInOwnerLibrary: true,
  exercises: [],
} as unknown as Workout;
const form = {
  id: "f1",
  title: "Upper body check",
  archivedAt: null,
  version: null,
} as unknown as CoachForm;
const resource: CoachResource = {
  id: "r1",
  kind: "link",
  title: "Upper body warm-up",
  url: "https://videos.example/warmup",
  mediaId: null,
  mime: null,
  bytes: null,
  revision: 1,
  archivedAt: null,
  createdAt: "x",
  updatedAt: "x",
};

const results = (
  over: Partial<LibrarySearchResults> = {},
): LibrarySearchResults => {
  const r = {
    programmes: [programme],
    workouts: [workout],
    forms: [form],
    resources: [resource],
    ...over,
  };
  return {
    ...r,
    total:
      r.programmes.length +
      r.workouts.length +
      r.forms.length +
      r.resources.length,
  };
};

const render = (over: Partial<LibrarySearchPresenterProps> = {}) => {
  const props: LibrarySearchPresenterProps = {
    query: "upper",
    results: results(),
    offline: false,
    onOpenProgramme: jest.fn(),
    onOpenWorkout: jest.fn(),
    onOpenForm: jest.fn(),
    onOpenResource: jest.fn(),
    ...over,
  };
  return {
    view: renderWithTheme(<LibrarySearchPresenter {...props} />),
    props,
  };
};

describe("LibrarySearchPresenter (PER-198)", () => {
  it("shows a section per type with C5c rows, and each row opens its item", () => {
    const { view, props } = render();
    expect(view.getByText("Programmes · 1")).toBeTruthy();
    expect(view.getByText("Workouts · 1")).toBeTruthy();
    expect(view.getByText("Forms · 1")).toBeTruthy();
    expect(view.getByText("Resources · 1")).toBeTruthy();
    expect(view.getByText("12 wk · 4 d · 5 using it")).toBeTruthy();
    expect(view.getByText("0 exercises")).toBeTruthy();
    expect(view.getByText("0 questions")).toBeTruthy();
    expect(view.getByText("Link · videos.example")).toBeTruthy();
    expect(view.queryByTestId("library-search-empty")).toBeNull();

    fireEvent.press(view.getByTestId("library-search-programme-p1"));
    expect(props.onOpenProgramme).toHaveBeenCalledWith("p1");
    fireEvent.press(view.getByTestId("library-search-workout-w1"));
    expect(props.onOpenWorkout).toHaveBeenCalledWith("w1");
    fireEvent.press(view.getByTestId("library-search-form-f1"));
    expect(props.onOpenForm).toHaveBeenCalledWith("f1");
    fireEvent.press(view.getByTestId("library-search-resource-r1"));
    expect(props.onOpenResource).toHaveBeenCalledWith("Upper body warm-up");
  });

  it("leaves out the sections with no match", () => {
    const { view } = render({
      results: results({ programmes: [], workouts: [], resources: [] }),
    });
    expect(view.getByTestId("library-search-section-forms")).toBeTruthy();
    expect(view.queryByTestId("library-search-section-programmes")).toBeNull();
    expect(view.queryByTestId("library-search-section-workouts")).toBeNull();
    expect(view.queryByTestId("library-search-section-resources")).toBeNull();
  });

  it("says when nothing matches, quoting the trimmed query", () => {
    const { view } = render({
      query: "  zzz ",
      results: results({
        programmes: [],
        workouts: [],
        forms: [],
        resources: [],
      }),
    });
    expect(view.getByTestId("library-search-empty")).toBeTruthy();
    expect(view.getByText("No matches for “zzz”")).toBeTruthy();
    expect(view.queryByTestId("library-search-section-forms")).toBeNull();
  });

  it("shows the offline note when offline", () => {
    expect(
      render({ offline: true }).view.getByTestId("library-search-offline"),
    ).toBeTruthy();
    expect(render().view.queryByTestId("library-search-offline")).toBeNull();
  });
});
