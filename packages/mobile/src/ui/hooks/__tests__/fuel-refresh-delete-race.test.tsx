/**
 * A removed food must not come back on the Fuel log because a refresh read
 * the day before its DELETE landed. When it did, removing it again queued a
 * second DELETE that 404'd `entry_not_found` for good ("Sync issues", staging
 * 10 Dec 2026).
 */
import { act, renderHook } from "@testing-library/react-native";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { deleteEntryCommand } from "@/application/commands/nutrition.command";
import { addWaterCommand } from "@/application/commands/waterLog.command";
import type { FuelToday, NutritionEntry } from "@/domain/models/nutrition";
import { ok } from "@/shared/errors";
import { useGetFuelToday } from "../useGetFuelToday";

let mockStorage = new InMemoryStorageAdapter();
const mockApi = { getFuelToday: jest.fn() };
jest.mock("../useAdapters", () => ({
  useAdapters: () => ({ storage: mockStorage, api: mockApi, auth: {} }),
}));
jest.mock("../useAuth", () => ({
  useAuth: () => ({ session: { userId: "user-1" } }),
}));
jest.mock("@/adapters/api", () => ({
  getApiBaseUrl: () => "https://example.test",
}));
jest.mock("@/application/commands/sync.command", () => ({
  processSyncQueue: async () => {},
}));

const USER = "user-1";
const DAY = "2026-12-09";
const ID = "6f1c2a0e-1b7d-4c3e-9a51-0d2b8e7f4a10";

const entry: NutritionEntry = {
  id: ID,
  userId: USER,
  foodId: null,
  recipeId: null,
  mealId: null,
  mealSlot: "lunch",
  servings: 1,
  kcal: 300,
  proteinG: 20,
  carbsG: 30,
  fatG: 10,
  loggedAt: `${DAY}T12:00:00.000Z`,
  loggedByUserId: null,
  aiEstimated: false,
  aiConfidence: null,
  customName: "Wrap",
};

const day = (entries: NutritionEntry[]): FuelToday => ({
  date: DAY,
  targets: null,
  consumed: {
    kcal: 300 * entries.length,
    proteinG: 20 * entries.length,
    carbsG: 30 * entries.length,
    fatG: 10 * entries.length,
    waterCups: 0,
  },
  remainingKcal: 0,
  entriesBySlot: { breakfast: [], lunch: entries, snack: [], dinner: [] },
});

const cachedIds = () =>
  mockStorage
    .getCachedFuelToday(USER, DAY)!
    .entriesBySlot.lunch.map((e) => e.id);

beforeEach(() => {
  mockStorage = new InMemoryStorageAdapter();
  mockApi.getFuelToday.mockReset();
  mockStorage.cacheFuelToday(USER, DAY, day([entry]));
});

it("a GET that raced the DELETE is not cached, and the refresh asked for meanwhile runs after it", async () => {
  // Remove → the DELETE is claimed by the delete hook's drain (in flight).
  deleteEntryCommand(
    { storage: mockStorage, userId: USER, idFactory: () => "x" },
    ID,
    DAY,
  );
  const [del] = mockStorage.getUncompletedMutations();
  mockStorage.markMutationInFlight(del.id);
  expect(cachedIds()).toEqual([]);

  let answerStale!: (v: ReturnType<typeof ok<FuelToday>>) => void;
  mockApi.getFuelToday
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerStale = resolve;
        }),
    )
    .mockResolvedValueOnce(ok(day([])));

  const { result } = renderHook(() => useGetFuelToday(DAY, false));

  let first!: Promise<void>;
  act(() => {
    first = result.current.refresh(); // the sheet's notifyMutated refresh
  });
  await act(async () => {
    await Promise.resolve();
  });
  // The delete's drain finishes and asks for another refresh while the first
  // is still waiting on its GET.
  mockStorage.markMutationCompleted(del.id);
  await act(async () => {
    await result.current.refresh();
  });
  // The first GET read the day before the DELETE committed.
  await act(async () => {
    answerStale(ok(day([entry])));
    await first;
  });
  await act(async () => {
    await Promise.resolve();
  });

  expect(mockApi.getFuelToday).toHaveBeenCalledTimes(2);
  expect(cachedIds()).toEqual([]);
  expect(result.current.data?.entriesBySlot.lunch).toEqual([]);
});

it("a DELETE still waiting to send keeps the food off the server's day", async () => {
  deleteEntryCommand(
    { storage: mockStorage, userId: USER, idFactory: () => "x" },
    ID,
    DAY,
  );
  const [del] = mockStorage.getUncompletedMutations();
  mockStorage.markMutationFailed(del.id, "Network request failed");
  mockApi.getFuelToday.mockResolvedValue(ok(day([entry])));

  const { result } = renderHook(() => useGetFuelToday(DAY, false));
  await act(async () => {
    await result.current.refresh();
  });

  expect(cachedIds()).toEqual([]);
  expect(mockStorage.getCachedFuelToday(USER, DAY)!.consumed.kcal).toBe(0);
});

it("takes the server's day when no day write is pending", async () => {
  const other = { ...entry, id: "srv-2" };
  mockApi.getFuelToday.mockResolvedValue(ok(day([entry, other])));

  const { result } = renderHook(() => useGetFuelToday(DAY, false));
  await act(async () => {
    await result.current.refresh();
  });

  expect(mockApi.getFuelToday).toHaveBeenCalledTimes(1);
  expect(cachedIds()).toEqual([ID, "srv-2"]);
});

describe("the day changes while the old one is being read", () => {
  const NEXT = "2026-12-10";
  const readAcrossMidnight = async (
    answer: Awaited<ReturnType<typeof mockApi.getFuelToday>>,
  ) => {
    let finish!: () => void;
    mockApi.getFuelToday.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(answer);
        }),
    );
    const view = renderHook(
      ({ date }: { date: string }) => useGetFuelToday(date, false),
      { initialProps: { date: DAY } },
    );
    let read!: Promise<void>;
    await act(async () => {
      read = view.result.current.refresh();
      await Promise.resolve();
    });
    view.rerender({ date: NEXT });
    await act(async () => {
      finish();
      await read;
    });
    return view.result.current;
  };

  it("the old day's answer isn't shown or saved as the new day's", async () => {
    const state = await readAcrossMidnight(ok(day([])));
    expect(state.data).toBeNull();
    expect(mockStorage.getCachedFuelToday(USER, NEXT)).toBeNull();
    expect(cachedIds()).toEqual([ID]);
  });

  it("nor is its failure reported against the new day", async () => {
    const state = await readAcrossMidnight({
      ok: false,
      error: { kind: "api", code: "network", message: "offline" },
    });
    expect(state.error).toBeNull();
  });
});

it("water still waiting to send is shown on top of the server's day", async () => {
  addWaterCommand(
    { storage: mockStorage, userId: USER, idFactory: () => "x" },
    DAY,
    2,
  );
  const server = day([entry]);
  server.consumed.waterCups = 6;
  mockApi.getFuelToday.mockResolvedValue(ok(server));
  const { result } = renderHook(() => useGetFuelToday(DAY, false));
  await act(async () => {
    await result.current.refresh();
  });
  expect(result.current.data?.consumed.waterCups).toBe(8);
});
