import { act, fireEvent, waitFor } from "@testing-library/react-native";
import type { Workout } from "@/domain/models/workout";
import { ok } from "@/shared/errors";
import { useCoachLibraryTab } from "@/state/coach-library-tab";
import { CoachLibraryContainer } from "@/ui/containers/CoachLibraryContainer";
import {
  COACH,
  makeForm,
  makeSchedule,
  setupCoachForms,
} from "./coachFormsTestKit";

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
// The programmes hub has its own suite; here it only has to be what
// Library → Programmes renders.
jest.mock("@/ui/containers/CoachLibraryHubContainer", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    CoachLibraryHubContainer: (p: { embedded?: boolean }) => (
      <Text testID="programmes-hub">{p.embedded ? "embedded" : "full"}</Text>
    ),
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
  act(() => useCoachLibraryTab.setState({ segment: "forms" }));
});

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
    expect(view.getByTestId("coach-library-title").props.children).toBe(
      "Forms",
    );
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

  it("Programmes is the existing hub; Meals is the meal-plan library (PER-135); Resources is live (PER-143)", () => {
    const h = setupCoachForms();
    const view = h.render(<CoachLibraryContainer />);
    fireEvent.press(view.getByTestId("coach-library-segment-programmes"));
    expect(view.getByTestId("programmes-hub").props.children).toBe("embedded");
    expect(view.queryByTestId("coach-library-new-form")).toBeNull();
    expect(view.queryByTestId("coach-library-new-workout")).toBeNull();
    fireEvent.press(view.getByTestId("coach-library-segment-meals"));
    expect(view.getByTestId("meal-plans-library")).toBeTruthy();
    fireEvent.press(view.getByTestId("coach-library-segment-resources"));
    expect(view.getByTestId("resources-library")).toBeTruthy();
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
      expect(view.getByTestId("coach-library-title").props.children).toBe(
        "Workouts",
      );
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

  it("?segment= (the old Programs tab's redirect) picks the segment", () => {
    const h = setupCoachForms();
    mockParams.segment = "programmes";
    const view = h.render(<CoachLibraryContainer />);
    expect(view.getByTestId("programmes-hub")).toBeTruthy();
    expect(view.getByTestId("coach-library-title").props.children).toBe(
      "Programmes",
    );
  });
});
