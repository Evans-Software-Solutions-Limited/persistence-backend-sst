import { act, fireEvent, waitFor, within } from "@testing-library/react-native";
import { Alert, StyleSheet, useWindowDimensions } from "react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { Exercise } from "@/domain/models/exercise";
import type {
  ExerciseHistoryPage,
  ExerciseHistoryWorkout,
} from "@/domain/models/exerciseHistory";
import type { WorkoutSession } from "@/domain/models/session";
import type { RemoteHistoryDay } from "@/domain/models/trainingReads";
import type { AuthSession } from "@/domain/ports/auth.port";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { renderWithTheme, settle } from "../../../../__tests__/test-utils";
import { ExerciseHistoryContainer } from "../ExerciseHistoryContainer";

const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  __esModule: true,
  router: {
    back: () => mockBack(),
    push: (...args: unknown[]) => mockPush(...args),
  },
  useLocalSearchParams: () => ({ id: "bench" }),
  useIsFocused: () => true,
}));
jest.mock("@/application/commands/sync.command", () => ({
  ...jest.requireActual<object>("@/application/commands/sync.command"),
  processSyncQueue: jest.fn(async () => undefined),
}));

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: jest.fn(),
}));

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const workout = (
  id: string,
  days: number,
  over: Partial<ExerciseHistoryWorkout> = {},
): ExerciseHistoryWorkout => ({
  id,
  name: `Workout ${id}`,
  startedAt: ago(days),
  day: ago(days).slice(0, 10),
  sets: [
    {
      id: `${id}-1`,
      weightKg: 100,
      reps: 5,
      estimatedOneRepMaxKg: 116.67,
      volumeKg: 500,
      durationSeconds: null,
      distanceMeters: null,
    },
  ],
  ...over,
});

const pageOf = (
  workouts: ExerciseHistoryWorkout[],
  nextCursor: string | null = null,
): ExerciseHistoryPage => ({
  workouts,
  nextCursor,
  overview: {
    workouts: workouts.length,
    longestDistanceMeters: null,
    longestDurationSeconds: null,
    performance: null,
    points: workouts.map((w) => ({
      sessionId: w.id,
      startedAt: w.startedAt,
      day: w.day,
      weightKg: w.sets[0]!.weightKg,
      reps: w.sets[0]!.reps,
      estimatedOneRepMaxKg: w.sets[0]!.estimatedOneRepMaxKg,
      volumeKg: w.sets[0]!.volumeKg,
      bestDistanceMeters: w.sets[0]!.distanceMeters,
      distanceMeters: w.sets[0]!.distanceMeters,
      durationSeconds: w.sets[0]!.durationSeconds,
    })),
  },
});

const session: AuthSession = {
  accessToken: "t",
  refreshToken: "r",
  userId: "user-1",
  email: "u@example.com",
  expiresAt: Date.now() + 60_000,
};

let api: InMemoryApiAdapter;
let storage: InMemoryStorageAdapter;

function show() {
  const adapters = {
    api,
    storage,
    auth: {
      getSession: jest.fn(async () => ok(session)),
      onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
        cb(session);
        return () => {};
      }),
      getAccessToken: jest.fn(async () => "t"),
    },
    health: {},
    notifications: {},
    netInfo: {},
  } as unknown as Adapters;
  return renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <ExerciseHistoryContainer />
    </AdapterProvider>,
  );
}
const exercise = (category: Exercise["category"] = "strength") =>
  ({
    id: "bench",
    name: "Bench Press",
    category,
    difficulty: "beginner",
    primaryMuscleGroups: [],
    secondaryMuscleGroups: [],
    equipment: [],
    isCustom: false,
    createdBy: null,
  }) as unknown as Exercise;
const missing = { kind: "api", code: "not_found", message: "x" } as const;
const network = { kind: "api", code: "network", message: "x" } as const;

/** Jest's own default is double. */
const textSize = (fontScale: number) =>
  jest
    .mocked(useWindowDimensions)
    .mockReturnValue({ width: 390, height: 844, scale: 3, fontScale });

beforeEach(() => {
  jest.clearAllMocks();
  api = new InMemoryApiAdapter();
  storage = new InMemoryStorageAdapter();
  storage.cacheExercises([exercise()]);
  textSize(1);
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("ExerciseHistoryContainer", () => {
  it("shows the chart, the facts and each workout's sets", async () => {
    api.exerciseHistoryPages.bench = pageOf([workout("a", 2), workout("b", 9)]);
    const view = show();
    expect(view.getByTestId("exercise-history-loader")).toBeTruthy();
    expect(await view.findByText("Workout a")).toBeTruthy();
    expect(view.getByText("Bench Press")).toBeTruthy();
    expect(view.getByTestId("exercise-history-graph")).toBeTruthy();
    expect(
      view.getByTestId("exercise-history-fact-workouts").props
        .accessibilityLabel,
    ).toBe("Workouts, 2");
    expect(
      view.getByTestId("exercise-history-set-a-1").props.accessibilityLabel,
    ).toBe("Set 1, Weight 100 kg, 5 reps, Est. 1RM 116.7 kg, Volume 500 kg");
    fireEvent.press(view.getByLabelText("Back"));
    expect(mockBack).toHaveBeenCalled();
    await settle();
  });

  it("changes the chart and headline with the metric and the range", async () => {
    api.exerciseHistoryPages.bench = pageOf([workout("a", 60)]);
    const view = show();
    await view.findByText("Workout a");
    const label = () =>
      view.getByTestId("exercise-history-graph").props.accessibilityLabel;
    expect(label()).toBe("Weight, last 3 months, latest 100.0 kg");
    fireEvent.press(view.getByTestId("exercise-history-metric-option-volume"));
    expect(label()).toBe("Volume, last 3 months, latest 500 kg");
    fireEvent.press(view.getByTestId("exercise-history-range-option-1m"));
    expect(label()).toBe("Volume, last month, nothing logged");
    expect(view.getByTestId("exercise-history-none-in-range")).toBeTruthy();
    await settle();
  });

  it("shows distance and time for cardio", async () => {
    storage.cacheExercises([exercise("cardio")]);
    const run = workout("r", 2, {
      sets: [
        {
          id: "r-1",
          weightKg: null,
          reps: null,
          estimatedOneRepMaxKg: null,
          volumeKg: null,
          durationSeconds: 1500,
          distanceMeters: 5000,
        },
      ],
    });
    api.exerciseHistoryPages.bench = pageOf([run]);
    const view = show();
    expect(
      (await view.findByTestId("exercise-history-set-r-1")).props
        .accessibilityLabel,
    ).toBe("Set 1, Distance 5 km, Time 25:00");
    expect(
      view.queryByTestId("exercise-history-metric-option-weight"),
    ).toBeNull();
    await settle();
  });

  it("says there is no history yet", async () => {
    const view = show();
    expect(await view.findByTestId("exercise-history-empty")).toBeTruthy();
    expect(view.queryByTestId("exercise-history-metric")).toBeNull();
    await settle();
  });

  it("shows the failed state on a server without the route, and tries again", async () => {
    const read = jest
      .spyOn(api, "getExerciseHistory")
      .mockResolvedValueOnce(fail(missing));
    const view = show();
    expect(
      await view.findByText("Couldn't load this exercise's history."),
    ).toBeTruthy();
    read.mockResolvedValue(ok(pageOf([workout("a", 2)])));
    fireEvent.press(view.getByText("Retry"));
    expect(await view.findByText("Workout a")).toBeTruthy();
    await settle();
  });

  it("shows the saved history offline, and says so", async () => {
    api.exerciseHistoryPages.bench = pageOf([workout("a", 2)]);
    const online = show();
    await online.findByText("Workout a");
    await settle();
    online.unmount();

    jest.useFakeTimers();
    try {
      jest.spyOn(api, "getExerciseHistory").mockResolvedValue(fail(network));
      const offline = show();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });
      expect(offline.getByText("Workout a")).toBeTruthy();
      expect(offline.getByText(/^You're offline\. This is/)).toBeTruthy();
      offline.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it("asks for a connection when offline with nothing saved", async () => {
    jest.useFakeTimers();
    try {
      jest.spyOn(api, "getExerciseHistory").mockResolvedValue(fail(network));
      const view = show();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000);
      });
      expect(view.getByText(/^You're offline\. Connect to load/)).toBeTruthy();
      view.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  describe("paging", () => {
    /** The list draws new rows on a 50ms timer: let it fire inside `act`. */
    const drawn = () =>
      act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
    const reachEnd = async (view: ReturnType<typeof show>) => {
      await act(async () => {
        view.getByTestId("exercise-history-list").props.onEndReached?.();
      });
      await drawn();
    };

    it("adds older workouts once, then stops asking", async () => {
      api.exerciseHistoryPages.bench = pageOf([workout("a", 2)], "next");
      api.exerciseHistoryPages["bench:next"] = {
        overview: null,
        workouts: [workout("b", 30)],
        nextCursor: null,
      };
      const read = jest.spyOn(api, "getExerciseHistory");
      const view = show();
      await view.findByText("Workout a");
      await act(async () => {
        const end = view.getByTestId("exercise-history-list").props
          .onEndReached as () => void;
        end();
        end();
      });
      expect(await view.findByText("Workout b")).toBeTruthy();
      expect(view.getByText("Workout a")).toBeTruthy();
      expect(read.mock.calls.filter((c) => c[1] === "next")).toHaveLength(1);
      await reachEnd(view);
      expect(read.mock.calls.filter((c) => c[1])).toHaveLength(1);
      await drawn();
    });

    /** The saved first page is on screen while a fresh one is fetched. */
    async function showSaved() {
      const saved = pageOf([workout("a", 2)], "next");
      storage.cacheYouRemote("user-1", "exercise-history:bench", saved);
      const waiting = new Map<string, (page: ExerciseHistoryPage) => void>();
      const read = jest
        .spyOn(api, "getExerciseHistory")
        .mockImplementation(async (_id, cursor) =>
          ok(
            await new Promise<ExerciseHistoryPage>((resolve) =>
              waiting.set(cursor ?? "first", resolve),
            ),
          ),
        );
      const view = show();
      await view.findByText("Workout a");
      await waitFor(() => expect(waiting.has("first")).toBe(true));
      await drawn();
      return {
        view,
        read,
        answer: async (request: string, page: ExerciseHistoryPage) => {
          await act(async () => waiting.get(request)!(page));
          await drawn();
        },
      };
    }
    const second: ExerciseHistoryPage = {
      overview: null,
      workouts: [workout("b", 30)],
      nextCursor: null,
    };

    it("keeps older workouts that arrive after a refresh behind them", async () => {
      const s = await showSaved();
      await reachEnd(s.view);
      await s.answer("first", pageOf([workout("a", 2)], "next"));
      expect(s.view.getByTestId("exercise-history-more-loading")).toBeTruthy();
      await s.answer("next", second);
      expect(s.view.getByText("Workout b")).toBeTruthy();
    });

    it("keeps older workouts already shown when the refresh lands", async () => {
      const s = await showSaved();
      await reachEnd(s.view);
      await s.answer("next", second);
      await s.answer("first", pageOf([workout("a", 2)], "next"));
      expect(s.view.getByText("Workout b")).toBeTruthy();
    });

    it("starts again when the refreshed page ends somewhere else", async () => {
      const s = await showSaved();
      await reachEnd(s.view);
      await s.answer("first", pageOf([workout("new", 1)], "moved"));
      await reachEnd(s.view);
      expect(s.read).toHaveBeenLastCalledWith("bench", "moved");
      await s.answer("next", second);
      expect(s.view.queryByText("Workout b")).toBeNull();
      await s.answer("moved", second);
      expect(s.view.getByText("Workout b")).toBeTruthy();
    });

    it("keeps the list when older workouts fail, and retries only on a tap", async () => {
      api.exerciseHistoryPages.bench = pageOf([workout("a", 2)], "next");
      const view = show();
      await view.findByText("Workout a");
      await drawn();
      const read = jest
        .spyOn(api, "getExerciseHistory")
        .mockResolvedValueOnce(fail(network));
      await reachEnd(view);
      expect(view.getByText("Couldn't load older workouts.")).toBeTruthy();
      expect(view.getByText("Workout a")).toBeTruthy();
      await reachEnd(view);
      expect(read).toHaveBeenCalledTimes(1);
      read.mockResolvedValue(
        ok({ overview: null, workouts: [workout("b", 30)], nextCursor: null }),
      );
      fireEvent.press(view.getByTestId("exercise-history-more-error-retry"));
      expect(await view.findByText("Workout b")).toBeTruthy();
      expect(view.queryByTestId("exercise-history-more-error")).toBeNull();
      await drawn();
    });
  });

  describe("opening a workout", () => {
    it("opens one from this phone's log without asking the server", async () => {
      const w = workout("phone", 2);
      api.exerciseHistoryPages.bench = pageOf([w]);
      storage.saveTrainingLogEntry("user-1", {
        id: "local-1",
        userId: "user-1",
        workoutId: null,
        name: "Push",
        status: "completed",
        startedAt: w.startedAt,
        completedAt: w.startedAt,
        exercises: [],
        notes: null,
      } as WorkoutSession);
      const day = jest.spyOn(api, "getHistoryDay");
      const view = show();
      fireEvent.press(await view.findByTestId("exercise-history-open-phone"));
      // The log's own id: it keeps a `local-` one until the sync renames it.
      expect(mockPush).toHaveBeenCalledWith({
        pathname: "/(app)/history-workout",
        params: { id: "local-1", at: w.startedAt },
      });
      expect(day).not.toHaveBeenCalled();
      await settle();
    });

    it("reads an older workout's day first, so its page isn't blank", async () => {
      const w = workout("server", 200);
      api.exerciseHistoryPages.bench = pageOf([w]);
      api.historyDays.set(w.day, {
        date: w.day,
        workouts: [
          {
            id: "server",
            name: "Push",
            startedAt: w.startedAt,
            completedAt: null,
            durationSeconds: 60,
            volumeKg: 500,
            sets: 1,
            records: 0,
            exercises: [],
          },
        ],
      } as unknown as RemoteHistoryDay);
      const day = jest.spyOn(api, "getHistoryDay");
      const view = show();
      const row = await view.findByTestId("exercise-history-open-server");
      fireEvent.press(row);
      fireEvent.press(row);
      await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
      expect(mockPush.mock.calls[0]![0].params.id).toBe("server");
      expect(day).toHaveBeenCalledTimes(1);
      await settle();
    });

    it("says so when the workout can't be fetched, and lets you try again", async () => {
      const alert = jest.mocked(Alert.alert);
      api.exerciseHistoryPages.bench = pageOf([workout("lost", 200)]);
      const view = show();
      const row = await view.findByTestId("exercise-history-open-lost");
      fireEvent.press(row);
      await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
      expect(alert.mock.calls[0]![0]).toBe("Couldn't open the workout");
      expect(mockPush).not.toHaveBeenCalled();
      fireEvent.press(row);
      await waitFor(() => expect(alert).toHaveBeenCalledTimes(2));
      await settle();
    });
  });

  it("lines the values up in columns at normal text size", async () => {
    api.exerciseHistoryPages.bench = pageOf([workout("a", 2)]);
    const view = show();
    const row = await view.findByTestId("exercise-history-set-a-1");
    const cells = ["1", "100", "5", "116.7", "500"];
    for (const text of cells) expect(within(row).getByText(text)).toBeTruthy();
    const heading = { includeHiddenElements: true };
    expect(view.getByText("Set", heading)).toBeTruthy();
    // Under Weight, Est. 1RM and Volume; reps need no unit.
    expect(
      within(view.getByTestId("exercise-history-workout-a")).getAllByText(
        "kg",
        heading,
      ),
    ).toHaveLength(3);
    // A tap anywhere on the workout opens it, not only on its name.
    fireEvent.press(row);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    await settle();
  });

  it("stacks each set's values at large text sizes, with 44pt to tap", async () => {
    textSize(2);
    api.exerciseHistoryPages.bench = pageOf([workout("a", 2)]);
    const view = show();
    expect(await view.findByText("Weight 100 kg")).toBeTruthy();
    expect(view.getByText("5 reps")).toBeTruthy();
    expect(view.getByText("Est. 1RM 116.7 kg")).toBeTruthy();
    expect(
      StyleSheet.flatten(
        view.getByTestId("exercise-history-open-a").props.style,
      ).minHeight,
    ).toBe(44);
    await settle();
  });
});
