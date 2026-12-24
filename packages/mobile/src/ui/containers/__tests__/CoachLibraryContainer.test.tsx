import { act, fireEvent, waitFor } from "@testing-library/react-native";
import type { CoachResource } from "@/domain/models/coachResources";
import type { ProgramSummary } from "@/domain/models/program";
import type { Workout } from "@/domain/models/workout";
import { ok } from "@/shared/errors";
import { useCoachLibraryTab } from "@/state/coach-library-tab";
import { CoachLibraryContainer } from "@/ui/containers/CoachLibraryContainer";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  COACH,
  makeForm,
  makeSchedule,
  setupCoachForms,
} from "./coachFormsTestKit";
import { settle } from "../../../../__tests__/settle";

const mockPush = jest.fn();
const mockParams: { segment?: string } = {};
jest.mock("expo-router", () => ({
  // The workout library hooks route through the module-level `router`.
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    back: jest.fn(),
    replace: jest.fn(),
  },
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => {
    const React = jest.requireActual("react") as typeof import("react");
    React.useEffect(() => cb(), [cb]);
  },
}));
// PER-198: Programmes and Exercises are their own tabs now. Their lists have
// their own suites; here they only have to be what each tab renders.
jest.mock("@/ui/containers/ProgramsListContainer", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    ProgramsListContainer: () => (
      <Text testID="programmes-list">programmes</Text>
    ),
  };
});
jest.mock("@/ui/containers/ExerciseListContainer", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    ExerciseListContainer: () => <Text testID="exercises-list">exercises</Text>,
  };
});
// PER-135: Library → Meals has its own suite (coachMealPlans.test.tsx).
jest.mock(
  "@/ui/containers/coachMealPlans/CoachMealPlansLibraryContainer",
  () => {
    const { Text } = jest.requireActual("react-native");
    return {
      CoachMealPlansLibraryContainer: () => (
        <Text testID="meal-plans-library">meals</Text>
      ),
    };
  },
);

beforeEach(() => {
  mockPush.mockClear();
  delete mockParams.segment;
  act(() =>
    useCoachLibraryTab.setState({
      segment: "forms",
      query: "",
      resourcesQuery: "",
    }),
  );
});

/** The open section's tab, in the strip under the "Library" header. */
const selectedSection = (view: {
  getAllByRole: (
    role: "tab",
    o: object,
  ) => { props: Record<string, unknown> }[];
}) => view.getAllByRole("tab", { selected: true })[0]!.props.accessibilityLabel;

describe("CoachLibraryContainer (K shell Library tab, C10g)", () => {
  it("opens on Forms and groups the cached library offline, with N/M counts", async () => {
    const h = setupCoachForms({ online: false });
    h.storage.cacheCoachForms(COACH, {
      forms: [
        makeForm("f-week", "Weekly check-in"),
        makeForm("f-join", "Goals and health"),
        makeForm("f-draft", "Draft"),
      ],
      templates: [],
      asOf: "a",
    });
    h.storage.cacheCoachFormSchedules(COACH, [
      makeSchedule("s1", "f-week", "weekly"),
      makeSchedule("s2", "f-join", "on_join"),
    ]);
    h.storage.cacheCoachFormStats(COACH, {
      forms: [
        { formId: "f-week", reached: 11, done: 8, outstanding: 3, clients: [] },
      ],
      totals: {
        forms: 3,
        repeating: 1,
        outstanding: 3,
        onTimeRate: null,
        onTimeSample: 0,
      },
      asOf: "a",
    });
    h.api.shouldFail = true;
    const view = h.render(<CoachLibraryContainer />);
    expect(selectedSection(view)).toBe("Forms");
    expect(view.getByText("Starter forms · when they join")).toBeTruthy();
    expect(view.getByText("Repeating")).toBeTruthy();
    expect(view.getByText("Not sent yet")).toBeTruthy();
    expect(view.getByText("8/11")).toBeTruthy();
    expect(view.getByText("Sun 09:00 · 11 clients")).toBeTruthy();
    expect(view.getByTestId("forms-templates-empty")).toBeTruthy();
    await waitFor(() =>
      expect(view.getByTestId("coach-forms-offline")).toBeTruthy(),
    );

    fireEvent.press(view.getByTestId("forms-row-f-week:s1"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/coach-forms/[id]",
      params: { id: "f-week" },
    });
  });

  it("reads the server when the cache is empty, and says when a 409 took the server copy", async () => {
    const h = setupCoachForms();
    h.api.coachFormsLibrary = {
      forms: [makeForm("f1", "Weekly check-in")],
      templates: [],
      asOf: "a",
    };
    h.api.coachFormSchedules = [makeSchedule("s1", "f1", "weekly")];
    h.storage.recordCoachFormConflict(COACH, "form:f1");
    const view = h.render(<CoachLibraryContainer />);
    await waitFor(() => expect(view.getByText("Weekly check-in")).toBeTruthy());
    expect(view.getByText("Edited on another device")).toBeTruthy();
    expect(h.api.coachFormsCalls).toEqual(
      expect.arrayContaining(["forms", "schedules", "stats"]),
    );
  });

  it("+ New form and a section's + Add open the editor", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachLibraryContainer />);
    await waitFor(() => expect(view.getByTestId("forms-library")).toBeTruthy());
    fireEvent.press(view.getByTestId("coach-library-new-form"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/coach-forms/edit");
    fireEvent.press(view.getByTestId("forms-section-on_join-head-add"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/coach-forms/edit",
      params: { trigger: "on_join" },
    });
    fireEvent.press(view.getByTestId("forms-section-repeating-head-add"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/coach-forms/edit",
      params: { trigger: "weekly" },
    });
  });

  it("Programmes and Exercises are tabs, with no embedded hub (PER-198); Meals is the meal-plan library (PER-135); Resources is live (PER-143)", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachLibraryContainer />);
    fireEvent.press(view.getByTestId("coach-library-segment-programmes"));
    expect(view.getByTestId("programmes-list")).toBeTruthy();
    expect(view.queryByTestId("coach-library-hub")).toBeNull();
    expect(view.queryByTestId("coach-library-segment")).toBeNull();
    expect(view.queryByTestId("coach-library-new-form")).toBeNull();
    expect(view.queryByTestId("coach-library-new-workout")).toBeNull();
    fireEvent.press(view.getByTestId("coach-library-new-programme"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/programs/create");

    fireEvent.press(view.getByTestId("coach-library-segment-exercises"));
    expect(view.getByTestId("exercises-list")).toBeTruthy();
    expect(selectedSection(view)).toBe("Exercises");
    fireEvent.press(view.getByTestId("coach-library-new-exercise"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/exercises/create");

    fireEvent.press(view.getByTestId("coach-library-segment-meals"));
    expect(view.getByTestId("meal-plans-library")).toBeTruthy();
    fireEvent.press(view.getByTestId("coach-library-segment-resources"));
    expect(view.getByTestId("resources-library")).toBeTruthy();
    await settle();
  });

  describe("Workouts (PER-215)", () => {
    const workout = (id: string, name: string, over: Partial<Workout> = {}) =>
      ({
        id,
        name,
        description: null,
        createdBy: COACH,
        visibility: "private",
        estimatedDurationMinutes: 45,
        showInOwnerLibrary: true,
        exercises: [],
        createdAt: "2026-10-20T00:00:00Z",
        updatedAt: "2026-10-20T00:00:00Z",
        ...over,
      }) as Workout;

    beforeEach(() => {
      act(() => useCoachLibraryTab.setState({ segment: "workouts" }));
    });

    it("is no longer a placeholder: the cached library shows offline, with the note", async () => {
      const h = setupCoachForms({ online: false });
      h.storage.cacheCoachWorkoutLibrary(COACH, [
        workout("w1", "Upper A"),
        workout("w2", "Mobility reset", { showInOwnerLibrary: false }),
      ]);
      h.api.shouldFail = true;
      const view = h.render(<CoachLibraryContainer />);
      expect(selectedSection(view)).toBe("Workouts");
      expect(
        view.queryByTestId("coach-library-placeholder-workouts"),
      ).toBeNull();
      await waitFor(() => expect(view.getByText("Upper A")).toBeTruthy());
      expect(
        view.getByText("0 exercises · Hidden from my workouts"),
      ).toBeTruthy();
      await waitFor(() =>
        expect(view.getByTestId("workouts-library-offline")).toBeTruthy(),
      );
      // The failed refresh keeps the cached rows on screen.
      expect(view.queryByTestId("workouts-library-error")).toBeNull();
    });

    it("reads every workout the coach built from the server and writes it through", async () => {
      const h = setupCoachForms();
      const getWorkouts = jest
        .spyOn(h.api, "getWorkouts")
        .mockResolvedValue(
          ok({ workouts: [workout("w9", "Lower B")], total: 1, quota: null }),
        );
      const view = h.render(<CoachLibraryContainer />);
      await waitFor(() => expect(view.getByText("Lower B")).toBeTruthy());
      // Unfiltered: no ownerLibraryOnly, so hidden workouts are included.
      expect(getWorkouts).toHaveBeenCalledWith({ type: "mine" });
      expect(
        h.storage.getCachedCoachWorkoutLibrary(COACH)?.map((w) => w.id),
      ).toEqual(["w9"]);

      fireEvent.press(view.getByTestId("workouts-row-w9"));
      expect(mockPush).toHaveBeenCalledWith(
        "/(app)/workouts/w9/edit?ctx=coach",
      );
    });

    it("none yet: the empty state's Create workout and the header + open the creator", async () => {
      const h = setupCoachForms();
      jest
        .spyOn(h.api, "getWorkouts")
        .mockResolvedValue(ok({ workouts: [], total: 0, quota: null }));
      const view = h.render(<CoachLibraryContainer />);
      await waitFor(() =>
        expect(view.getByTestId("workouts-library-empty")).toBeTruthy(),
      );
      fireEvent.press(view.getByTestId("workouts-library-empty-action"));
      expect(mockPush).toHaveBeenLastCalledWith(
        "/(app)/workouts/create?ctx=coach",
      );
      mockPush.mockClear();
      fireEvent.press(view.getByTestId("coach-library-new-workout"));
      expect(mockPush).toHaveBeenLastCalledWith(
        "/(app)/workouts/create?ctx=coach",
      );
    });

    it("an empty cached library with a failed refresh reads No workouts yet", async () => {
      const h = setupCoachForms();
      h.storage.cacheCoachWorkoutLibrary(COACH, []);
      const getWorkouts = jest.spyOn(h.api, "getWorkouts");
      h.api.shouldFail = true;
      const view = h.render(<CoachLibraryContainer />);
      await waitFor(() => expect(getWorkouts).toHaveBeenCalled());
      await waitFor(() =>
        expect(view.getByTestId("workouts-library-empty")).toBeTruthy(),
      );
      expect(view.queryByTestId("workouts-library-error")).toBeNull();
    });

    it("nothing cached and the read fails: Couldn't load, and Try again reads again", async () => {
      const h = setupCoachForms();
      const getWorkouts = jest.spyOn(h.api, "getWorkouts");
      h.api.shouldFail = true;
      const view = h.render(<CoachLibraryContainer />);
      await waitFor(() =>
        expect(view.getByTestId("workouts-library-error")).toBeTruthy(),
      );
      const calls = getWorkouts.mock.calls.length;
      h.api.shouldFail = false;
      getWorkouts.mockResolvedValue(
        ok({ workouts: [workout("w1", "Upper A")], total: 1, quota: null }),
      );
      fireEvent.press(view.getByTestId("workouts-library-error-action"));
      await waitFor(() => expect(view.getByText("Upper A")).toBeTruthy());
      expect(getWorkouts.mock.calls.length).toBeGreaterThan(calls);
    });

    it("the header + faces the workout cap: at the cap it opens the plans, not the creator", async () => {
      const h = setupCoachForms();
      jest
        .spyOn(h.api, "getWorkouts")
        .mockResolvedValue(ok({ workouts: [], total: 0, quota: null }));
      h.storage.cacheWorkoutsList(COACH, "mine", [], { used: 3, limit: 3 });
      const view = h.render(<CoachLibraryContainer />);
      await waitFor(() =>
        expect(view.getByTestId("workouts-library-empty")).toBeTruthy(),
      );
      fireEvent.press(view.getByTestId("coach-library-new-workout"));
      expect(mockPush).toHaveBeenCalledWith("/(auth)/subscription-selection");
      expect(mockPush).not.toHaveBeenCalledWith(
        "/(app)/workouts/create?ctx=coach",
      );
    });
  });

  it("?segment= (the old Programs tab's redirect) picks the segment", async () => {
    const h = setupCoachForms();
    mockParams.segment = "programmes";
    const view = h.render(<CoachLibraryContainer />);
    expect(view.getByTestId("programmes-list")).toBeTruthy();
    expect(selectedSection(view)).toBe("Programmes");
    await settle();
  });

  describe("library-wide search (PER-198, C5c)", () => {
    const workout = (id: string, name: string) =>
      ({
        id,
        name,
        description: null,
        createdBy: COACH,
        visibility: "private",
        estimatedDurationMinutes: 45,
        showInOwnerLibrary: true,
        exercises: [],
        createdAt: "2026-10-20T00:00:00Z",
        updatedAt: "2026-10-20T00:00:00Z",
      }) as Workout;
    const programme = (id: string, name: string): ProgramSummary => ({
      id,
      name,
      description: null,
      durationWeeks: 8,
      daysPerWeek: 4,
      workoutCount: 4,
      activeClientCount: 0,
      createdAt: null,
      updatedAt: null,
    });
    const resource = (id: string, title: string): CoachResource => ({
      id,
      kind: "file",
      title,
      url: null,
      mediaId: `m-${id}`,
      mime: "application/pdf",
      bytes: 1024,
      revision: 1,
      archivedAt: null,
      createdAt: "2026-11-01T09:00:00Z",
      updatedAt: "2026-11-01T09:00:00Z",
    });

    /** Everything cached on the phone, and the server unreachable. */
    const offlineLibrary = () => {
      const h = setupCoachForms({ online: false });
      h.storage.cachePrograms(COACH, [
        programme("p1", "Strength block"),
        programme("p2", "Upper focus"),
      ]);
      h.storage.cacheCoachWorkoutLibrary(COACH, [
        workout("w1", "Upper A"),
        workout("w2", "Lower B"),
      ]);
      h.storage.cacheCoachForms(COACH, {
        forms: [
          makeForm("f1", "Weekly check-in"),
          makeForm("f2", "Upper body screening"),
        ],
        templates: [],
        asOf: "a",
      });
      const resources = [
        resource("r1", "Upper warm-up"),
        resource("r2", "Shopping list"),
      ];
      h.storage.cacheCoachResources(COACH, resources);
      // The in-memory resources read ignores `shouldFail`; give it the same
      // list so its refresh doesn't empty the cache.
      h.api.coachResources = resources;
      h.api.shouldFail = true;
      return h;
    };

    it("searches the cached programmes, workouts, forms and resources offline", async () => {
      const h = offlineLibrary();
      const view = h.render(<CoachLibraryContainer />);
      expect(view.getByTestId("coach-library-search").props.placeholder).toBe(
        "Search programmes, workouts, forms…",
      );
      fireEvent.changeText(view.getByTestId("coach-library-search"), "UPPER");
      await waitFor(() =>
        expect(view.getByTestId("library-search-workout-w1")).toBeTruthy(),
      );
      // The results replace the tab's body.
      expect(view.queryByTestId("forms-library")).toBeNull();
      expect(view.getByTestId("library-search-programme-p2")).toBeTruthy();
      expect(view.getByTestId("library-search-form-f2")).toBeTruthy();
      expect(view.getByTestId("library-search-resource-r1")).toBeTruthy();
      expect(view.queryByTestId("library-search-programme-p1")).toBeNull();
      expect(view.queryByTestId("library-search-workout-w2")).toBeNull();
      expect(view.queryByTestId("library-search-form-f1")).toBeNull();
      expect(view.queryByTestId("library-search-resource-r2")).toBeNull();
      expect(view.getByText("8 wk · 4 d · Draft")).toBeTruthy();
      await waitFor(() =>
        expect(view.getByTestId("library-search-offline")).toBeTruthy(),
      );
    });

    it("each result opens its item", async () => {
      const h = offlineLibrary();
      const view = h.render(<CoachLibraryContainer />);
      fireEvent.changeText(view.getByTestId("coach-library-search"), "upper");
      await waitFor(() =>
        expect(view.getByTestId("library-search-programme-p2")).toBeTruthy(),
      );
      fireEvent.press(view.getByTestId("library-search-programme-p2"));
      expect(mockPush).toHaveBeenLastCalledWith("/(app)/programs/p2");
      fireEvent.press(view.getByTestId("library-search-workout-w1"));
      expect(mockPush).toHaveBeenLastCalledWith(
        "/(app)/workouts/w1/edit?ctx=coach",
      );
      fireEvent.press(view.getByTestId("library-search-form-f2"));
      expect(mockPush).toHaveBeenLastCalledWith({
        pathname: "/(app)/coach-forms/[id]",
        params: { id: "f2" },
      });
    });

    it("a resource result opens Resources, already searched for it", async () => {
      const h = offlineLibrary();
      const view = h.render(<CoachLibraryContainer />);
      fireEvent.changeText(view.getByTestId("coach-library-search"), "warm");
      await waitFor(() =>
        expect(view.getByTestId("library-search-resource-r1")).toBeTruthy(),
      );
      fireEvent.press(view.getByTestId("library-search-resource-r1"));
      expect(useCoachLibraryTab.getState().segment).toBe("resources");
      expect(view.getByTestId("coach-library-search").props.value).toBe("");
      expect(view.getByTestId("resources-library")).toBeTruthy();
      expect(view.getByText("Upper warm-up")).toBeTruthy();
      expect(view.queryByText("Shopping list")).toBeNull();
      await settle();
    });

    it("says when nothing matches", async () => {
      const h = offlineLibrary();
      const view = h.render(<CoachLibraryContainer />);
      fireEvent.changeText(view.getByTestId("coach-library-search"), "zumba");
      await waitFor(() =>
        expect(view.getByTestId("library-search-empty")).toBeTruthy(),
      );
      expect(view.getByText("No matches for “zumba”")).toBeTruthy();
    });

    it("a blank query, or choosing a tab, leaves the search", async () => {
      const h = offlineLibrary();
      const view = h.render(<CoachLibraryContainer />);
      fireEvent.changeText(view.getByTestId("coach-library-search"), "   ");
      expect(view.queryByTestId("library-search")).toBeNull();
      expect(view.getByTestId("forms-library")).toBeTruthy();

      fireEvent.changeText(view.getByTestId("coach-library-search"), "upper");
      await waitFor(() =>
        expect(view.getByTestId("library-search")).toBeTruthy(),
      );
      fireEvent.press(view.getByTestId("coach-library-segment-programmes"));
      expect(view.queryByTestId("library-search")).toBeNull();
      expect(view.getByTestId("coach-library-search").props.value).toBe("");
      expect(view.getByTestId("programmes-list")).toBeTruthy();
    });

    it("a deep link to a segment leaves an open search (round 2)", async () => {
      const h = offlineLibrary();
      const view = h.render(<CoachLibraryContainer />);
      fireEvent.changeText(view.getByTestId("coach-library-search"), "upper");
      await waitFor(() =>
        expect(view.getByTestId("library-search")).toBeTruthy(),
      );
      // `/(app)/(tabs)/library?segment=programmes` while the tab stays mounted.
      mockParams.segment = "programmes";
      view.rerender(
        <AdapterProvider adapters={h.adapters}>
          <CoachLibraryContainer />
        </AdapterProvider>,
      );
      await waitFor(() =>
        expect(view.getByTestId("programmes-list")).toBeTruthy(),
      );
      expect(view.queryByTestId("library-search")).toBeNull();
      expect(view.getByTestId("coach-library-search").props.value).toBe("");
    });

    it("a repeat push with the same segment still leaves the search (round 2)", async () => {
      const h = offlineLibrary();
      mockParams.segment = "programmes";
      const view = h.render(<CoachLibraryContainer />);
      expect(view.getByTestId("programmes-list")).toBeTruthy();
      fireEvent.changeText(view.getByTestId("coach-library-search"), "upper");
      await waitFor(() =>
        expect(view.getByTestId("library-search")).toBeTruthy(),
      );
      // The same `?segment=` doesn't re-run the param effect; Coach You's
      // "Plan training" and the old Programs redirect also set the segment
      // on the store, which is what leaves the search.
      view.rerender(
        <AdapterProvider adapters={h.adapters}>
          <CoachLibraryContainer />
        </AdapterProvider>,
      );
      expect(view.getByTestId("library-search")).toBeTruthy();
      act(() => useCoachLibraryTab.getState().setSegment("programmes"));
      expect(view.queryByTestId("library-search")).toBeNull();
      expect(view.getByTestId("coach-library-search").props.value).toBe("");
      expect(view.getByTestId("programmes-list")).toBeTruthy();
    });

    it("a resource result's title doesn't come back after a later search (round 2)", async () => {
      const h = offlineLibrary();
      const view = h.render(<CoachLibraryContainer />);
      fireEvent.changeText(view.getByTestId("coach-library-search"), "warm");
      await waitFor(() =>
        expect(view.getByTestId("library-search-resource-r1")).toBeTruthy(),
      );
      fireEvent.press(view.getByTestId("library-search-resource-r1"));
      expect(view.queryByText("Shopping list")).toBeNull();

      // A new search, then the box cleared by hand: Resources mounts again
      // with its own search empty, not the old title.
      fireEvent.changeText(view.getByTestId("coach-library-search"), "list");
      await waitFor(() =>
        expect(view.getByTestId("library-search")).toBeTruthy(),
      );
      expect(useCoachLibraryTab.getState().resourcesQuery).toBe("");
      fireEvent.changeText(view.getByTestId("coach-library-search"), "");
      expect(view.getByTestId("resources-library")).toBeTruthy();
      expect(view.getByText("Upper warm-up")).toBeTruthy();
      expect(view.getByText("Shopping list")).toBeTruthy();
      await settle();
    });

    it("refreshes from the server once the coach searches, and the results follow", async () => {
      const h = setupCoachForms();
      h.api.programs = [programme("p9", "Upper power")];
      jest
        .spyOn(h.api, "getWorkouts")
        .mockResolvedValue(
          ok({ workouts: [workout("w9", "Upper C")], total: 1, quota: null }),
        );
      const view = h.render(<CoachLibraryContainer />);
      fireEvent.changeText(view.getByTestId("coach-library-search"), "upper");
      await waitFor(() =>
        expect(view.getByTestId("library-search-programme-p9")).toBeTruthy(),
      );
      await waitFor(() =>
        expect(view.getByTestId("library-search-workout-w9")).toBeTruthy(),
      );
      expect(h.api.listProgramsCalls).toBeGreaterThan(0);
    });
  });
});
