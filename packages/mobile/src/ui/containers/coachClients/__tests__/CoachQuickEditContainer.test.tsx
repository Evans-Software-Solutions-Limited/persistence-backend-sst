import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../../__tests__/coachLeftInEnglish";
import type { ReactNode } from "react";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { Adapters } from "@/shared/types";
import type { ProgramDetail } from "@/domain/models/program";
import type { Workout } from "@/domain/models/workout";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { CoachQuickEditContainer } from "@/ui/containers/coachClients/CoachQuickEditContainer";

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

const mockRouter = { back: jest.fn(), canGoBack: jest.fn(() => true) };
const mockParams: { id: string; programId: string; name?: string } = {
  id: "c-sam",
  programId: "p-lean",
  name: "Sam Patel",
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
}));

// Sheets render their content only while open, so a test sees what's open.
jest.mock("@/ui/components/foundation/BottomSheet", () => {
  const { Pressable: P, Text: T, View: V } = jest.requireActual("react-native");
  return {
    BottomSheet: (p: {
      visible: boolean;
      onClose: () => void;
      children: ReactNode;
      footer?: ReactNode;
      testID?: string;
    }) => (
      <V>
        {p.visible ? (
          <V testID={p.testID}>
            {p.children}
            {p.footer}
            <P onPress={p.onClose} testID={`${p.testID}-dismiss`}>
              <T>dismiss</T>
            </P>
          </V>
        ) : null}
        {/* gorhom also calls onClose when a sheet is closed in code, after
            the next one has opened: a "late close" is always there. */}
        <P onPress={p.onClose} testID={`${p.testID}-late-close`}>
          <T>late</T>
        </P>
      </V>
    ),
  };
});

// The two pickers are their own components (tested on their own): stand-ins
// that pick one exercise, or close.
jest.mock("@/ui/components/workouts/EquipmentAwareSwapSheet", () => {
  const { Pressable: P, Text: T, View: V } = jest.requireActual("react-native");
  return {
    EquipmentAwareSwapSheet: (p: {
      visible: boolean;
      forExerciseId: string | null;
      onClose: () => void;
      onSelect: (c: { id: string; name: string }, o: boolean) => void;
    }) =>
      p.visible ? (
        <V testID="swap-picker">
          <T testID="swap-picker-for">{p.forExerciseId}</T>
          <P
            onPress={() =>
              p.onSelect({ id: "ex-db", name: "DB bench press" }, false)
            }
            testID="swap-picker-pick"
          >
            <T>pick</T>
          </P>
          <P onPress={p.onClose} testID="swap-picker-close">
            <T>close</T>
          </P>
        </V>
      ) : (
        <P onPress={p.onClose} testID="swap-picker-late-close">
          <T>late</T>
        </P>
      ),
  };
});
jest.mock("@/ui/components/workouts/AddExercisePopover", () => {
  const { Pressable: P, Text: T, View: V } = jest.requireActual("react-native");
  return {
    AddExercisePopover: (p: {
      visible: boolean;
      onClose: () => void;
      onAddExercises: (e: { id: string; name?: string }[]) => void;
    }) =>
      p.visible ? (
        <V testID="add-picker">
          <P
            onPress={() =>
              p.onAddExercises([{ id: "ex-curl", name: "Cable curl" }])
            }
            testID="add-picker-pick"
          >
            <T>add</T>
          </P>
          <P
            onPress={() => p.onAddExercises([{ id: "ex-x" }])}
            testID="add-picker-unnamed"
          >
            <T>unnamed</T>
          </P>
          <P onPress={() => p.onAddExercises([])} testID="add-picker-none">
            <T>none</T>
          </P>
          <P onPress={p.onClose} testID="add-picker-close">
            <T>close</T>
          </P>
        </V>
      ) : (
        <P onPress={p.onClose} testID="add-picker-late-close">
          <T>late</T>
        </P>
      ),
  };
});

const DETAIL: ProgramDetail = {
  id: "p-lean",
  name: "Lean bulk",
  description: null,
  durationWeeks: 12,
  daysPerWeek: 4,
  workoutCount: 2,
  activeClientCount: 5,
  createdAt: null,
  updatedAt: null,
  workouts: [
    {
      id: "pw-1",
      workoutId: "w-ua",
      position: 0,
      name: "Upper A",
      estimatedDurationMinutes: 50,
    },
    {
      id: "pw-2",
      workoutId: "w-ub",
      position: 1,
      name: "Upper B",
      estimatedDurationMinutes: 55,
    },
  ],
  assignments: [
    {
      id: "pa-1",
      clientId: "c-sam",
      clientName: "Sam Patel",
      clientInitials: "SP",
      avatarUrl: null,
      startDate: "2026-11-01",
      endDate: null,
      status: "started",
      currentWeek: 6,
      scheduleMode: "sequence",
      nextAssignmentId: "wa-22",
      weekOfProgramme: { week: 6, of: 12 },
      next: { workoutId: "w-ub", workoutName: "Upper B", number: 22, of: 48 },
    },
  ],
};

const UPPER_B: Workout = {
  id: "w-ub",
  name: "Upper B",
  description: null,
  createdBy: "coach-1",
  visibility: "private",
  estimatedDurationMinutes: 55,
  showInOwnerLibrary: false,
  exercises: [
    {
      id: "we-row",
      exerciseId: "ex-row",
      sortOrder: 1,
      supersetGroup: null,
      targetSets: 4,
      targetRepsMin: 10,
      targetRepsMax: 10,
      targetDurationSeconds: null,
      restSeconds: 90,
      notes: null,
      exercise: {
        id: "ex-row",
        name: "Chest-supported row",
        category: "",
        difficultyLevel: "",
        videoUrl: null,
        thumbnailUrl: null,
      },
    },
    {
      id: "we-bench",
      exerciseId: "ex-bench",
      sortOrder: 0,
      supersetGroup: null,
      targetSets: 4,
      targetRepsMin: 5,
      targetRepsMax: 8,
      targetDurationSeconds: null,
      restSeconds: 150,
      notes: null,
      setTargets: [{ reps: 8 }, { reps: 6 }, { reps: 6 }, { reps: 5 }],
      exercise: {
        id: "ex-bench",
        name: "Bench press",
        category: "",
        difficultyLevel: "",
        videoUrl: null,
        thumbnailUrl: null,
      },
    },
  ],
  createdAt: "",
  updatedAt: "",
};

function setup() {
  const api = new InMemoryApiAdapter();
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: "coach-1",
    email: "c@x.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const adapters: Adapters = {
    api,
    auth,
    storage: new InMemoryStorageAdapter(),
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(true),
  };
  api.programDetail = JSON.parse(JSON.stringify(DETAIL)) as ProgramDetail;
  api.workouts = [JSON.parse(JSON.stringify(UPPER_B)) as Workout];
  const createWorkout = jest.spyOn(api, "createWorkout");
  const updateWorkout = jest.spyOn(api, "updateWorkout");
  const deleteWorkout = jest.spyOn(api, "deleteWorkout");
  const getProgram = jest.spyOn(api, "getProgram");
  const getWorkout = jest.spyOn(api, "getWorkout");
  const tree = () => (
    <AdapterProvider adapters={adapters}>
      <CoachQuickEditContainer />
    </AdapterProvider>
  );
  const view = renderWithTheme(tree());
  return {
    api,
    view,
    rerender: () => view.rerender(tree()),
    createWorkout,
    updateWorkout,
    deleteWorkout,
    getProgram,
    getWorkout,
  };
}

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

async function press(view: ReturnType<typeof setup>["view"], testID: string) {
  await act(async () => {
    fireEvent.press(view.getByTestId(testID));
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRouter.canGoBack.mockReturnValue(true);
  mockParams.programId = "p-lean";
  mockParams.name = "Sam Patel";
});

describe("CoachQuickEditContainer (PER-214, C5d/C5e)", () => {
  it("lists Next's exercises in programme order with their sets", async () => {
    const { view } = setup();
    expect(await view.findByText("Bench press")).toBeTruthy();
    expect(view.getByTestId("coach-quick-edit-eyebrow").props.children).toBe(
      "Sam Patel · Next",
    );
    expect(
      view.getByText("Lean bulk · week 6 · 2 exercises · ~55 min"),
    ).toBeTruthy();
    expect(view.getByText("4 sets · 8, 6, 6, 5 reps · 2:30 rest")).toBeTruthy();
    expect(
      view.getByText("4 sets · 10, 10, 10, 10 reps · 1:30 rest"),
    ).toBeTruthy();
    // Bench (sort 0) is row 1.
    expect(
      view.getByTestId("coach-quick-edit-row-0-open").props.accessibilityLabel,
    ).toContain("Bench press");
  });

  it("Rest of Sam's programme (the default): a hidden copy with the change, then the rest of the programme moves to it", async () => {
    const { api, view, createWorkout, getProgram } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-row-0-open");
    expect(view.getByText("Sam sets the weight")).toBeTruthy();
    expect(view.getByText("Rest 2:30")).toBeTruthy();
    expect(
      view.getByTestId("quick-edit-scope-rest").props.accessibilityState,
    ).toMatchObject({ checked: true });
    expect(view.getByText("Weeks 6–12 · Sam only")).toBeTruthy();
    expect(view.getByText("Workout 22 of 48")).toBeTruthy();

    await press(view, "quick-edit-set-1-plus");
    expect(view.getByTestId("quick-edit-set-1-reps").props.children).toBe(9);
    await press(view, "quick-edit-sheet-save");

    await waitFor(() =>
      expect(api.swapClientProgrammeWorkoutCalls).toHaveLength(1),
    );
    const body = createWorkout.mock.calls[0]![0];
    expect(body).toMatchObject({
      name: "Upper B",
      visibility: "private",
      showInOwnerLibrary: false,
    });
    expect(body.exercises[0]).toMatchObject({
      exerciseId: "ex-bench",
      setTargets: [{ reps: 9 }, { reps: 6 }, { reps: 6 }, { reps: 5 }],
      targetRepsMin: 5,
      targetRepsMax: 9,
    });
    expect(body.exercises[1]).toMatchObject({
      exerciseId: "ex-row",
      targetSets: 4,
    });
    const copyId = (await createWorkout.mock.results[0]!.value).value.id;
    expect(api.swapClientProgrammeWorkoutCalls[0]).toEqual({
      clientId: "c-sam",
      programAssignmentId: "pa-1",
      // Next's own row: the server works out which workouts move from it.
      input: { fromAssignmentId: "wa-22", toWorkoutId: copyId },
    });
    expect(view.queryByTestId("coach-quick-edit-notice")).toBeNull();
    expect(api.swapClientWorkoutAssignmentCalls).toHaveLength(0);
    // The sheet closes and the page reads Next again.
    await waitFor(() =>
      expect(view.queryByTestId("quick-edit-sheet")).toBeNull(),
    );
    await waitFor(() => expect(getProgram).toHaveBeenCalledTimes(2));
  });

  it("This session only: the copy goes on Next alone", async () => {
    const { api, view, createWorkout } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-row-1-open");
    await press(view, "quick-edit-add-set");
    await press(view, "quick-edit-scope-session");
    await press(view, "quick-edit-sheet-save");
    await waitFor(() =>
      expect(api.swapClientWorkoutAssignmentCalls).toHaveLength(1),
    );
    expect(createWorkout.mock.calls[0]![0].exercises[1]).toMatchObject({
      exerciseId: "ex-row",
      targetSets: 5,
      setTargets: [10, 10, 10, 10, 10].map((reps) => ({ reps })),
    });
    expect(api.swapClientWorkoutAssignmentCalls[0]).toMatchObject({
      clientId: "c-sam",
      assignmentId: "wa-22",
    });
    expect(api.swapClientProgrammeWorkoutCalls).toHaveLength(0);
  });

  it("The programme in your Library: edits the programme's own workout, no copy", async () => {
    const { api, view, createWorkout, updateWorkout } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-row-0-open");
    expect(
      view.getByText("5 clients use it · they get it from their next workout"),
    ).toBeTruthy();
    await press(view, "quick-edit-same-reps");
    await press(view, "quick-edit-scope-library");
    await press(view, "quick-edit-sheet-save");
    await waitFor(() => expect(updateWorkout).toHaveBeenCalledTimes(1));
    expect(updateWorkout.mock.calls[0]![0]).toBe("w-ub");
    expect(updateWorkout.mock.calls[0]![1].exercises![0]).toMatchObject({
      setTargets: [8, 8, 8, 8].map((reps) => ({ reps })),
    });
    expect(createWorkout).not.toHaveBeenCalled();
    expect(api.swapClientWorkoutAssignmentCalls).toHaveLength(0);
  });

  it("a lost response on the rest-of-programme swap never deletes the copy", async () => {
    const { api, view, deleteWorkout, createWorkout } = setup();
    await view.findByText("Bench press");
    // The swap may have landed: the client's rows could already point at the
    // copy, so deleting it could take them with it.
    jest.spyOn(api, "swapClientProgrammeWorkout").mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "timeout", message: "no response" },
    });
    await press(view, "coach-quick-edit-row-0-open");
    await press(view, "quick-edit-sheet-save");
    expect(
      await view.findByText("You're offline. Connect to save the change."),
    ).toBeTruthy();
    expect(createWorkout).toHaveBeenCalledTimes(1);
    expect(deleteWorkout).not.toHaveBeenCalled();
    expect(view.getByTestId("quick-edit-sheet")).toBeTruthy();
  });

  it("a started Next keeps its version: the coach is told, not shown a full success", async () => {
    const { api, view } = setup();
    api.swapProgrammeNextKept = true;
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-row-0-open");
    await press(view, "quick-edit-sheet-save");
    expect(
      (await view.findByTestId("coach-quick-edit-notice")).props.children,
    ).toBe(
      "Saved for the rest of Sam’s programme. Sam has already started this session, so it keeps its current version.",
    );
    expect(view.queryByTestId("quick-edit-sheet")).toBeNull();

    // The next save that applies fully clears it.
    api.swapProgrammeNextKept = false;
    await press(view, "coach-quick-edit-row-0-open");
    await press(view, "quick-edit-sheet-save");
    await waitFor(() =>
      expect(view.queryByTestId("coach-quick-edit-notice")).toBeNull(),
    );
  });

  it("later sessions on a different version are kept: the coach is told how many", async () => {
    const { api, view } = setup();
    api.swapProgrammeKeptDifferent = 2;
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-row-0-open");
    await press(view, "quick-edit-sheet-save");
    expect(
      (await view.findByTestId("coach-quick-edit-notice")).props.children,
    ).toBe(
      "Saved. 2 later sessions in Sam’s programme use a different version, so they weren't changed.",
    );
  });

  it("nothing left to change says so clearly (409 nothing_to_swap)", async () => {
    const { api, view } = setup();
    api.swapProgrammeWorkoutFailures.push({
      kind: "api",
      code: "server",
      message: "none",
      status: 409,
      programCode: "nothing_to_swap",
    } as never);
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-row-0-open");
    await press(view, "quick-edit-sheet-save");
    expect(
      await view.findByText(
        "Nothing was changed: no later sessions in the programme use this version of the workout.",
      ),
    ).toBeTruthy();
    expect(view.getByTestId("quick-edit-sheet")).toBeTruthy();
    expect(view.queryByTestId("coach-quick-edit-notice")).toBeNull();
  });

  it("a refused swap shows why, keeps the sheet open and keeps the copy", async () => {
    const { api, view, deleteWorkout } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-row-0-open");
    await press(view, "quick-edit-scope-session");
    api.nextProgramError = { code: "not_swappable", message: "started" };
    await press(view, "quick-edit-sheet-save");
    expect(
      await view.findByText(
        "This workout has already started, so it can't be changed.",
      ),
    ).toBeTruthy();
    expect(view.getByTestId("quick-edit-sheet")).toBeTruthy();
    expect(deleteWorkout).not.toHaveBeenCalled();

    // Dismissing the sheet clears the error for next time.
    await press(view, "quick-edit-sheet-dismiss");
    expect(view.queryByTestId("quick-edit-sheet")).toBeNull();
    await press(view, "coach-quick-edit-row-0-open");
    expect(view.queryByTestId("quick-edit-sheet-error")).toBeNull();
  });

  it("a failed copy or Library edit shows why", async () => {
    const { api, view, createWorkout, updateWorkout } = setup();
    await view.findByText("Bench press");
    createWorkout.mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "network", message: "offline" },
    });
    await press(view, "coach-quick-edit-row-0-open");
    await press(view, "quick-edit-sheet-save");
    expect(
      await view.findByText("You're offline. Connect to save the change."),
    ).toBeTruthy();
    expect(api.swapClientProgrammeWorkoutCalls).toHaveLength(0);

    updateWorkout.mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "server", message: "no", status: 403 },
    });
    await press(view, "quick-edit-scope-library");
    await press(view, "quick-edit-sheet-save");
    expect(
      await view.findByText(
        "You can only change your own workouts in the Library.",
      ),
    ).toBeTruthy();
  });

  it("the row's swap icon opens the picker; the pick opens the sheet with the new exercise", async () => {
    const { api, view, createWorkout } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-row-0-swap");
    expect(view.getByTestId("swap-picker-for").props.children).toBe("ex-bench");
    expect(view.queryByTestId("quick-edit-sheet")).toBeNull();
    await press(view, "swap-picker-pick");
    expect(view.queryByTestId("swap-picker")).toBeNull();
    expect(view.getByTestId("quick-edit-sheet-title").props.children).toBe(
      "DB bench press",
    );
    await press(view, "quick-edit-sheet-save");
    await waitFor(() =>
      expect(api.swapClientProgrammeWorkoutCalls).toHaveLength(1),
    );
    expect(createWorkout.mock.calls[0]![0].exercises[0]).toMatchObject({
      exerciseId: "ex-db",
      setTargets: [8, 6, 6, 5].map((reps) => ({ reps })),
    });
  });

  it("closing the picker from a row goes back to the list; from the sheet, back to the sheet", async () => {
    const { view } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-row-1-swap");
    await press(view, "swap-picker-close");
    expect(view.queryByTestId("swap-picker")).toBeNull();
    expect(view.queryByTestId("quick-edit-sheet")).toBeNull();

    await press(view, "coach-quick-edit-row-1-open");
    await press(view, "quick-edit-swap-exercise");
    expect(view.queryByTestId("quick-edit-sheet")).toBeNull();
    expect(view.getByTestId("swap-picker-for").props.children).toBe("ex-row");
    await press(view, "swap-picker-close");
    expect(view.getByTestId("quick-edit-sheet-title").props.children).toBe(
      "Chest-supported row",
    );
  });

  it("Add exercise: three sets of ten at the end", async () => {
    const { api, view, createWorkout } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-add");
    await press(view, "add-picker-close");
    expect(view.queryByTestId("add-picker")).toBeNull();

    await press(view, "coach-quick-edit-add");
    await press(view, "add-picker-none");
    expect(view.queryByTestId("quick-edit-sheet")).toBeNull();

    await press(view, "coach-quick-edit-add");
    await press(view, "add-picker-pick");
    expect(view.getByTestId("quick-edit-sheet-title").props.children).toBe(
      "Cable curl",
    );
    expect(view.getByText("Rest 1:30")).toBeTruthy();
    expect(view.getByTestId("quick-edit-set-3-reps").props.children).toBe(10);
    await press(view, "quick-edit-sheet-save");
    await waitFor(() =>
      expect(api.swapClientProgrammeWorkoutCalls).toHaveLength(1),
    );
    const exercises = createWorkout.mock.calls[0]![0].exercises;
    expect(exercises).toHaveLength(3);
    expect(exercises[2]).toMatchObject({ exerciseId: "ex-curl", sortOrder: 2 });
  });

  it("Done and Back return to the client", async () => {
    const { view } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-done");
    await press(view, "coach-quick-edit-back");
    expect(mockRouter.back).toHaveBeenCalledTimes(2);
  });

  it("can't read the programme: the error, then Try again", async () => {
    const { api, view, getProgram } = setup();
    // Swap in a failing read before the first one settles is racy: fail the
    // next read instead and use Try again.
    await view.findByText("Bench press");
    view.unmount();
    getProgram.mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "network", message: "offline" },
    });
    const again = renderWithTheme(
      <AdapterProvider
        adapters={{
          api,
          auth: new InMemoryAuthAdapter(),
          storage: new InMemoryStorageAdapter(),
          health: new StubHealthAdapter(),
          notifications: new StubNotificationsAdapter(),
          netInfo: new InMemoryNetInfoAdapter(true),
        }}
      >
        <CoachQuickEditContainer />
      </AdapterProvider>,
    );
    expect(await again.findByTestId("coach-quick-edit-error")).toBeTruthy();
    await act(async () => {
      fireEvent.press(again.getByTestId("coach-quick-edit-retry"));
    });
    expect(await again.findByText("Bench press")).toBeTruthy();
  });

  it("can't read Next's workout: the error", async () => {
    const api = new InMemoryApiAdapter();
    api.programDetail = DETAIL;
    const view = renderWithTheme(
      <AdapterProvider
        adapters={{
          api,
          auth: new InMemoryAuthAdapter(),
          storage: new InMemoryStorageAdapter(),
          health: new StubHealthAdapter(),
          notifications: new StubNotificationsAdapter(),
          netInfo: new InMemoryNetInfoAdapter(true),
        }}
      >
        <CoachQuickEditContainer />
      </AdapterProvider>,
    );
    expect(await view.findByTestId("coach-quick-edit-error")).toBeTruthy();
  });

  it("a finished programme says so; with no name the copy reads 'They'", async () => {
    mockParams.name = undefined;
    const api = new InMemoryApiAdapter();
    api.programDetail = {
      ...DETAIL,
      assignments: DETAIL.assignments.map((a) => ({
        ...a,
        next: null,
        nextAssignmentId: null,
      })),
    };
    const view = renderWithTheme(
      <AdapterProvider
        adapters={{
          api,
          auth: new InMemoryAuthAdapter(),
          storage: new InMemoryStorageAdapter(),
          health: new StubHealthAdapter(),
          notifications: new StubNotificationsAdapter(),
          netInfo: new InMemoryNetInfoAdapter(true),
        }}
      >
        <CoachQuickEditContainer />
      </AdapterProvider>,
    );
    expect(await view.findByTestId("coach-quick-edit-empty")).toBeTruthy();
    expect(view.getByTestId("coach-quick-edit-eyebrow").props.children).toBe(
      "Client · Next",
    );
  });

  it("with no name, the sheet speaks of 'they'", async () => {
    mockParams.name = undefined;
    const { view } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-row-0-open");
    expect(view.getByText("They set the weight")).toBeTruthy();
    expect(view.getByText("Rest of their programme")).toBeTruthy();
  });

  it("a sheet's late onClose (closed in code) doesn't close the one now open", async () => {
    const { view } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-row-0-open");
    await press(view, "swap-picker-late-close");
    await press(view, "add-picker-late-close");
    expect(view.getByTestId("quick-edit-sheet")).toBeTruthy();

    await press(view, "quick-edit-swap-exercise");
    await press(view, "quick-edit-sheet-late-close");
    await press(view, "add-picker-late-close");
    expect(view.getByTestId("swap-picker")).toBeTruthy();
    expect(view.queryByTestId("quick-edit-sheet")).toBeNull();

    await press(view, "swap-picker-close");
    await press(view, "quick-edit-sheet-dismiss");
    await press(view, "coach-quick-edit-add");
    await press(view, "quick-edit-sheet-late-close");
    await press(view, "swap-picker-late-close");
    expect(view.getByTestId("add-picker")).toBeTruthy();
  });

  it("a failed read after a save keeps the list on screen", async () => {
    const { view, getProgram } = setup();
    await view.findByText("Bench press");
    getProgram.mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "network", message: "offline" },
    });
    await press(view, "coach-quick-edit-row-0-open");
    await press(view, "quick-edit-sheet-save");
    await waitFor(() => expect(getProgram).toHaveBeenCalledTimes(2));
    expect(view.queryByTestId("coach-quick-edit-error")).toBeNull();
    expect(view.getByText("Bench press")).toBeTruthy();
  });

  it("an answer to an older read is dropped", async () => {
    const { api, view, rerender, getProgram, getWorkout } = setup();
    await view.findByText("Bench press");

    // An older programme read that settles after a newer one.
    const oldProgram = deferred<Awaited<ReturnType<typeof api.getProgram>>>();
    getProgram.mockReturnValueOnce(oldProgram.promise);
    mockParams.programId = "p-old";
    await act(async () => rerender());
    mockParams.programId = "p-lean";
    await act(async () => rerender());
    await waitFor(() => expect(getProgram).toHaveBeenCalledTimes(3));
    const workoutReads = getWorkout.mock.calls.length;
    await act(async () => {
      oldProgram.resolve({ ok: true, value: api.programDetail! });
    });
    expect(getWorkout).toHaveBeenCalledTimes(workoutReads);

    // An older workout read that settles after a newer one.
    const oldWorkout = deferred<Awaited<ReturnType<typeof api.getWorkout>>>();
    getWorkout.mockReturnValueOnce(oldWorkout.promise);
    getProgram.mockResolvedValueOnce({ ok: true, value: api.programDetail! });
    mockParams.programId = "p-old";
    await act(async () => rerender());
    await waitFor(() =>
      expect(getWorkout).toHaveBeenCalledTimes(workoutReads + 1),
    );
    mockParams.programId = "p-lean";
    await act(async () => rerender());
    await waitFor(() =>
      expect(getWorkout).toHaveBeenCalledTimes(workoutReads + 2),
    );
    await act(async () => {
      oldWorkout.resolve({
        ok: true,
        value: { ...UPPER_B, id: "w-stale", name: "Stale workout" },
      });
    });
    expect(view.queryByText("Stale workout")).toBeNull();
    expect(view.getByText("Upper B")).toBeTruthy();
  });

  it("with no programme to read, nothing is fetched", async () => {
    mockParams.programId = "";
    const { view, getProgram } = setup();
    await act(async () => {});
    expect(getProgram).not.toHaveBeenCalled();
    expect(view.getByText("Loading the workout…")).toBeTruthy();
  });

  it("an exercise with no name reads 'Exercise', in the list and the sheet", async () => {
    const { api, view } = setup();
    api.workouts = [
      {
        ...UPPER_B,
        exercises: UPPER_B.exercises.map((we) =>
          we.id === "we-bench" ? { ...we, exercise: null } : we,
        ),
      } as Workout,
    ];
    view.unmount();
    const again = renderWithTheme(
      <AdapterProvider
        adapters={{
          api,
          auth: new InMemoryAuthAdapter(),
          storage: new InMemoryStorageAdapter(),
          health: new StubHealthAdapter(),
          notifications: new StubNotificationsAdapter(),
          netInfo: new InMemoryNetInfoAdapter(true),
        }}
      >
        <CoachQuickEditContainer />
      </AdapterProvider>,
    );
    expect(await again.findByText("Chest-supported row")).toBeTruthy();
    expect(again.getByText("Exercise")).toBeTruthy();
    await act(async () => {
      fireEvent.press(again.getByTestId("coach-quick-edit-row-0-open"));
    });
    expect(again.getByTestId("quick-edit-sheet-title").props.children).toBe(
      "Exercise",
    );
  });

  it("an added exercise with no name reads 'Exercise'", async () => {
    const { view } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-add");
    await press(view, "add-picker-unnamed");
    expect(view.getByTestId("quick-edit-sheet-title").props.children).toBe(
      "Exercise",
    );
  });

  it("with nowhere to go back to, Done stays put", async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    const { view } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-done");
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});

describe("CoachQuickEditContainer in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("the list, the sheet, a save error and a partly saved change follow the language", async () => {
    const { api, view: v } = setup();
    await v.findByText("Bench press");
    await press(v, "coach-quick-edit-row-0-open");
    jest.spyOn(api, "swapClientProgrammeWorkout").mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "server", message: "x" },
    } as never);
    await press(v, "quick-edit-sheet-save");
    expect(v.getByTestId("quick-edit-sheet-error")).toBeTruthy();
    expect(leftAfterGerman(v)).toEqual([]);
    expect(v.getByText("Sam wählt das Gewicht")).toBeTruthy();
    expect(v.getByText("Änderung speichern")).toBeTruthy();
    expect(v.getByText("Rest des Programms von Sam")).toBeTruthy();
    backToEnglish();
    jest.spyOn(api, "swapClientProgrammeWorkout").mockResolvedValueOnce({
      ok: true,
      value: { nextKept: false, keptDifferent: 2 },
    } as never);
    await press(v, "quick-edit-sheet-save");
    await v.findByTestId("coach-quick-edit-notice");
    expect(leftAfterGerman(v)).toEqual([]);
    expect(
      v.getByText(
        "Gespeichert. 2 spätere Einheiten im Programm von Sam haben eine andere Version und wurden nicht geändert.",
      ),
    ).toBeTruthy();
  });
});
