import { setCurrentLanguage } from "@persistence/i18n";
import type { ReactNode } from "react";
import { Alert, BackHandler } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../../__tests__/coachLeftInEnglish";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import {
  clientWorkout,
  clientWorkoutRow,
} from "@/domain/models/__tests__/clientWorkoutFixtures";
import type { ClientWorkout } from "@/domain/models/clientWorkout";
import {
  draftOf,
  stepRest,
} from "@/domain/services/clientWorkoutDraft.service";
import type { ProgramDetail } from "@/domain/models/program";
import type { Adapters } from "@/shared/types";
import {
  useClientWorkoutEdit,
  type ClientWorkoutContext,
  type ClientWorkoutResult,
} from "@/state/client-workout-edit";
import { keptClientWorkouts } from "@/state/kept-client-workouts";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { CoachQuickEditContainer } from "@/ui/containers/coachClients/CoachQuickEditContainer";

const mockRouter = {
  back: jest.fn(),
  push: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(() => true),
};
let mockParams: Record<string, string> = {};
const mockSetOptions = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useRouter: () => mockRouter,
    useLocalSearchParams: () => mockParams,
    useNavigation: () => ({ setOptions: mockSetOptions }),
    useFocusEffect: (run: () => void) => useEffect(run, [run]),
  };
});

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

jest.mock("@/ui/components/workouts/AddExercisePopover", () => {
  const { Pressable: P, Text: T, View: V } = jest.requireActual("react-native");
  return {
    AddExercisePopover: (p: {
      visible: boolean;
      onClose: () => void;
      onAddExercises: (e: { id: string; name?: string }[]) => void;
      onAddSuperset: (e: { id: string; name?: string }[]) => void;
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
          <P
            onPress={() =>
              p.onAddSuperset([
                { id: "ex-fly", name: "Fly" },
                { id: "ex-dip", name: "Dip" },
              ])
            }
            testID="add-picker-superset"
          >
            <T>superset</T>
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

/** What the phone keeps across a restart. */
const disk = new Map<string, string>();

type Setup = {
  read?: ClientWorkout | null;
  online?: boolean;
  context?: Partial<ClientWorkoutContext>;
  params?: Record<string, string>;
  before?: (api: InMemoryApiAdapter) => void;
};

function setup(p: Setup = {}) {
  const api = new InMemoryApiAdapter();
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: "coach-1",
    email: "c@x.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const netInfo = new InMemoryNetInfoAdapter(p.online ?? true);
  const storage = new InMemoryStorageAdapter();
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo,
  };
  api.programDetail = JSON.parse(JSON.stringify(DETAIL)) as ProgramDetail;
  if (p.read !== null)
    api.clientWorkoutDetails.set("w-ub", p.read ?? clientWorkout());
  api.substitutes = {
    ...api.substitutes,
    best: [],
    others: [
      { id: "ex-db", name: "Incline DB curl" },
      { id: "ex-bench", name: "Bench press" },
    ] as never,
  };
  p.before?.(api);
  const editKey = p.context
    ? useClientWorkoutEdit.getState().begin({
        clientId: "c-sam",
        ask: null,
        origin: "training",
        ...p.context,
      })
    : null;
  mockParams = {
    id: "c-sam",
    name: "Sam Patel",
    workoutId: "w-ub",
    ...(editKey ? { editKey } : {}),
    ...p.params,
  };
  const view = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <CoachQuickEditContainer />
    </AdapterProvider>,
  );
  return { api, netInfo, storage, view, editKey };
}

type View = ReturnType<typeof setup>["view"];

async function press(view: View, testID: string) {
  await act(async () => {
    fireEvent.press(view.getByTestId(testID));
  });
}
const say = (view: View, testID: string) => {
  const flat = (c: unknown): string =>
    Array.isArray(c) ? c.map(flat).join("") : typeof c === "string" ? c : "";
  return flat(view.getByTestId(testID).props.children);
};
const takeResult = (key: string) => {
  let result: ReturnType<
    ReturnType<typeof useClientWorkoutEdit.getState>["takeResult"]
  > = null;
  act(() => {
    result = useClientWorkoutEdit.getState().takeResult(key);
  });
  return result as ClientWorkoutResult | null;
};
/** Lets the extra read of the programme's week land. */
const settle = () => act(async () => {});
const canSave = (view: View) =>
  !view.getByTestId("coach-quick-edit-save").props.accessibilityState?.disabled;

/** Swaps Cable curl (row 1) for Incline DB curl. */
async function swapCurl(view: View) {
  await view.findByText("Cable curl");
  await settle();
  await press(view, "coach-quick-edit-row-1-swap");
  await waitFor(() => view.getByTestId("swap-exercise-ex-db"));
  await press(view, "swap-exercise-ex-db");
  await press(view, "swap-exercise-confirm");
}

/** Presses a button of the last alert. */
async function answer(alert: jest.SpyInstance, text: string) {
  const buttons = alert.mock.calls.at(-1)![2] as {
    text: string;
    onPress?: () => void;
  }[];
  await act(async () => buttons.find((b) => b.text === text)!.onPress?.());
}

let alert: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  mockRouter.canGoBack.mockReturnValue(true);
  useClientWorkoutEdit.getState().reset();
  disk.clear();
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest
    .spyOn(AsyncStorage, "getItem")
    .mockImplementation(async (k) => disk.get(k) ?? null);
  jest.spyOn(AsyncStorage, "setItem").mockImplementation(async (k, v) => {
    disk.set(k, v);
  });
});
afterEach(() => {
  act(() => setCurrentLanguage("en"));
});

describe("a client's workout (C14b)", () => {
  it("shows each exercise's reps, rest and last time, with nothing to save", async () => {
    const { view } = setup();
    expect(await view.findByText("Bench press")).toBeTruthy();
    expect(say(view, "coach-quick-edit-eyebrow")).toBe("Sam Patel · Next");
    await waitFor(() =>
      expect(say(view, "coach-quick-edit-line")).toBe(
        "Lean bulk · week 6 · 3 exercises",
      ),
    );
    expect(say(view, "coach-quick-edit-row-0-planned")).toBe(
      "8, 6, 6 · Rest 2:30",
    );
    expect(say(view, "coach-quick-edit-row-0-detail")).toBe(
      "Last 92.5 kg × 8, 6, 6",
    );
    expect(say(view, "coach-quick-edit-row-1-detail")).toBe(
      "Last 20 kg × 12, 8",
    );
    expect(view.queryByTestId("coach-quick-edit-version")).toBeNull();
    expect(canSave(view)).toBe(false);
  });

  it("Quick edit, with no workout named, opens the client's next one", async () => {
    const { api, view } = setup({
      params: { workoutId: "" },
      before: (a) =>
        a.clientWorkouts.set("c-sam", {
          workouts: [
            clientWorkoutRow({ workoutId: "w-ua" }),
            clientWorkoutRow({ workoutId: "w-ub", isNext: true }),
          ],
          sharing: { workouts: true },
        }),
    });
    await view.findByText("Bench press");
    expect(api.clientWorkoutCalls).toEqual(["list:c-sam", "open:c-sam:w-ub"]);
  });

  it("says when nothing is assigned", async () => {
    const { view } = setup({ params: { workoutId: "" } });
    expect(await view.findByTestId("coach-quick-edit-empty")).toBeTruthy();
    expect(view.queryByTestId("coach-quick-edit-save")).toBeNull();
  });

  it("the week is left out when the programme can't be read", async () => {
    const { view } = setup({
      before: (a) => {
        jest.spyOn(a, "getProgram").mockResolvedValue({
          ok: false,
          error: { kind: "api", code: "unknown", message: "x" } as never,
        });
      },
    });
    await view.findByText("Bench press");
    expect(say(view, "coach-quick-edit-line")).toBe("Lean bulk · 3 exercises");
  });

  it("shows what the client asked in chat, and says Back from Messages", async () => {
    const { view } = setup({
      context: {
        origin: "messages",
        ask: {
          kind: "message",
          text: "Can I swap this?",
          exerciseName: "Cable curl",
        },
      },
    });
    await view.findByText("Bench press");
    expect(view.getByText("Sam asked about Cable curl")).toBeTruthy();
    expect(view.getByText("“Can I swap this?”")).toBeTruthy();
  });

  it("keeps the check-in's answers in view", async () => {
    const { view } = setup({
      context: {
        origin: "checkIns",
        ask: {
          kind: "checkIn",
          answers: [{ id: "q", prompt: "Any pain?", answer: "Elbow" }],
        },
      },
    });
    await view.findByText("Bench press");
    expect(view.getByText("Any pain?")).toBeTruthy();
    expect(view.getByText("Elbow")).toBeTruthy();
  });

  it("says when the client is training it now (C14k)", async () => {
    const { view } = setup({ read: clientWorkout({ trainingNow: true }) });
    expect(
      await view.findByText(
        "Sam is training this now. Your change starts the next time.",
      ),
    ).toBeTruthy();
    // Nor can the coach start a second one over it.
    expect(view.queryByTestId("coach-quick-edit-start")).toBeNull();
  });

  it("Start session runs this workout, until there's a change to save", async () => {
    const { view } = setup();
    await view.findByText("Cable curl");
    await press(view, "coach-quick-edit-start");
    expect(mockRouter.replace).toHaveBeenLastCalledWith({
      pathname: "/(app)/session",
      params: {
        workoutId: "w-ub",
        clientId: "c-sam",
        clientName: "Sam Patel",
        clientInitials: "SP",
      },
    });
    await press(view, "coach-quick-edit-row-1-open");
    await press(view, "quick-edit-add-set");
    await press(view, "quick-edit-sheet-done");
    expect(view.queryByTestId("coach-quick-edit-start")).toBeNull();
  });
});

describe("one exercise (C14c)", () => {
  it("steps sets, rest and the note; the list follows and Save opens up", async () => {
    const { view } = setup();
    await view.findByText("Cable curl");
    await press(view, "coach-quick-edit-row-1-open");
    expect(say(view, "quick-edit-last-time")).toBe("Last time 20 kg × 12, 8");
    expect(say(view, "quick-edit-client-note")).toBe(
      "Sam: “Elbow was sore, stopped early.”",
    );
    await press(view, "quick-edit-set-2-minus");
    await press(view, "quick-edit-add-set");
    await press(view, "quick-edit-rest-plus");
    await press(view, "quick-edit-add-note");
    fireEvent.changeText(view.getByTestId("quick-edit-note"), "Go slow");
    await press(view, "quick-edit-sheet-done");
    expect(view.queryByTestId("quick-edit-sheet")).toBeNull();
    expect(say(view, "coach-quick-edit-row-1-planned")).toBe(
      "12, 11, 11 · Rest 1:15",
    );
    expect(canSave(view)).toBe(true);
    // The note is there again next time.
    await press(view, "coach-quick-edit-row-1-open");
    expect(view.getByTestId("quick-edit-note").props.value).toBe("Go slow");
  });

  it("Remove set takes the last one off, says which, and leaves one", async () => {
    const { view } = setup();
    await view.findByText("Cable curl");
    await press(view, "coach-quick-edit-row-1-open");
    await press(view, "quick-edit-set-2-minus");
    fireEvent.press(view.getByLabelText("Remove set 2"));
    expect(view.queryByTestId("quick-edit-remove-set")).toBeNull();
    await press(view, "quick-edit-sheet-done");
    expect(say(view, "coach-quick-edit-row-1-planned")).toBe("12 · Rest 1:00");
    expect(canSave(view)).toBe(true);
  });

  it("a timed exercise steps in seconds", async () => {
    const { view } = setup();
    await view.findByText("Plank");
    await press(view, "coach-quick-edit-row-2-open");
    await press(view, "quick-edit-set-1-plus");
    expect(say(view, "quick-edit-set-2-reps")).toBe("50s");
    expect(view.getByLabelText("More time, set 1")).toBeTruthy();
  });

  it("removes exercises, but never the last one", async () => {
    const { view } = setup();
    await view.findByText("Plank");
    await press(view, "coach-quick-edit-row-2-open");
    await press(view, "quick-edit-remove");
    expect(view.queryByText("Plank")).toBeNull();
    await press(view, "coach-quick-edit-row-1-open");
    await press(view, "quick-edit-remove");
    await press(view, "coach-quick-edit-row-0-open");
    await press(view, "quick-edit-remove");
    expect(view.getAllByText("Bench press").length).toBeGreaterThan(0);
  });

  it("an added exercise opens to set its reps; several go straight in", async () => {
    const { view } = setup();
    await view.findByText("Bench press");
    await press(view, "coach-quick-edit-add");
    await press(view, "add-picker-unnamed");
    expect(say(view, "quick-edit-sheet-title")).toBe("Exercise");
    await press(view, "quick-edit-sheet-done");
    expect(say(view, "coach-quick-edit-row-3-planned")).toBe(
      "10, 10, 10 · Rest 1:30",
    );
    await press(view, "coach-quick-edit-add");
    await press(view, "add-picker-none");
    expect(view.queryByTestId("add-picker")).toBeNull();
    expect(view.queryByTestId("coach-quick-edit-row-4")).toBeNull();
  });
});

it("two added as a superset are saved as one", async () => {
  const { api, view } = setup();
  await view.findByText("Cable curl");
  await press(view, "coach-quick-edit-add");
  await press(view, "add-picker-superset");
  await press(view, "coach-quick-edit-save");
  await press(view, "save-change-save");
  const sent = api.saveClientWorkoutCalls[0]!.input.exercises.slice(-2);
  expect(sent.map((e) => e.exerciseId)).toEqual(["ex-fly", "ex-dip"]);
  expect(sent[0]!.supersetGroup).toEqual(expect.any(Number));
  expect(sent[1]!.supersetGroup).toBe(sent[0]!.supersetGroup);
});

/** The screen was told to close and, here, never does. */
async function expectOnlyBackWorks(view: View) {
  expect(view.queryByTestId("coach-quick-edit-start")).toBeNull();
  await press(view, "coach-quick-edit-row-1-open");
  await press(view, "coach-quick-edit-row-1-swap");
  await press(view, "coach-quick-edit-add");
  for (const sheet of [
    "quick-edit-sheet",
    "swap-exercise-sheet",
    "add-picker",
    "save-change-sheet",
  ])
    expect(view.queryByTestId(sheet)).toBeNull();
  // Not a dead page: swiping and Back still leave, and ask nothing.
  expect(mockSetOptions).toHaveBeenLastCalledWith({ gestureEnabled: true });
  await press(view, "coach-quick-edit-back");
  expect(alert).not.toHaveBeenCalled();
  expect(mockRouter.back).toHaveBeenCalledTimes(2);
}

describe("swapping (C14d)", () => {
  it("offers the close matches, not what's in the workout already", async () => {
    const { view } = setup();
    await view.findByText("Cable curl");
    await press(view, "coach-quick-edit-row-1-open");
    await press(view, "quick-edit-swap-exercise");
    await waitFor(() => view.getByTestId("swap-exercise-ex-db"));
    expect(say(view, "swap-exercise-title")).toBe("Swap Cable curl");
    expect(view.getByTestId("swap-exercise-matches")).toBeTruthy();
    expect(view.queryByTestId("swap-exercise-ex-bench")).toBeNull();
    await press(view, "swap-exercise-ex-db");
    await press(view, "swap-exercise-confirm");
    // Back on the exercise it was opened from, reps and all.
    expect(say(view, "quick-edit-sheet-title")).toBe("Incline DB curl");
    expect(say(view, "quick-edit-set-1-reps")).toBe("12");
    await press(view, "quick-edit-sheet-done");
    expect(say(view, "coach-quick-edit-row-1-detail")).toBe("Was Cable curl");
  });

  it("says which exercises the client did before", async () => {
    const { view } = setup({
      read: clientWorkout({ doneExerciseIds: ["ex-db"] }),
    });
    await view.findByText("Cable curl");
    await press(view, "coach-quick-edit-row-1-swap");
    await waitFor(() => view.getByTestId("swap-exercise-ex-db"));
    expect(view.getAllByText(/Sam did this before$/)).toHaveLength(1);
  });

  it("closing without a pick changes nothing", async () => {
    const { view } = setup();
    await view.findByText("Cable curl");
    await press(view, "coach-quick-edit-row-1-swap");
    await press(view, "swap-exercise-sheet-dismiss");
    expect(view.queryByTestId("swap-exercise-sheet")).toBeNull();
    // A sheet's own late close doesn't shut the next one.
    await press(view, "coach-quick-edit-row-1-open");
    await press(view, "swap-exercise-sheet-late-close");
    expect(view.getByTestId("quick-edit-sheet")).toBeTruthy();
    expect(canSave(view)).toBe(false);
  });

  it("searches the whole library, and says what each works", async () => {
    const { api, view } = setup();
    const search = jest.spyOn(api, "searchExercises");
    api.exercises = [
      {
        id: "ex-hammer",
        name: "Hammer curl",
        primaryMuscleGroupLabels: ["Biceps"],
        equipmentLabels: ["Dumbbell"],
      },
    ] as never;
    search.mockImplementation(async () => ({
      ok: true,
      value: { data: api.exercises } as never,
    }));
    await view.findByText("Cable curl");
    await press(view, "coach-quick-edit-row-1-swap");
    fireEvent.changeText(view.getByTestId("swap-exercise-search"), "ham");
    await waitFor(() => view.getByTestId("swap-exercise-ex-hammer"));
    expect(view.getByText("Biceps · Dumbbell")).toBeTruthy();
    expect(view.queryByTestId("swap-exercise-matches")).toBeNull();
    search.mockResolvedValue({ ok: true, value: { data: [] } as never });
    fireEvent.changeText(view.getByTestId("swap-exercise-search"), "zzz");
    expect(await view.findByText("No exercises found")).toBeTruthy();
  });

  it("a failed read says so and can be tried again", async () => {
    const { api, view } = setup();
    await view.findByText("Cable curl");
    const read = jest
      .spyOn(api, "getExerciseSubstitutes")
      .mockResolvedValueOnce({ ok: false, error: {} as never });
    await press(view, "coach-quick-edit-row-1-swap");
    await view.findByTestId("swap-exercise-failed");
    await press(view, "swap-exercise-retry");
    await waitFor(() => view.getByTestId("swap-exercise-ex-db"));
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe("saving (C14e)", () => {
  it("this client from now on is picked; the whole list goes, then back", async () => {
    const { api, view } = setup();
    await swapCurl(view);
    await press(view, "coach-quick-edit-save");
    expect(say(view, "save-change-summary")).toBe(
      "Cable curl becomes Incline DB curl",
    );
    expect(
      view.getByTestId("save-change-client").props.accessibilityState.checked,
    ).toBe(true);
    await press(view, "save-change-also-ex-curl:w-ua");
    await press(view, "save-change-save");
    expect(api.saveClientWorkoutCalls).toHaveLength(1);
    const { clientId, workoutId, input } = api.saveClientWorkoutCalls[0]!;
    expect([clientId, workoutId]).toEqual(["c-sam", "w-ub"]);
    expect(input).toMatchObject({ revision: "rev-1", scope: "client" });
    expect(input.exercises.map((e) => e.exerciseId)).toEqual([
      "ex-bench",
      "ex-db",
      "ex-plank",
    ]);
    expect(input.alsoSwap).toEqual([
      {
        fromExerciseId: "ex-curl",
        toExerciseId: "ex-db",
        workoutIds: ["w-ua"],
      },
    ]);
    expect(input).not.toHaveProperty("replyFollows");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("Everyone never carries the client's other swaps, even one ticked before", async () => {
    const { api, view } = setup();
    await swapCurl(view);
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-also-ex-curl:w-ua");
    await press(view, "save-change-everyone");
    expect(view.queryByTestId("save-change-also-ex-curl:w-ua")).toBeNull();
    expect(view.getByText("Change for 3 clients")).toBeTruthy();
    await press(view, "save-change-save");
    expect(api.saveClientWorkoutCalls[0]!.input.scope).toBe("everyone");
    expect(api.saveClientWorkoutCalls[0]!.input).not.toHaveProperty("alsoSwap");
  });

  it("from a message: the reply follows, and chat hears what changed", async () => {
    const changes = [
      { kind: "edited" as const, exerciseId: "ex-curl", name: "Cable curl" },
    ];
    const { api, view, editKey } = setup({
      context: { origin: "messages", ask: { kind: "message", text: "Sore" } },
      before: (a) => {
        a.savedClientWorkout = { workoutId: "w-sam", name: "Upper B", changes };
      },
    });
    await swapCurl(view);
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-next");
    await press(view, "save-change-save");
    expect(api.saveClientWorkoutCalls[0]!.input.replyFollows).toBe(true);
    expect(takeResult(editKey!)).toEqual({
      clientId: "c-sam",
      changeId: "change-1",
      workoutId: "w-sam",
      workoutName: "Upper B",
      scope: "next",
      changes,
    });
  });

  it("Everyone is never picked for the coach", async () => {
    const all = clientWorkout();
    const off = { available: false, reason: null };
    const { view } = setup({
      read: clientWorkout({
        reach: { ...all.reach, fromNowOn: off, nextTime: off },
      }),
    });
    await swapCurl(view);
    await press(view, "coach-quick-edit-save");
    const save = () =>
      view.getByTestId("save-change-save").props.accessibilityState?.disabled;
    expect(save()).toBe(true);
    await press(view, "save-change-everyone");
    expect(save()).toBe(false);
  });

  it("a 409 asks for the latest, which loads without the old change", async () => {
    const { api, view } = setup();
    await swapCurl(view);
    api.clientWorkoutSaveFailures = [
      { kind: "api", code: "conflict", message: "", status: 409 } as never,
    ];
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-save");
    expect(view.queryByTestId("save-change-sheet")).toBeNull();
    expect(view.getByTestId("coach-quick-edit-banner")).toBeTruthy();
    expect(canSave(view)).toBe(false);
    expect(mockRouter.back).not.toHaveBeenCalled();
    await press(view, "coach-quick-edit-banner-action");
    expect(await view.findByText("Cable curl")).toBeTruthy();
    expect(view.queryByTestId("coach-quick-edit-banner")).toBeNull();
  });

  it("a 422 lands on the exercise it names", async () => {
    const { api, view } = setup();
    await swapCurl(view);
    api.clientWorkoutSaveFailures = [
      {
        kind: "api",
        code: "validation",
        message: "",
        status: 422,
        serverCode: "exercise_not_found",
        exerciseIds: ["ex-db"],
      } as never,
    ];
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-save");
    expect(view.getByTestId("coach-quick-edit-row-1-error")).toBeTruthy();
    expect(view.queryByTestId("coach-quick-edit-row-0-error")).toBeNull();
  });

  it("any other failure keeps the sheet and the change", async () => {
    const { api, view } = setup();
    await swapCurl(view);
    api.clientWorkoutSaveFailures = [
      { kind: "api", code: "server", message: "", status: 500 } as never,
    ];
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-save");
    expect(say(view, "save-change-error")).toBe(
      "Couldn’t save. Your changes are still here.",
    );
    await press(view, "save-change-save");
    expect(api.saveClientWorkoutCalls).toHaveLength(2);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("the next time being over leaves the change, and the other choices", async () => {
    const all = clientWorkout();
    const { api, view } = setup();
    await swapCurl(view);
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-next");
    // The client did that one meanwhile; the workout itself hasn't changed.
    api.clientWorkoutDetails.set(
      "w-ub",
      clientWorkout({
        reach: {
          ...all.reach,
          nextTime: { available: false, reason: "no_open_workout" },
        },
      }),
    );
    api.clientWorkoutSaveFailures = [
      {
        kind: "api",
        code: "conflict",
        message: "",
        status: 409,
        serverCode: "reach_unavailable",
      } as never,
    ];
    await press(view, "save-change-save");
    expect(view.queryByTestId("coach-quick-edit-banner")).toBeNull();
    expect(view.queryByTestId("save-change-next")).toBeNull();
    expect(
      view.getByText("Couldn’t save. Your changes are still here."),
    ).toBeTruthy();
    await press(view, "save-change-save");
    expect(api.saveClientWorkoutCalls.map((c) => c.input.scope)).toEqual([
      "next",
      "client",
    ]);
    expect(api.saveClientWorkoutCalls[1]!.input.exercises).toEqual(
      api.saveClientWorkoutCalls[0]!.input.exercises,
    );
  });

  it("once saved, there's nothing to press but Back until it closes", async () => {
    const { api, view } = setup();
    await swapCurl(view);
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-save");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(canSave(view)).toBe(false);
    await expectOnlyBackWorks(view);
    expect(api.saveClientWorkoutCalls).toHaveLength(1);
  });

  it("signal lost as it closes doesn't keep what was just saved", async () => {
    const { netInfo, view } = setup();
    await swapCurl(view);
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-save");
    await act(async () => netInfo.setConnected(false));
    expect(
      await keptClientWorkouts.read("coach-1", "c-sam", ["w-ub"]),
    ).toBeNull();
  });

  it("a workout that left the plan meanwhile can't be saved", async () => {
    const { api, view } = setup();
    await swapCurl(view);
    api.clientWorkoutSaveFailures = [
      {
        kind: "api",
        code: "not_found",
        message: "",
        status: 404,
        serverCode: "workout_not_on_plan",
      } as never,
    ];
    api.clientWorkoutDetails.clear();
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-save");
    expect(view.getByTestId("coach-quick-edit-problem")).toBeTruthy();
    expect(view.queryByTestId("coach-quick-edit-save")).toBeNull();
  });
});

describe("the client's own version (C14f)", () => {
  const theirs = () =>
    clientWorkout({
      version: "ongoing",
      differences: [
        {
          kind: "swapped",
          from: { exerciseId: "ex-fly", name: "Fly" },
          to: { exerciseId: "ex-bench", name: "Bench press" },
        },
      ],
    });

  /** Opened by the version's own id, which only the server's answer replaces. */
  const openTheirs = (): Setup => {
    const read = theirs();
    return {
      read: null,
      params: { workoutId: "w-sam" },
      before: (a) => {
        a.clientWorkoutDetails.set("w-sam", {
          ...read,
          workout: { ...read.workout, id: "w-sam" },
          library: { ...read.library!, workoutId: "w-ub" },
        });
        a.savedClientWorkout = { workoutId: "w-ub", name: "Upper B" };
      },
    };
  };
  const libraryAgain = (api: InMemoryApiAdapter) => {
    api.clientWorkoutDetails.delete("w-sam");
    api.clientWorkoutDetails.set("w-ub", clientWorkout());
  };

  it("says how it differs, and goes back to the Library copy once confirmed", async () => {
    // Their version and the Library copy have ids of their own, and the old one
    // isn't on the plan once it's removed.
    const { api, view, editKey } = setup({
      ...openTheirs(),
      context: {},
    });
    await view.findByText("Cable curl");
    expect(view.getByText("Sam’s version")).toBeTruthy();
    expect(say(view, "coach-quick-edit-row-0-detail")).toBe("Was Fly");
    await press(view, "coach-quick-edit-back-to-library");
    expect(api.removeClientWorkoutVersionCalls).toEqual([]);
    // It removes their version: an outside tap is Cancel, never that.
    expect(alert.mock.calls.at(-1)![2]).toContainEqual(
      expect.objectContaining({
        text: "Go back to the Library copy",
        style: "destructive",
      }),
    );
    await act(async () => alert.mock.calls.at(-1)![3].onDismiss());
    expect(api.removeClientWorkoutVersionCalls).toEqual([]);
    libraryAgain(api);
    await answer(alert, "Go back to the Library copy");
    expect(api.removeClientWorkoutVersionCalls).toEqual([
      { clientId: "c-sam", workoutId: "w-sam", input: { revision: "rev-1" } },
    ]);
    await waitFor(() =>
      expect(view.queryByTestId("coach-quick-edit-version")).toBeNull(),
    );
    expect(await view.findByText("Bench press")).toBeTruthy();
    await settle();
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(view.queryByTestId("coach-quick-edit-problem")).toBeNull();
    // One read of each: nothing asks for the old one again.
    expect(api.clientWorkoutCalls).toEqual([
      "open:c-sam:w-sam",
      "open:c-sam:w-ub",
    ]);
    expect(takeResult(editKey!)).toMatchObject({
      changeId: "change-1",
      workoutId: "w-ub",
    });
  });

  it("from a check-in, going back also loads the Library copy", async () => {
    const { api, view } = setup({
      ...openTheirs(),
      context: {
        origin: "checkIns",
        ask: { kind: "checkIn", answers: [] } as never,
      },
    });
    await view.findByText("Cable curl");
    await press(view, "coach-quick-edit-back-to-library");
    libraryAgain(api);
    await answer(alert, "Go back to the Library copy");
    await waitFor(() =>
      expect(view.queryByTestId("coach-quick-edit-version")).toBeNull(),
    );
    expect(await view.findByText("Bench press")).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  /** Went back to the Library copy, then edited that with no signal. */
  async function keptAfterGoingBack() {
    const { api, netInfo, view } = setup(openTheirs());
    await view.findByText("Cable curl");
    await press(view, "coach-quick-edit-back-to-library");
    libraryAgain(api);
    await answer(alert, "Go back to the Library copy");
    await waitFor(() =>
      expect(view.queryByTestId("coach-quick-edit-version")).toBeNull(),
    );
    await view.findByText("Cable curl");
    act(() => netInfo.setConnected(false));
    await swapCurl(view);
    view.unmount();
  }
  /** By the id of the version it was made on, or the Library copy's. */
  const keptOnLibrary = () =>
    keptClientWorkouts.read("coach-1", "c-sam", ["w-ub"]);

  it("an edit kept after going back is found from a list with the old id", async () => {
    await keptAfterGoingBack();
    const { view } = setup({
      online: false,
      params: { workoutId: "w-sam" },
      before: (a) => {
        a.clientWorkoutFailures = [
          { kind: "api", code: "network", message: "" } as never,
        ];
      },
    });
    expect(await view.findByText("Incline DB curl")).toBeTruthy();
  });

  it("the old id being gone opens the workout the kept edit was made on", async () => {
    await keptAfterGoingBack();
    // Back online; the old id isn't on the plan, the Library copy is.
    const { api, view } = setup({ params: { workoutId: "w-sam" } });
    expect(await view.findByText("Incline DB curl")).toBeTruthy();
    expect(view.queryByTestId("coach-quick-edit-problem")).toBeNull();
    expect(await keptOnLibrary()).not.toBeNull();
    // Nothing changed on the server since, so it can be saved: to the live one.
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-save");
    expect(api.saveClientWorkoutCalls[0]!.workoutId).toBe("w-ub");
    expect(await keptOnLibrary()).toBeNull();
  });

  it("load latest stays on the live workout, not the id that's gone", async () => {
    await keptAfterGoingBack();
    const { view } = setup({
      params: { workoutId: "w-sam" },
      read: clientWorkout({ revision: "rev-2" }),
    });
    expect(await view.findByText("Incline DB curl")).toBeTruthy();
    await press(view, "coach-quick-edit-banner-action");
    expect(await view.findByText("Cable curl")).toBeTruthy();
    expect(view.queryByTestId("coach-quick-edit-problem")).toBeNull();
  });

  it("their version being gone while saving moves the change to the Library copy", async () => {
    const { api, view } = setup(openTheirs());
    await swapCurl(view);
    libraryAgain(api);
    api.clientWorkoutDetails.set("w-ub", clientWorkout({ revision: "rev-2" }));
    api.clientWorkoutSaveFailures = [
      {
        kind: "api",
        code: "not_found",
        message: "",
        status: 404,
        serverCode: "workout_not_on_plan",
      } as never,
    ];
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-save");
    // Shown, but not saved over the Library copy without a look.
    expect(await view.findByText("Incline DB curl")).toBeTruthy();
    expect(view.queryByTestId("coach-quick-edit-problem")).toBeNull();
    expect(canSave(view)).toBe(false);
    expect(await keptOnLibrary()).not.toBeNull();
  });

  it("the kept edit goes only when its own workout is gone too", async () => {
    await keptAfterGoingBack();
    const down = { kind: "api", code: "server", message: "", status: 500 };
    const gone = {
      kind: "api",
      code: "not_found",
      message: "",
      status: 404,
      serverCode: "workout_not_on_plan",
    };
    // The old one is gone, and the live one couldn't be read: kept.
    const first = setup({
      params: { workoutId: "w-sam" },
      before: (a) => {
        a.clientWorkoutFailures = [gone, down] as never;
      },
    });
    await first.view.findByTestId("coach-quick-edit-problem");
    expect(await keptOnLibrary()).not.toBeNull();
    first.view.unmount();

    const both = setup({ read: null, params: { workoutId: "w-sam" } });
    await both.view.findByTestId("coach-quick-edit-problem");
    expect(await keptOnLibrary()).toBeNull();
  });

  it("from a message, going back is the one change the reply is about", async () => {
    const { api, view, editKey } = setup({
      read: theirs(),
      context: { origin: "messages", ask: { kind: "message", text: "Sore" } },
    });
    await view.findByText("Cable curl");
    await press(view, "coach-quick-edit-back-to-library");
    await answer(alert, "Go back to the Library copy");
    expect(api.removeClientWorkoutVersionCalls[0]!.input.replyFollows).toBe(
      true,
    );
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(takeResult(editKey!)).toMatchObject({
      changeId: "change-1",
      scope: "client",
    });
  });

  it("nothing can be edited while going back is on its way", async () => {
    const { api, view } = setup(openTheirs());
    await view.findByText("Cable curl");
    const remove = api.removeClientWorkoutVersion.bind(api);
    let answered = () => {};
    api.removeClientWorkoutVersion = async (...args) => {
      await new Promise<void>((resolve) => (answered = resolve));
      return remove(...args);
    };
    await press(view, "coach-quick-edit-back-to-library");
    await answer(alert, "Go back to the Library copy");
    await press(view, "coach-quick-edit-row-1-open");
    await press(view, "coach-quick-edit-row-1-swap");
    await press(view, "coach-quick-edit-add");
    expect(view.queryByTestId("quick-edit-sheet")).toBeNull();
    expect(view.queryByTestId("swap-exercise-sheet")).toBeNull();
    expect(view.queryByTestId("add-picker")).toBeNull();
    libraryAgain(api);
    await act(async () => answered());
    expect(await view.findByText("Bench press")).toBeTruthy();
    await press(view, "coach-quick-edit-row-1-open");
    expect(view.getByTestId("quick-edit-sheet")).toBeTruthy();
  });

  /** Holds the next drop open until told how it ends. */
  function holdDrop() {
    const drop = keptClientWorkouts.drop;
    let end = (_: "done" | "failed") => {};
    jest
      .spyOn(keptClientWorkouts, "drop")
      .mockImplementationOnce(async (...args) => {
        const how = await new Promise((resolve) => (end = resolve));
        if (how === "failed") throw new Error("storage");
        return drop(...args);
      });
    return (how: "done" | "failed") => act(async () => end(how));
  }
  const expectNothingToPress = (view: View) => {
    for (const id of ["row-1-open", "row-1-swap", "add", "start"])
      expect(view.queryByTestId(`coach-quick-edit-${id}`)).toBeNull();
    expect(view.queryByTestId("coach-quick-edit-back-to-library")).toBeNull();
    expect(view.queryByTestId("coach-quick-edit-banner-action")).toBeNull();
  };

  it("the removed version is gone from the screen before the next one loads", async () => {
    const { api, view } = setup(openTheirs());
    await view.findByText("Cable curl");
    const end = holdDrop();
    await press(view, "coach-quick-edit-back-to-library");
    libraryAgain(api);
    await answer(alert, "Go back to the Library copy");
    expect(api.removeClientWorkoutVersionCalls).toHaveLength(1);
    expectNothingToPress(view);
    await end("done");
    expect(await view.findByText("Bench press")).toBeTruthy();
    expect(view.getByTestId("coach-quick-edit-start")).toBeTruthy();
    expect(api.removeClientWorkoutVersionCalls).toHaveLength(1);
  });

  it("load latest shows nothing to edit while the old change is dropped", async () => {
    const { api, view } = setup();
    await swapCurl(view);
    api.clientWorkoutSaveFailures = [
      { kind: "api", code: "conflict", message: "", status: 409 } as never,
    ];
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-save");
    const end = holdDrop();
    await press(view, "coach-quick-edit-banner-action");
    expectNothingToPress(view);
    await end("done");
    expect(await view.findByText("Cable curl")).toBeTruthy();
  });

  it("a drop and a read that both fail end in Try again, not loading", async () => {
    const { api, view } = setup(openTheirs());
    await view.findByText("Cable curl");
    const end = holdDrop();
    await press(view, "coach-quick-edit-back-to-library");
    libraryAgain(api);
    await answer(alert, "Go back to the Library copy");
    api.clientWorkoutFailures = [
      { kind: "api", code: "server", message: "", status: 500 } as never,
    ];
    await end("failed");
    expect(await view.findByTestId("coach-quick-edit-problem")).toBeTruthy();
    await press(view, "coach-quick-edit-problem-action");
    expect(await view.findByText("Bench press")).toBeTruthy();
  });

  it("back on the Library copy from a message, there's nothing to press but Back", async () => {
    const { api, view } = setup({
      ...openTheirs(),
      context: { origin: "messages", ask: { kind: "message", text: "Sore" } },
    });
    await view.findByText("Cable curl");
    await press(view, "coach-quick-edit-back-to-library");
    await answer(alert, "Go back to the Library copy");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    alert.mockClear();
    await press(view, "coach-quick-edit-back-to-library");
    expect(alert).not.toHaveBeenCalled();
    await expectOnlyBackWorks(view);
    expect(api.removeClientWorkoutVersionCalls).toHaveLength(1);
  });

  it("a failed way back says so and stays; a 409 asks for the latest", async () => {
    const { api, view } = setup({ read: theirs() });
    await view.findByText("Cable curl");
    api.clientWorkoutSaveFailures = [
      { kind: "api", code: "server", message: "", status: 500 } as never,
      { kind: "api", code: "conflict", message: "", status: 409 } as never,
    ];
    await press(view, "coach-quick-edit-back-to-library");
    await answer(alert, "Go back to the Library copy");
    expect(alert).toHaveBeenCalledTimes(2);
    await press(view, "coach-quick-edit-back-to-library");
    await answer(alert, "Go back to the Library copy");
    expect(alert).toHaveBeenCalledTimes(3);
    expect(view.getByTestId("coach-quick-edit-banner")).toBeTruthy();
  });

  it("no way back once the Library copy is gone", async () => {
    const { view } = setup({ read: { ...theirs(), library: null } });
    await view.findByText("Cable curl");
    expect(view.getByTestId("coach-quick-edit-version")).toBeTruthy();
    expect(view.queryByTestId("coach-quick-edit-back-to-library")).toBeNull();
  });
});

describe("no signal (C14l)", () => {
  it("keeps the change, waits, and never saves by itself", async () => {
    const first = setup();
    await first.view.findByText("Cable curl");
    act(() => first.netInfo.setConnected(false));
    await swapCurl(first.view);
    expect(
      first.view.getByText(
        "You’re offline. Your change is kept here. Save it when you’re back.",
      ),
    ).toBeTruthy();
    expect(canSave(first.view)).toBe(false);
    // Nothing is lost by leaving, so nothing is asked.
    await press(first.view, "coach-quick-edit-back");
    expect(alert).not.toHaveBeenCalled();
    expect(mockRouter.back).toHaveBeenCalled();
    first.view.unmount();

    // Still offline later: the kept change opens without a read.
    const failing = { kind: "api", code: "network", message: "" } as never;
    const second = setup({
      online: false,
      before: (a) => {
        a.clientWorkoutFailures = [failing];
      },
    });
    expect(await second.view.findByText("Incline DB curl")).toBeTruthy();
    expect(canSave(second.view)).toBe(false);
    // Back online: Save opens up, and only the coach's press sends it.
    act(() => second.netInfo.setConnected(true));
    await waitFor(() => expect(canSave(second.view)).toBe(true));
    expect(second.api.saveClientWorkoutCalls).toEqual([]);
    await press(second.view, "coach-quick-edit-save");
    await press(second.view, "save-change-save");
    expect(second.api.saveClientWorkoutCalls).toHaveLength(1);
    expect(
      await keptClientWorkouts.read("coach-1", "c-sam", ["w-ub"]),
    ).toBeNull();
  });

  async function keptOffline() {
    const s = setup();
    await s.view.findByText("Cable curl");
    act(() => s.netInfo.setConnected(false));
    await swapCurl(s.view);
    await waitFor(async () =>
      expect(
        await keptClientWorkouts.read("coach-1", "c-sam", ["w-ub"]),
      ).not.toBeNull(),
    );
    s.view.unmount();
  }

  it("a workout that moved on meanwhile: the change shows, but can't be saved over it", async () => {
    await keptOffline();
    const { view } = setup({ read: clientWorkout({ revision: "rev-2" }) });
    expect(await view.findByText("Incline DB curl")).toBeTruthy();
    expect(canSave(view)).toBe(false);
    await press(view, "coach-quick-edit-banner-action");
    expect(await view.findByText("Cable curl")).toBeTruthy();
    expect(
      await keptClientWorkouts.read("coach-1", "c-sam", ["w-ub"]),
    ).toBeNull();
  });

  it("is still found when the client got their own version meanwhile", async () => {
    await keptOffline();
    const theirs = clientWorkout();
    const { view } = setup({
      params: { workoutId: "w-sam" },
      read: clientWorkout({
        revision: "rev-2",
        version: "ongoing",
        workout: { ...theirs.workout, id: "w-sam" },
        library: { ...theirs.library!, workoutId: "w-ub" },
      }),
      before: (a) =>
        a.clientWorkoutDetails.set(
          "w-sam",
          a.clientWorkoutDetails.get("w-ub")!,
        ),
    });
    expect(await view.findByText("Incline DB curl")).toBeTruthy();
    expect(canSave(view)).toBe(false);
    await press(view, "coach-quick-edit-banner-action");
    expect(await view.findByText("Cable curl")).toBeTruthy();
    expect(
      await keptClientWorkouts.read("coach-1", "c-sam", ["w-ub", "w-sam"]),
    ).toBeNull();
  });

  it("is still found when their version was removed meanwhile", async () => {
    const read = clientWorkout();
    const [bench, curl, ...rest] = draftOf(read.workout);
    await keptClientWorkouts.keep("coach-1", {
      clientId: "c-sam",
      read: {
        ...read,
        revision: "rev-0",
        version: "ongoing",
        workout: { ...read.workout, id: "w-sam" },
        library: { ...read.library!, workoutId: "w-ub" },
      },
      week: 6,
      exercises: [bench!, stepRest(curl!, 1), ...rest],
    });
    const { view } = setup();
    expect(await view.findByText("12, 12 · Rest 1:15")).toBeTruthy();
    expect(canSave(view)).toBe(false);
    await press(view, "coach-quick-edit-banner-action");
    await waitFor(() =>
      expect(view.queryByTestId("coach-quick-edit-banner")).toBeNull(),
    );
    expect(view.queryByText("12, 12 · Rest 1:15")).toBeNull();
  });

  it("a change undone after a failed read is forgotten, signal or not", async () => {
    const read = clientWorkout();
    const [bench, curl, ...rest] = draftOf(read.workout);
    await keptClientWorkouts.keep("coach-1", {
      clientId: "c-sam",
      read,
      week: 6,
      exercises: [bench!, stepRest(curl!, 1), ...rest],
    });
    const { view } = setup({
      before: (a) => {
        a.clientWorkoutFailures = [
          { kind: "api", code: "network", message: "" } as never,
        ];
      },
    });
    expect(await view.findByText("12, 12 · Rest 1:15")).toBeTruthy();
    await press(view, "coach-quick-edit-row-1-open");
    await press(view, "quick-edit-rest-minus");
    expect(
      await keptClientWorkouts.read("coach-1", "c-sam", ["w-ub"]),
    ).toBeNull();
  });

  it("isn't kept once the client has gone", async () => {
    await keptOffline();
    const refused = {
      kind: "api",
      code: "forbidden",
      message: "",
      status: 403,
      serverCode: "not_your_client",
    } as never;
    const { view } = setup({
      before: (a) => {
        a.clientWorkoutFailures = [refused];
      },
    });
    expect(await view.findByTestId("coach-quick-edit-problem")).toBeTruthy();
    expect(view.queryByText("Incline DB curl")).toBeNull();
    expect(
      await keptClientWorkouts.read("coach-1", "c-sam", ["w-ub"]),
    ).toBeNull();
  });

  it.each(["training_plan_off", undefined])(
    "stays when they're still a client (%s)",
    async (serverCode) => {
      await keptOffline();
      const refused = {
        kind: "api",
        code: "forbidden",
        message: "",
        status: 403,
        serverCode,
      } as never;
      const opened = setup({
        before: (a) => {
          a.clientWorkoutFailures = [refused];
        },
      });
      await opened.view.findByTestId("coach-quick-edit-problem");
      opened.view.unmount();
      // Refused while saving it is no different.
      const saving = setup();
      await saving.view.findByText("Incline DB curl");
      saving.api.clientWorkoutSaveFailures = [refused];
      await press(saving.view, "coach-quick-edit-save");
      await press(saving.view, "save-change-save");
      expect(saving.view.getByTestId("coach-quick-edit-problem")).toBeTruthy();
      expect(
        await keptClientWorkouts.read("coach-1", "c-sam", ["w-ub"]),
      ).not.toBeNull();
    },
  );

  it("looking without changing keeps it", async () => {
    await keptOffline();
    const { view } = setup({ online: false });
    await view.findByText("Incline DB curl");
    await press(view, "coach-quick-edit-row-1-swap");
    // The original is on offer again, now that it isn't in the workout.
    fireEvent.changeText(view.getByTestId("swap-exercise-search"), "");
    await press(view, "swap-exercise-sheet-dismiss");
    await press(view, "coach-quick-edit-row-1-open");
    await press(view, "quick-edit-sheet-done");
    expect(
      await keptClientWorkouts.read("coach-1", "c-sam", ["w-ub"]),
    ).not.toBeNull();
  });

  it("signal lost while saving keeps it too", async () => {
    const { api, view } = setup();
    await swapCurl(view);
    api.clientWorkoutSaveFailures = [
      { kind: "api", code: "network", message: "" } as never,
    ];
    await press(view, "coach-quick-edit-save");
    await press(view, "save-change-save");
    expect(view.getByTestId("save-change-error")).toBeTruthy();
    expect(
      (await keptClientWorkouts.read("coach-1", "c-sam", ["w-ub"]))
        ?.exercises[1]!.name,
    ).toBe("Incline DB curl");
  });
});

describe("leaving and problems", () => {
  it("asks before losing a change, by the button or Android's back", async () => {
    const listen = jest.spyOn(BackHandler, "addEventListener");
    const { view } = setup();
    await view.findByText("Cable curl");
    const androidBack = () =>
      (listen.mock.calls.at(-1)![1] as () => boolean | null | undefined)();
    expect(androidBack()).toBe(false);
    await swapCurl(view);
    expect(mockSetOptions).toHaveBeenLastCalledWith({ gestureEnabled: false });
    await press(view, "coach-quick-edit-back");
    expect(alert.mock.calls[0]!.slice(0, 2)).toEqual([
      "Leave without saving?",
      "Your change to Upper B will be lost.",
    ]);
    expect(mockRouter.back).not.toHaveBeenCalled();
    let handled: boolean | null | undefined;
    act(() => {
      handled = androidBack();
    });
    expect(handled).toBe(true);
    // An outside tap keeps editing.
    await act(async () => alert.mock.calls.at(-1)![3].onDismiss());
    expect(mockRouter.back).not.toHaveBeenCalled();
    await answer(alert, "Leave");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("with nothing behind it, goes to the client's training", async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    const { view } = setup();
    await view.findByText("Cable curl");
    await press(view, "coach-quick-edit-back");
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: "/(app)/clients/[id]",
      params: { id: "c-sam", tab: "training" },
    });
  });

  it("a workout off the plan keeps the question and shows their training", async () => {
    const { view } = setup({
      read: null,
      params: { workoutName: "Upper B" },
      context: { origin: "messages", ask: { kind: "message", text: "Help" } },
    });
    expect(
      await view.findByText("Upper B isn’t on Sam’s plan any more"),
    ).toBeTruthy();
    expect(view.getByText("“Help”")).toBeTruthy();
    await press(view, "coach-quick-edit-problem-action");
    expect(mockRouter.replace).toHaveBeenCalledWith(
      expect.objectContaining({
        params: { id: "c-sam", tab: "training", name: "Sam Patel" },
      }),
    );
  });

  it("a failed read can be tried again", async () => {
    const { view } = setup({
      before: (a) => {
        a.clientWorkoutFailures = [
          { kind: "api", code: "server", message: "", status: 500 } as never,
        ];
      },
    });
    await view.findByTestId("coach-quick-edit-problem");
    await press(view, "coach-quick-edit-problem-action");
    expect(await view.findByText("Bench press")).toBeTruthy();
  });

  it("a failed list says so when no workout was named", async () => {
    const { view } = setup({
      params: { workoutId: "" },
      before: (a) => {
        a.clientWorkoutFailures = [
          { kind: "api", code: "server", message: "", status: 500 } as never,
        ];
      },
    });
    expect(await view.findByTestId("coach-quick-edit-problem")).toBeTruthy();
  });

  it("reads in German on every sheet", async () => {
    const { view } = setup({ read: clientWorkout({ trainingNow: true }) });
    await view.findByText("Bench press");
    const left = () => leftAfterGerman(view);
    expect(left()).toEqual([]);
    for (const open of [
      "coach-quick-edit-row-1-open",
      "quick-edit-swap-exercise",
    ]) {
      backToEnglish();
      await press(view, open);
      expect(left()).toEqual([]);
    }
  });
});
