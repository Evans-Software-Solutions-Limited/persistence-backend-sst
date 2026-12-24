import { act, renderHook, waitFor } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { withExerciseNames } from "@/application/exerciseNames";
import type { Exercise } from "@/domain/models/exercise";
import type { WorkoutSession } from "@/domain/models/session";
import type { PersonalRecord } from "@/domain/models/record";
import { fail, ok } from "@/shared/errors";
import { settle } from "../../../../__tests__/test-utils";
import { useActiveSession } from "../useActiveSession";
import { useCoachTrainingReview } from "../useCoachTrainingReview";
import { useExerciseLibrary } from "../useExerciseLibrary";
import { useGetRecentPRs } from "../useGetRecentPRs";
import { useTrainingLog } from "../useTrainingLog";
import { useYouRemote } from "../useYouRemote";

/**
 * Screens left open while the language changes, over the storage the app
 * really uses (PER-246). The library is replaced as the refresh does it.
 */
const mockInner = new InMemoryStorageAdapter();
const mockStorage = withExerciseNames(mockInner);
const mockApi = {
  getCoachClientTrainingReview: jest.fn(),
  getRecentPRs: jest.fn(),
};
jest.mock("../useAdapters", () => ({
  useAdapters: () => ({
    storage: mockStorage,
    api: mockApi,
    auth: { getAccessToken: async () => null, getSession: async () => null },
  }),
}));
jest.mock("../useAuth", () => ({
  useAuth: () => ({ session: { userId: "u" } }),
}));

const squat = (name: string, nameEn?: string): Exercise => ({
  id: "squat",
  name,
  ...(nameEn ? { nameEn } : {}),
  description: null,
  instructions: null,
  category: "strength",
  difficulty: "intermediate",
  primaryMuscleGroups: [],
  secondaryMuscleGroups: [],
  equipment: [],
  videoUrl: null,
  thumbnailUrl: null,
  isCustom: false,
  createdBy: null,
});
const session: WorkoutSession = {
  id: "s1",
  userId: "u",
  workoutId: null,
  name: "Leg day",
  status: "in_progress",
  startedAt: "2026-12-01T10:00:00.000Z",
  completedAt: null,
  notes: null,
  exercises: [
    {
      id: "se1",
      sessionId: "s1",
      exerciseId: "squat",
      exerciseName: "Back Squat",
      sortOrder: 0,
      supersetGroup: null,
      isSubstituted: false,
      originalExerciseId: null,
      notes: null,
      sets: [],
    },
  ],
};
const switchTo = (language: "de" | "en") =>
  act(async () => {
    setCurrentLanguage(language);
    mockStorage.cacheExercises([
      language === "de"
        ? squat("Kniebeuge", "Back Squat")
        : squat("Back Squat"),
    ]);
    useExerciseLibrary.getState().markChanged();
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockInner.cacheExercises([squat("Back Squat")]);
});
afterEach(() => act(async () => setCurrentLanguage("en")));

it("the running workout changes, there and back", async () => {
  mockStorage.cacheActiveSession("u", session);
  const { result } = renderHook(() => useActiveSession());
  const name = () => result.current.session?.exercises[0]!.exerciseName;
  expect(name()).toBe("Back Squat");
  await switchTo("de");
  expect(name()).toBe("Kniebeuge");
  await switchTo("en");
  expect(name()).toBe("Back Squat");
});

it("the training log changes", async () => {
  mockStorage.saveTrainingLogEntry("u", {
    ...session,
    status: "completed",
    completedAt: "2026-12-01T11:00:00.000Z",
  });
  const { result } = renderHook(() => useTrainingLog("u"));
  const name = () => result.current.sessions[0]?.exercises[0]!.exerciseName;
  await waitFor(() => expect(name()).toBe("Back Squat"));
  await switchTo("de");
  expect(name()).toBe("Kniebeuge");
});

it("the coach's training review is asked for again, once", async () => {
  mockApi.getCoachClientTrainingReview.mockResolvedValue(ok({} as never));
  renderHook(() => useCoachTrainingReview("client-1"));
  await act(async () => {});
  expect(mockApi.getCoachClientTrainingReview).toHaveBeenCalledTimes(1);
  await switchTo("de");
  expect(mockApi.getCoachClientTrainingReview).toHaveBeenCalledTimes(2);
});

it("You gets a new source, so its screens read again", async () => {
  const { result, rerender } = renderHook(() => useYouRemote());
  const first = result.current;
  rerender({});
  expect(result.current).toBe(first);
  await switchTo("de");
  expect(result.current).not.toBe(first);
});

it("records change without another request", async () => {
  mockApi.getRecentPRs.mockResolvedValue(
    fail({ kind: "api", code: "network", message: "offline" }),
  );
  mockInner.cachePersonalRecords("u", [
    {
      id: "pr1",
      userId: "u",
      exerciseId: "squat",
      exerciseName: "Back Squat",
      recordType: "1rm",
      value: 100,
      unit: "kg",
      achievedAt: "2026-12-01T10:00:00.000Z",
    } as unknown as PersonalRecord,
  ]);
  const { result } = renderHook(() => useGetRecentPRs());
  const name = () => result.current.data?.[0]?.exerciseName;
  await settle();
  expect(name()).toBe("Back Squat");
  const asked = mockApi.getRecentPRs.mock.calls.length;
  await switchTo("de");
  expect(name()).toBe("Kniebeuge");
  expect(mockApi.getRecentPRs).toHaveBeenCalledTimes(asked);
});
