import React from "react";
import { act, fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  ONE_PHONE_UNSUPPORTED,
  TogetherStartContainer,
  workoutMeta,
} from "../TogetherStartContainer";
import type { OnePhoneLive } from "@/domain/services/onePhoneSession";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { useTogetherSettings } from "@/state/together-settings";
// Nearby is on in the app (TOGETHER_NEARBY_ENABLED). Switching it off is the
// fallback, so the Online-only flow stays covered: those tests set
// mockNearby.enabled = false.
const mockNearby = { enabled: true };
jest.mock("@/domain/models/togetherNearby", () => ({
  get TOGETHER_NEARBY_ENABLED() {
    return mockNearby.enabled;
  },
}));
beforeEach(() => {
  mockNearby.enabled = true;
});

let mockUser: string | null = "u",
  mockAllowed = true,
  mockActive: any = null,
  mockPhase = "idle",
  mockWorkouts: any,
  mockParams: any = {},
  mockHome: any = { data: null },
  mockHasCloud = true,
  mockExercises: { id: string; category: string }[] = [];
const mockReplace = jest.fn(),
  mockPush = jest.fn(),
  mockBack = jest.fn(),
  mockStart = jest.fn();
const mockStorage = {
  getActiveSession: () => mockActive,
  getCachedExercises: () => mockExercises,
};
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({
    storage: mockStorage,
    togetherLobby: { getSnapshot: () => ({ phase: mockPhase }) },
    togetherCloud: mockHasCloud ? {} : undefined,
  }),
}));
jest.mock("@/ui/hooks/useAuth", () => ({
  useAuth: () => ({ session: mockUser ? { userId: mockUser } : null }),
}));
jest.mock("@/ui/hooks/useTogetherGate", () => ({
  useTogetherGate: () => ({
    allowed: mockAllowed,
    state: mockAllowed ? "allowed" : "locked",
    onUpgrade: jest.fn(),
    retry: jest.fn(),
  }),
}));
jest.mock("@/ui/hooks/useWorkouts", () => ({
  useWorkouts: () => mockWorkouts,
}));
jest.mock("@/ui/hooks/useGetHome", () => ({ useGetHome: () => mockHome }));
jest.mock("expo-router", () => ({
  router: {
    replace: (...a: any[]) => mockReplace(...a),
    push: (...a: any[]) => mockPush(...a),
    back: (...a: any[]) => mockBack(...a),
  },
  useLocalSearchParams: () => mockParams,
}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "new-own" }));
jest.mock("@/application/commands/session", () => ({
  startSessionCommand: (...a: any[]) => mockStart(...a),
}));
const workout = (id: string, name: string, minutes = 50) => ({
  id,
  name,
  estimatedDurationMinutes: minutes,
  exercises: [
    { exerciseId: "bench" },
    { exerciseId: "row" },
    { exerciseId: "squat" },
  ],
});
beforeEach(() => {
  jest.clearAllMocks();
  useTogetherSettings.getState().reset();
  useOnePhoneSessionStore.getState().reset();
  mockUser = "u";
  mockAllowed = true;
  mockActive = null;
  mockPhase = "idle";
  mockParams = {};
  mockHasCloud = true;
  mockExercises = [];
  mockHome = {
    data: { todaysTraining: [{ workoutId: "lower", name: "Lower Body B" }] },
  };
  mockWorkouts = {
    mine: {
      workouts: [
        workout("push", "Push A", 55),
        workout("lower", "Lower Body B"),
      ],
    },
    assigned: { workouts: [workout("push", "Push A", 55)] },
    default: {
      workouts: [
        { ...workout("loadout", "Loadout"), variationKind: "loadout" },
      ],
    },
    isRefreshing: false,
  };
  mockStart.mockReturnValue({
    ok: true,
    value: { id: "new-own", userId: "u" },
  });
});
it("picks a workout (today's programme first), asks mode and audience once, then starts with the presets", async () => {
  const r = renderWithTheme(<TogetherStartContainer />);
  await act(async () => {});
  expect(r.getByText("Today in your programme")).toBeTruthy();
  expect(r.getAllByRole("radio", { name: "Choose Push A" })).toHaveLength(1);
  expect(r.queryByRole("radio", { name: "Choose Loadout" })).toBeNull();
  fireEvent.press(r.getByRole("radio", { name: "Choose Lower Body B" }));
  // PER-254 canvas A1: the choice opens over the list, naming the workout.
  expect(
    r.getByText(
      "Lower Body B. Picked from your Together settings; change them for this session here.",
    ),
  ).toBeTruthy();
  // Presets from Together settings: Nearby and Training partners.
  expect(
    r.getByRole("radio", { name: "Nearby · no internet needed" }).props
      .accessibilityState.checked,
  ).toBe(true);
  expect(
    r.getByRole("radio", { name: "Partners" }).props.accessibilityState.checked,
  ).toBe(true);
  fireEvent.press(r.getByText("Start the session"));
  expect(mockStart).toHaveBeenCalledWith(
    expect.objectContaining({ userId: "u" }),
    {
      workout: expect.objectContaining({ id: "lower" }),
    },
  );
  expect(mockReplace).toHaveBeenCalledWith({
    pathname: "/(app)/session",
    params: {
      togetherAccountId: "u",
      togetherAudience: "friends",
      togetherConnection: "local",
    },
  });
});
it("Close returns to the picker, Back leaves it, and Online drops Open nearby to partners", async () => {
  const r = renderWithTheme(<TogetherStartContainer />);
  await act(async () => {});
  fireEvent.press(r.getByRole("radio", { name: "Choose Push A" }));
  fireEvent.press(r.getByRole("radio", { name: "Open nearby" }));
  fireEvent.press(r.getByRole("radio", { name: "Online · internet required" }));
  expect(
    r.getByRole("radio", { name: "Open nearby" }).props.accessibilityState,
  ).toEqual({ checked: false, disabled: true });
  fireEvent.press(r.getByRole("radio", { name: "Private" }));
  fireEvent.press(r.getByText("Start the session"));
  expect(mockReplace).toHaveBeenLastCalledWith({
    pathname: "/(app)/session",
    params: {
      togetherAccountId: "u",
      togetherAudience: "invite-only",
      togetherConnection: "online",
    },
  });
  fireEvent.press(r.getByLabelText("Close"));
  expect(r.getByText("Pick a workout")).toBeTruthy();
  fireEvent.press(r.getByLabelText("Back"));
  expect(mockBack).toHaveBeenCalledTimes(1);
});
describe("Nearby off", () => {
  beforeEach(() => {
    mockNearby.enabled = false;
  });
  it("offers no Nearby and starts Online for training partners, whatever the stored defaults say", async () => {
    // A default saved while Nearby was offered no longer applies.
    await useTogetherSettings.getState().rehydrate("u");
    await useTogetherSettings
      .getState()
      .setDefaults({ connection: "local", audience: "open" });
    const r = renderWithTheme(<TogetherStartContainer />);
    await act(async () => {});
    fireEvent.press(r.getByRole("radio", { name: "Choose Lower Body B" }));
    expect(r.getByText("Train together")).toBeTruthy();
    expect(r.getAllByRole("radio", { checked: true })).not.toHaveLength(0);
    expect(r.queryByText("Who can join")).toBeNull();
    expect(r.queryByText(/Nearby|Open nearby/)).toBeNull();
    fireEvent.press(r.getByText("Start the session"));
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: "/(app)/session",
      params: {
        togetherAccountId: "u",
        togetherAudience: "friends",
        togetherConnection: "online",
      },
    });
  });
  it("cannot start without Online", async () => {
    mockParams = { workoutId: "push" };
    mockHasCloud = false;
    const r = renderWithTheme(<TogetherStartContainer />);
    await act(async () => {});
    fireEvent.press(r.getByText("Start workout together"));
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockStart).not.toHaveBeenCalled();
    expect(r.getByText(/Could not start sharing/)).toBeTruthy();
  });
});
it("opens on the setup step with the workout from the detail page selected", async () => {
  mockParams = { workoutId: "push" };
  const r = renderWithTheme(<TogetherStartContainer />);
  await act(async () => {});
  expect(r.getByText("Train together")).toBeTruthy();
  expect(r.getByText("Push A")).toBeTruthy();
  fireEvent.press(r.getByLabelText("Back"));
  expect(mockBack).toHaveBeenCalledTimes(1);
  fireEvent.press(r.getByText("Start workout together"));
  expect(mockStart).toHaveBeenCalledWith(expect.anything(), {
    workout: expect.objectContaining({ id: "push" }),
  });
});
it("continues an open solo workout, keeping its logged sets, without creating another", async () => {
  mockActive = {
    id: "own",
    userId: "u",
    name: "Evening Squats",
    // Five planned rows, three completed: the planned empties are not "logged".
    exercises: [
      { sets: [{ isCompleted: true }, { isCompleted: true }, {}] },
      { sets: [{ isCompleted: true }, {}] },
    ],
  };
  const r = renderWithTheme(<TogetherStartContainer />);
  await act(async () => {});
  expect(r.getByText("Evening Squats")).toBeTruthy();
  expect(
    r.getByText("Your current workout · keeps your 3 logged sets"),
  ).toBeTruthy();
  fireEvent.press(r.getByText("Start workout together"));
  expect(mockStart).not.toHaveBeenCalled();
  expect(mockReplace).toHaveBeenCalledWith(
    expect.objectContaining({ pathname: "/(app)/session" }),
  );
  fireEvent.press(r.getByText("Change"));
  expect(mockBack).toHaveBeenCalled();
});
it("resumes a Together workout created meanwhile and refuses incompatible ones", async () => {
  mockParams = { workoutId: "push" };
  const r = renderWithTheme(<TogetherStartContainer />);
  await act(async () => {});
  mockActive = { together: { transport: "lan" } };
  fireEvent.press(r.getByText("Start workout together"));
  expect(mockReplace).toHaveBeenCalledWith("/(app)/session");
  for (const field of ["withClient", "retrospectiveCompletedAt"]) {
    mockReplace.mockClear();
    mockActive = { [field]: true, exercises: [] };
    fireEvent.press(r.getByText("Start workout together"));
    expect(mockReplace).not.toHaveBeenCalled();
    expect(r.getByText(/Could not start sharing/)).toBeTruthy();
  }
});
it("keeps a busy connection, a missing adapter or a failed start from replacing the workout", async () => {
  mockParams = { workoutId: "push" };
  const r = renderWithTheme(<TogetherStartContainer />);
  await act(async () => {});
  mockPhase = "hosting";
  fireEvent.press(r.getByText("Start workout together"));
  expect(mockReplace).not.toHaveBeenCalled();
  mockPhase = "idle";
  mockStart.mockReturnValueOnce({ ok: false, error: "x" });
  fireEvent.press(r.getByText("Start workout together"));
  expect(mockReplace).not.toHaveBeenCalled();
  mockHasCloud = false;
  r.rerender(<TogetherStartContainer />);
  expect(
    r.queryByRole("radio", { name: "Online · internet required" }),
  ).toBeNull();
});
it("offers workout creation only when the library is empty", async () => {
  mockHome = { data: null };
  mockWorkouts = {
    mine: { workouts: [] },
    assigned: { workouts: [] },
    default: { workouts: [] },
    isRefreshing: false,
  };
  const r = renderWithTheme(<TogetherStartContainer />);
  await act(async () => {});
  fireEvent.press(r.getByText("Create a workout"));
  expect(mockPush).toHaveBeenCalledWith("/(app)/workouts/create");
});
it("does not allow unpaid or signed-out starts", async () => {
  mockAllowed = false;
  const r = renderWithTheme(<TogetherStartContainer />);
  expect(r.getByText(/qualifying paid subscription/)).toBeTruthy();
  fireEvent.press(r.getByText("Back"));
  expect(mockBack).toHaveBeenCalled();
  mockAllowed = true;
  mockUser = null;
  mockParams = { workoutId: "push" };
  r.rerender(<TogetherStartContainer />);
  await act(async () => {});
  fireEvent.press(r.getByText("Start workout together"));
  expect(mockReplace).not.toHaveBeenCalled();
});
it("workoutMeta reads naturally for one exercise and without a duration", () => {
  expect(workoutMeta(1, 30)).toBe("1 exercise · about 30 min");
  expect(workoutMeta(4, null)).toBe("4 exercises");
  expect(workoutMeta(2, 0)).toBe("2 exercises");
});

describe.each([true, false])("One phone (PER-254), Nearby on: %s", (on) => {
  const LABEL = "One phone · log for your partners";
  const LINE =
    "Up to three training partners. Each one saves their own half later.";
  const lift = (exerciseId: string, supersetGroup: number | null = null) => ({
    exerciseId,
    supersetGroup,
  });
  beforeEach(() => {
    mockNearby.enabled = on;
    mockWorkouts.mine.workouts = [
      {
        ...workout("push", "Push A", 55),
        exercises: [lift("11111111-1111-4111-8111-111111111111")],
      },
      {
        ...workout("lower", "Lower Body B"),
        exercises: [
          lift("11111111-1111-4111-8111-111111111111", 1),
          lift("22222222-1111-4111-8111-111111111111", 1),
        ],
      },
    ];
    mockWorkouts.assigned.workouts = [];
  });
  it("is never picked for you, and goes to the partner list without starting anything", async () => {
    const r = renderWithTheme(<TogetherStartContainer />);
    await act(async () => {});
    fireEvent.press(r.getByRole("radio", { name: "Choose Push A" }));
    const choice = () =>
      r.getByRole("radio", { name: LABEL }).props.accessibilityState.checked;
    expect(choice()).toBe(false);
    expect(r.queryByText(LINE)).toBeNull();
    expect(
      !!r.queryByRole("radio", { name: "Nearby · no internet needed" }),
    ).toBe(on);
    expect(!!r.queryByText("Who can join")).toBe(on);
    fireEvent.press(r.getByRole("radio", { name: LABEL }));
    expect(choice()).toBe(true);
    expect(r.getByText(LINE)).toBeTruthy();
    expect(r.queryByText("Who can join")).toBeNull();
    fireEvent.press(r.getByText("Choose partners"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/together/one-phone",
      params: { workoutId: "push" },
    });
    expect(mockStart).not.toHaveBeenCalled();
    fireEvent.press(
      r.getByRole("radio", { name: "Online · internet required" }),
    );
    expect(choice()).toBe(false);
    expect(r.getByText("Start the session")).toBeTruthy();
  });
  it("refuses a workout partners can't be logged for, in the shipped words", async () => {
    const r = renderWithTheme(<TogetherStartContainer />);
    await act(async () => {});
    fireEvent.press(r.getByRole("radio", { name: "Choose Lower Body B" }));
    fireEvent.press(r.getByRole("radio", { name: LABEL }));
    fireEvent.press(r.getByText("Choose partners"));
    expect(r.getByText(ONE_PHONE_UNSUPPORTED)).toBeTruthy();
    fireEvent.press(r.getByLabelText("Close"));
    mockExercises = [
      { id: "11111111-1111-4111-8111-111111111111", category: "cardio" },
    ];
    fireEvent.press(r.getByRole("radio", { name: "Choose Push A" }));
    expect(r.queryByText(ONE_PHONE_UNSUPPORTED)).toBeNull();
    fireEvent.press(r.getByText("Choose partners"));
    expect(r.getByText(ONE_PHONE_UNSUPPORTED)).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
  });
  it("doesn't start a session over a one-phone workout: it says so and keeps it", async () => {
    const lifts = [
      { ...lift("11111111-1111-4111-8111-111111111111"), sets: [] },
    ];
    mockActive = {
      id: "own",
      userId: "u",
      name: "Evening Squats",
      exercises: lifts,
    };
    const live = { localSessionId: "own" } as OnePhoneLive;
    useOnePhoneSessionStore.setState({ userId: "u", ready: true, live });
    const r = renderWithTheme(<TogetherStartContainer />);
    await act(async () => {});
    const modes = on
      ? ["Nearby · no internet needed", "Online · internet required"]
      : ["Online · internet required"];
    for (const name of modes) {
      fireEvent.press(r.getByRole("radio", { name }));
      expect(r.queryByText(/Could not start sharing/)).toBeNull();
      fireEvent.press(r.getByText("Start workout together"));
      expect(r.getByText(/Could not start sharing/)).toBeTruthy();
    }
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockStart).not.toHaveBeenCalled();
    expect(useOnePhoneSessionStore.getState().live).toBe(live);
    // Changing its partners still works.
    fireEvent.press(r.getByRole("radio", { name: LABEL }));
    fireEvent.press(r.getByText("Choose partners"));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["an earlier workout", "u", "earlier"],
    ["another account", "other", "own"],
  ])("isn't stopped by partners of %s", async (_name, userId, id) => {
    mockActive = { id: "own", userId: "u", name: "Squats", exercises: [] };
    useOnePhoneSessionStore.setState({
      userId,
      ready: true,
      live: { localSessionId: id } as OnePhoneLive,
    });
    const r = renderWithTheme(<TogetherStartContainer />);
    await act(async () => {});
    fireEvent.press(r.getByText("Start workout together"));
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });
  it("adds partners to the workout already open", async () => {
    mockActive = {
      id: "own",
      userId: "u",
      name: "Evening Squats",
      exercises: [
        { ...lift("11111111-1111-4111-8111-111111111111"), sets: [] },
      ],
    };
    const r = renderWithTheme(<TogetherStartContainer />);
    await act(async () => {});
    fireEvent.press(r.getByRole("radio", { name: LABEL }));
    fireEvent.press(r.getByText("Choose partners"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/together/one-phone",
      params: {},
    });
  });
});
