import { act, fireEvent, waitFor } from "@testing-library/react-native";
import React from "react";
import { Alert } from "react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Exercise } from "@/domain/models/exercise";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { WorkoutCreatorContainer } from "@/ui/containers/WorkoutCreatorContainer";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { settleDelay } from "../../../../__tests__/settle";
import {
  safeAnswer,
  type PopUpButton,
} from "@/ui/components/foundation/popUpQueue";

const buildExercise = (overrides: Partial<Exercise> = {}): Exercise => ({
  id: overrides.id ?? "ex-1",
  name: overrides.name ?? "Bench Press",
  description: null,
  instructions: null,
  category: "strength",
  difficulty: "intermediate",
  primaryMuscleGroups: [],
  secondaryMuscleGroups: [],
  equipment: [],
  primaryMuscleGroupLabels: ["Chest"],
  secondaryMuscleGroupLabels: [],
  equipmentLabels: ["Barbell"],
  videoUrl: null,
  thumbnailUrl: null,
  isCustom: false,
  createdBy: null,
  ...overrides,
});

function makeAdapters(
  api: InMemoryApiAdapter,
  storage: InMemoryStorageAdapter,
): Adapters {
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: "user-1",
    email: "u@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    signInWithEmail: jest.fn(),
    signUpWithEmail: jest.fn(),
    signInWithOAuth: jest.fn(),
    signOut: jest.fn(),
    getSession: jest.fn(async () => ok(session)),
    // Fire the auth-state callback synchronously at registration —
    // see SwapExercisePopover.test.tsx for the full rationale (CI
    // flake from deferred-via-setTimeout setState racing with test-
    // library polling).
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    resetPassword: jest.fn(),
    refreshSession: jest.fn(),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  return {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  };
}

function withAdapters(adapters: Adapters, ui: React.ReactElement) {
  return <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>;
}

const mockRouterBack = jest.fn();
const mockRouterPush = jest.fn();
const mockUseLocalSearchParams = jest.fn(() => ({}) as Record<string, string>);
jest.mock("expo-router", () => ({
  __esModule: true,
  router: {
    back: (...args: unknown[]) => mockRouterBack(...args),
    push: (...args: unknown[]) => mockRouterPush(...args),
  },
  useRouter: () => ({
    back: (...args: unknown[]) => mockRouterBack(...args),
    push: (...args: unknown[]) => mockRouterPush(...args),
  }),
  useLocalSearchParams: () => mockUseLocalSearchParams(),
}));

describe("WorkoutCreatorContainer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // clearAllMocks preserves mockReturnValue implementations — reset the
    // route params to the athlete default so a coach-context test can't leak.
    mockUseLocalSearchParams.mockReturnValue({});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("renders empty creator with disabled-by-default empty state", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const { findByText, getByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );
    expect(await findByText("Create Workout")).toBeTruthy();
    expect(getByTestId("workout-name-input")).toBeTruthy();
    expect(await findByText("No exercises added")).toBeTruthy();
  });

  it("surfaces validation: name required + ≥1 exercise", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const { findByText, getByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );
    fireEvent.press(getByTestId("save-workout-button"));
    expect(await findByText("Workout name is required")).toBeTruthy();

    fireEvent.changeText(getByTestId("workout-name-input"), "Push Day");
    fireEvent.press(getByTestId("save-workout-button"));
    expect(await findByText("Please add at least one exercise")).toBeTruthy();
  });

  // Explicit 30s timeout — picker-chain tests cascade four+ async waits
  // (auth bootstrap → picker open → exercise select → submit) and a
  // loaded CI worker can blow past the 5s default cumulatively. See
  // brief learning #9.
  it("happy path: name + exercise → submit → router.back + cached row", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheExercises([buildExercise({ id: "ex-1", name: "Bench" })]);

    const { findByText, getByTestId, getByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );

    expect(await findByText("Create Workout")).toBeTruthy();
    fireEvent.changeText(getByTestId("workout-name-input"), "Push Day");

    // Open picker.
    fireEvent.press(getByTestId("add-exercise-button"));
    // Pick Bench, confirm with "Add" (singular).
    fireEvent.press(await findByText("Bench"));
    fireEvent.press(getByTestId("add-exercises-button"));

    // Picker dismissed; row is in the form.
    await waitFor(() => expect(getByText("Bench")).toBeTruthy());

    fireEvent.press(getByTestId("save-workout-button"));

    await waitFor(() => expect(mockRouterBack).toHaveBeenCalledTimes(1));
    // Optimistic cache write — `mine` slice now holds the new workout.
    const cachedMine = storage.getCachedWorkoutsList("user-1", "mine");
    expect(cachedMine?.workouts.length).toBe(1);
    expect(cachedMine?.workouts[0].name).toBe("Push Day");
  }, 30_000);

  it("dirty-form cancel triggers Alert.alert; clean cancel goes back", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

    const { findByText, getByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );
    expect(await findByText("Create Workout")).toBeTruthy();

    // Clean cancel — no alert, immediate back.
    fireEvent.press(getByTestId("creator-back-button"));
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
    expect(alertSpy).not.toHaveBeenCalled();

    // Dirty cancel — alert prompts.
    fireEvent.changeText(getByTestId("workout-name-input"), "Anything");
    await act(async () => {});
    fireEvent.press(getByTestId("creator-back-button"));
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0][0]).toBe("Discard Changes");
    // What a tap outside presses: never the destructive one.
    expect(safeAnswer(alertSpy.mock.calls[0][2]! as PopUpButton[])?.text).toBe(
      "Keep Editing",
    );
  });

  it("set editor: 10 / 8 / 8–10 is queued as setTargets with the derived range", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheExercises([buildExercise({ id: "ex-1", name: "Bench" })]);

    const { findByText, getByTestId, getByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );

    expect(await findByText("Create Workout")).toBeTruthy();
    fireEvent.changeText(getByTestId("workout-name-input"), "Push Day");
    fireEvent.press(getByTestId("add-exercise-button"));
    fireEvent.press(await findByText("Bench"));
    await act(async () => {
      fireEvent.press(getByTestId("add-exercises-button"));
    });
    await waitFor(() => expect(getByText("Bench")).toBeTruthy());

    // A new exercise starts open with 3 sets of 10.
    expect(getByTestId("set-0-min").props.value).toBe("10");
    expect(getByTestId("set-0-max").props.value).toBe("10");
    // Set 2 exact 8 (the top follows the bottom); set 3 a range 8–10.
    fireEvent.changeText(getByTestId("set-1-min"), "8");
    fireEvent.changeText(getByTestId("set-2-min"), "8");
    fireEvent.changeText(getByTestId("set-2-max"), "10");
    expect(getByTestId("set-1-max").props.value).toBe("8");
    expect(getByTestId("set-2-min").props.value).toBe("8");
    expect(getByTestId("set-2-max").props.value).toBe("10");

    // Collapsed, it reads "3 sets · 10, 8, 8–10".
    fireEvent.press(getByTestId("toggle-button"));
    expect(getByTestId("set-summary").props.children).toBe(
      "3 sets · 10, 8, 8–10",
    );

    fireEvent.press(getByTestId("save-workout-button"));
    await waitFor(() => expect(mockRouterBack).toHaveBeenCalledTimes(1));

    const [queued] = storage.getPendingMutations();
    const payload = JSON.parse(queued!.payload) as {
      exercises: Record<string, unknown>[];
    };
    expect(payload.exercises[0]).toMatchObject({
      // `repsMax` always sent, so the server knows ranges are understood.
      setTargets: [
        { reps: 10, repsMax: 10 },
        { reps: 8, repsMax: 8 },
        { reps: 8, repsMax: 10 },
      ],
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 10,
    });
    // The optimistic cached workout carries them too (offline display), in
    // the server's read shape.
    const cached = storage.getCachedWorkoutsList("user-1", "mine");
    expect(cached?.workouts[0].exercises[0].setTargets).toEqual([
      { reps: 10 },
      { reps: 8 },
      { reps: 8, repsMax: 10 },
    ]);
  }, 30_000);

  it("set editor: Add set, remove a set and Same reps for all", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheExercises([buildExercise({ id: "ex-1", name: "Bench" })]);

    const { findByText, getByTestId, getByText, queryByTestId } =
      renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
      );
    expect(await findByText("Create Workout")).toBeTruthy();
    fireEvent.changeText(getByTestId("workout-name-input"), "Push Day");
    fireEvent.press(getByTestId("add-exercise-button"));
    fireEvent.press(await findByText("Bench"));
    await act(async () => {
      fireEvent.press(getByTestId("add-exercises-button"));
    });
    await waitFor(() => expect(getByText("Bench")).toBeTruthy());

    fireEvent.changeText(getByTestId("set-0-max"), "12"); // 10–12, 10, 10
    fireEvent.press(getByTestId("add-set")); // 10–12, 10, 10, 10
    expect(getByTestId("set-3-min").props.value).toBe("10");
    fireEvent.press(getByTestId("set-1-remove")); // 10–12, 10, 10
    expect(queryByTestId("set-row-3")).toBeNull();
    fireEvent.press(getByTestId("same-reps")); // 10–12 ×3
    expect(getByTestId("set-2-min").props.value).toBe("10");
    expect(getByTestId("set-2-max").props.value).toBe("12");
    fireEvent.press(getByTestId("rest-inc"));
    expect(getByTestId("rest-value").props.children).toBe("1:15");

    fireEvent.press(getByTestId("save-workout-button"));
    await waitFor(() => expect(mockRouterBack).toHaveBeenCalledTimes(1));
    const [queued] = storage.getPendingMutations();
    expect(
      (JSON.parse(queued!.payload) as { exercises: Record<string, unknown>[] })
        .exercises[0],
    ).toMatchObject({
      setTargets: [
        { reps: 10, repsMax: 12 },
        { reps: 10, repsMax: 12 },
        { reps: 10, repsMax: 12 },
      ],
      targetSets: 3,
      targetRepsMin: 10,
      targetRepsMax: 12,
      restSeconds: 75,
    });
  }, 30_000);

  /** 5 sets on Monday, then 3 on Tuesday: sets 4–5 are still Monday's rows. */
  const seedTwoSessions = (storage: InMemoryStorageAdapter) => {
    const monday = "2026-11-23T18:00:00.000Z";
    const tuesday = "2026-11-24T18:00:00.000Z";
    storage.upsertRecentSets(
      "user-1",
      [1, 2, 3, 4, 5].map((setNumber) => ({
        exerciseId: "ex-1",
        setNumber,
        weightKg: 80,
        reps: 10,
        recordedAt: monday,
      })),
    );
    storage.upsertRecentSets(
      "user-1",
      [8, 6, 6].map((reps, i) => ({
        exerciseId: "ex-1",
        setNumber: i + 1,
        weightKg: 92.5,
        reps,
        recordedAt: tuesday,
      })),
    );
  };

  const addBench = async (
    utils: ReturnType<typeof renderWithTheme>,
  ): Promise<void> => {
    expect(await utils.findByText("Create Workout")).toBeTruthy();
    fireEvent.press(utils.getByTestId("add-exercise-button"));
    fireEvent.press(await utils.findByText("Bench"));
    await act(async () => {
      fireEvent.press(utils.getByTestId("add-exercises-button"));
    });
    await waitFor(() => expect(utils.getByText("Bench")).toBeTruthy());
  };

  it("shows last time's weights from the newest session only", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheExercises([buildExercise({ id: "ex-1", name: "Bench" })]);
    seedTwoSessions(storage);

    const utils = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );
    await addBench(utils);
    // Monday's sets 4–5 (80 kg × 10) are left out.
    expect(utils.getByTestId("last-time-hint").props.children).toBe(
      "Last time 92.5 kg × 8, 6, 6",
    );
  }, 30_000);

  it.each([
    ["the iPhone coach builder (?ctx=coach)", { ctx: "coach" }],
    [
      "create-and-assign for a client",
      { ctx: "coach", assignClientId: "client-1" },
    ],
    ["create-and-assign without ctx", { assignClientId: "client-1" }],
  ])(
    "hides last time's weights in %s (they'd be the coach's own lifts)",
    async (_label, params) => {
      mockUseLocalSearchParams.mockReturnValue(params);
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      storage.cacheExercises([buildExercise({ id: "ex-1", name: "Bench" })]);
      seedTwoSessions(storage);

      const utils = renderWithTheme(
        withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
      );
      await addBench(utils);
      expect(utils.getByTestId("set-row-0")).toBeTruthy();
      expect(utils.queryByTestId("last-time-hint")).toBeNull();
    },
    30_000,
  );

  it("dirty cancel + Discard tap invokes router.back", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    // Fire the destructive button immediately when Alert.alert is called.
    jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => {
      const destructive = (
        buttons as { style?: string; onPress?: () => void }[] | undefined
      )?.find((b) => b.style === "destructive");
      destructive?.onPress?.();
    });

    const { findByText, getByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );
    expect(await findByText("Create Workout")).toBeTruthy();
    await act(async () => {
      fireEvent.changeText(getByTestId("workout-name-input"), "Anything");
    });
    fireEvent.press(getByTestId("creator-back-button"));
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });

  it("renders supersets with shared-fields propagation through picker", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheExercises([
      buildExercise({ id: "a", name: "Bench" }),
      buildExercise({ id: "b", name: "Fly" }),
    ]);

    const { findByText, getByTestId, getAllByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );

    fireEvent.changeText(getByTestId("workout-name-input"), "Chest Day");
    fireEvent.press(getByTestId("add-exercise-button"));
    fireEvent.press(await findByText("Bench"));
    fireEvent.press(await findByText("Fly"));
    fireEvent.press(getByTestId("add-superset-button"));

    // Both exercises rendered as superset peers: the set count and rest
    // are shared, so only the lead adds sets; the peer reads "Inherited
    // from superset" and follows the lead's set count.
    await waitFor(() =>
      expect(getByTestId("save-workout-button")).toBeTruthy(),
    );
    const addSet = getAllByTestId("add-set");
    expect(addSet.length).toBe(2);
    expect(addSet[0].props.accessibilityState).toMatchObject({
      disabled: false,
    });
    expect(addSet[1].props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(await findByText("Inherited from superset")).toBeTruthy();
    fireEvent.press(addSet[0]);
    expect(getAllByTestId("set-row-3").length).toBe(2);
  }, 30_000);

  it("renders only Private/Friends visibility (no Public) + NO owner toggle in athlete context", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const { findByText, getByTestId, queryByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );
    expect(await findByText("Create Workout")).toBeTruthy();
    expect(getByTestId("visibility-private")).toBeTruthy();
    expect(getByTestId("visibility-friends")).toBeTruthy();
    // v1 launch: "Public" removed as a selectable option — a brand-new
    // workout defaults to private, so there's no public chip at all.
    expect(queryByTestId("visibility-public")).toBeNull();
    // Athlete context → no coach-only owner-visibility toggle.
    expect(queryByTestId("show-in-owner-library-toggle")).toBeNull();
  });

  it("renders the owner-visibility toggle in coach context (?ctx=coach)", async () => {
    mockUseLocalSearchParams.mockReturnValue({ ctx: "coach" });
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const { findByText, getByTestId } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );
    expect(await findByText("Create Workout")).toBeTruthy();
    const toggle = getByTestId("show-in-owner-library-toggle");
    expect(toggle).toBeTruthy();
    // Coach default = OFF (workout hidden from the coach's own library).
    expect(toggle.props.value).toBe(false);

    // Flipping the toggle + a visibility option updates form state.
    fireEvent(toggle, "valueChange", true);
    await waitFor(() =>
      expect(getByTestId("show-in-owner-library-toggle").props.value).toBe(
        true,
      ),
    );
    fireEvent.press(getByTestId("visibility-friends"));
  });

  it("create-and-assign: creates online then assigns to the client", async () => {
    mockUseLocalSearchParams.mockReturnValue({
      ctx: "coach",
      assignClientId: "client-1",
    });
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheExercises([buildExercise({ id: "ex-1", name: "Bench" })]);
    const createSpy = jest.spyOn(api, "createWorkout");
    const assignSpy = jest
      .spyOn(api, "assignWorkout")
      .mockResolvedValue(ok({ id: "asg-1" } as never));

    const { findByText, getByTestId, getByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );
    expect(await findByText("Create Workout")).toBeTruthy();
    fireEvent.changeText(getByTestId("workout-name-input"), "Client Push");
    fireEvent.press(getByTestId("add-exercise-button"));
    fireEvent.press(await findByText("Bench"));
    fireEvent.press(getByTestId("add-exercises-button"));
    await waitFor(() => expect(getByText("Bench")).toBeTruthy());

    fireEvent.press(getByTestId("save-workout-button"));

    await waitFor(() => expect(assignSpy).toHaveBeenCalledTimes(1));
    // Created online (coach authoring, owner-visibility off) then assigned.
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.calls[0][0].showInOwnerLibrary).toBe(false);
    const assignedClient = assignSpy.mock.calls[0][0];
    expect(assignedClient).toBe("client-1");
    await waitFor(() => expect(mockRouterBack).toHaveBeenCalled());
  }, 30_000);

  it("create-and-assign, left while saving: doesn't leave the page opened next", async () => {
    mockUseLocalSearchParams.mockReturnValue({
      ctx: "coach",
      assignClientId: "client-1",
    });
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheExercises([buildExercise({ id: "ex-1", name: "Bench" })]);
    const assignSpy = jest
      .spyOn(api, "assignWorkout")
      .mockResolvedValue(ok({ id: "asg-1" } as never));
    const view = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );
    await view.findByText("Create Workout");
    fireEvent.changeText(view.getByTestId("workout-name-input"), "Client Push");
    fireEvent.press(view.getByTestId("add-exercise-button"));
    fireEvent.press(await view.findByText("Bench"));
    fireEvent.press(view.getByTestId("add-exercises-button"));
    await waitFor(() => expect(view.getByText("Bench")).toBeTruthy());
    mockRouterBack.mockClear();
    fireEvent.press(view.getByTestId("save-workout-button"));
    view.unmount();
    await settleDelay(50);
    expect(assignSpy).toHaveBeenCalledTimes(1);
    expect(mockRouterBack).not.toHaveBeenCalled();
  });

  it("create-and-assign: a name the server refuses goes on the name field", async () => {
    mockUseLocalSearchParams.mockReturnValue({
      ctx: "coach",
      assignClientId: "client-1",
    });
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheExercises([buildExercise({ id: "ex-1", name: "Bench" })]);
    jest.spyOn(api, "createWorkout").mockResolvedValue(
      fail({
        kind: "api",
        code: "unknown",
        status: 422,
        message: "Validation failed",
        body: { validation: [{ path: "/name", message: "Name too long" }] },
      } as never),
    );

    const { findByText, getByTestId, getByText, queryByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );
    expect(await findByText("Create Workout")).toBeTruthy();
    fireEvent.changeText(getByTestId("workout-name-input"), "Client Push");
    fireEvent.press(getByTestId("add-exercise-button"));
    fireEvent.press(await findByText("Bench"));
    fireEvent.press(getByTestId("add-exercises-button"));
    await waitFor(() => expect(getByText("Bench")).toBeTruthy());

    fireEvent.press(getByTestId("save-workout-button"));
    expect(await findByText("Name too long")).toBeTruthy();
    expect(queryByText("Validation failed")).toBeNull();
    expect(mockRouterBack).not.toHaveBeenCalled();
  }, 30_000);

  it("create-and-assign: keeps the created workout when assign fails", async () => {
    mockUseLocalSearchParams.mockReturnValue({
      ctx: "coach",
      assignClientId: "client-1",
    });
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheExercises([buildExercise({ id: "ex-1", name: "Bench" })]);
    const createSpy = jest.spyOn(api, "createWorkout");
    jest.spyOn(api, "assignWorkout").mockResolvedValue(
      fail({
        kind: "api",
        code: "server",
        message: "already assigned",
        programCode: "already_assigned",
      }),
    );
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

    const { findByText, getByTestId, getByText } = renderWithTheme(
      withAdapters(makeAdapters(api, storage), <WorkoutCreatorContainer />),
    );
    expect(await findByText("Create Workout")).toBeTruthy();
    fireEvent.changeText(getByTestId("workout-name-input"), "Client Push");
    fireEvent.press(getByTestId("add-exercise-button"));
    fireEvent.press(await findByText("Bench"));
    fireEvent.press(getByTestId("add-exercises-button"));
    await waitFor(() => expect(getByText("Bench")).toBeTruthy());

    fireEvent.press(getByTestId("save-workout-button"));

    // Workout still created; a warning alert fires; we still navigate back.
    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0][0]).toBe("Workout created, not assigned");
    await waitFor(() => expect(mockRouterBack).toHaveBeenCalled());
  }, 30_000);
});
