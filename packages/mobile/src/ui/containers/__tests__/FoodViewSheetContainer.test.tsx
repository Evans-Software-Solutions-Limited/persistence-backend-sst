import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import * as popUps from "@/ui/components/foundation/popUpQueue";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { localDayISO } from "@/shared/utils";
import type {
  Food,
  FuelToday,
  NutritionEntry,
} from "@/domain/models/nutrition";
import type { UserMeal } from "@/domain/models/userMeals";
import { useFuelSheets } from "@/state/fuel-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { FoodViewSheetProps } from "@/ui/presenters/fuel/FoodViewPresenter";
import { FoodViewSheetContainer } from "../FoodViewSheetContainer";
import { settle } from "../../../../__tests__/settle";

const mockProbe: { last: FoodViewSheetProps | null; renders: number } = {
  last: null,
  renders: 0,
};

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
jest.mock("@/ui/presenters/fuel/FoodViewPresenter", () => ({
  FoodViewSheetPresenter: (props: FoodViewSheetProps) => {
    mockProbe.last = props;
    mockProbe.renders += 1;
    return null;
  },
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

const USER = "user-1";
const TODAY = localDayISO();

const bagel: Food = {
  id: "f-bagel",
  name: "Bagel",
  brand: null,
  barcode: null,
  kcal: 184,
  proteinG: 7.1,
  carbsG: 36.8,
  fatG: 1,
  servingSize: 85,
  servingUnit: "g",
  servingQuantity: null,
  source: "openfoodfacts",
  createdBy: null,
};

function entry(over: Partial<NutritionEntry> = {}): NutritionEntry {
  return {
    id: "e-bagel",
    userId: USER,
    foodId: "f-bagel",
    recipeId: null,
    mealId: null,
    mealSlot: "breakfast",
    servings: 1.25,
    kcal: 230,
    proteinG: 8.9,
    carbsG: 46,
    fatG: 1.25,
    loggedAt: `${TODAY}T08:00:00.000Z`,
    loggedByUserId: null,
    aiEstimated: false,
    aiConfidence: null,
    customName: null,
    ...over,
  };
}

function day(entries: NutritionEntry[]): FuelToday {
  return {
    date: TODAY,
    targets: null,
    consumed: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, waterCups: 0 },
    remainingKcal: 0,
    entriesBySlot: {
      breakfast: entries.filter((e) => e.mealSlot === "breakfast"),
      lunch: entries.filter((e) => e.mealSlot === "lunch"),
      snack: entries.filter((e) => e.mealSlot === "snack"),
      dinner: entries.filter((e) => e.mealSlot === "dinner"),
    },
  };
}

const MEALS: UserMeal[] = [
  {
    id: "m-b",
    name: "Breakfast",
    logSlot: "breakfast",
    sortOrder: 0,
    defaultKey: "breakfast",
    clientRequestId: null,
    archivedAt: null,
    updatedAt: "2026-10-01T00:00:00Z",
  },
  {
    id: "m-4",
    name: "Meal 4",
    logSlot: "snack",
    sortOrder: 1,
    defaultKey: null,
    clientRequestId: null,
    archivedAt: null,
    updatedAt: "2026-10-01T00:00:00Z",
  },
];

function setup(entries: NutritionEntry[], meals: UserMeal[] = MEALS) {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  storage.cacheFoods([bagel]);
  storage.cacheFuelToday(USER, TODAY, day(entries));
  storage.cacheUserMeals(USER, meals);
  api.userMeals = meals;
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@b.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  const adapters = {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {
      isConnected: async () => true,
      subscribe: () => () => {},
    } as unknown as Adapters["netInfo"],
  } as Adapters;
  function Wrapper({ children }: { children: ReactNode }) {
    return <AdapterProvider adapters={adapters}>{children}</AdapterProvider>;
  }
  render(
    <Wrapper>
      <FoodViewSheetContainer />
    </Wrapper>,
  );
  return { storage };
}

function entries(storage: InMemoryStorageAdapter) {
  const d = storage.getCachedFuelToday(USER, TODAY)!;
  return [
    ...d.entriesBySlot.breakfast,
    ...d.entriesBySlot.lunch,
    ...d.entriesBySlot.snack,
    ...d.entriesBySlot.dinner,
  ];
}

describe("FoodViewSheetContainer (canvas N3)", () => {
  beforeEach(() => {
    mockProbe.last = null;
    mockProbe.renders = 0;
    jest.clearAllMocks();
    act(() =>
      useFuelSheets.setState({
        sheet: null,
        date: TODAY,
        rev: 0,
        foodEntryId: null,
        foodTitle: "",
        foodTapped: null,
      }),
    );
  });

  it("renders nothing until an entry is opened", async () => {
    setup([entry()]);
    expect(mockProbe.renders).toBe(0);
    await settle();
  });

  it("closes and says so for an entry that's no longer on the day", async () => {
    const alert = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    setup([entry()]);
    act(() => useFuelSheets.getState().openFood("gone", "Gone"));
    await act(async () => {});
    expect(mockProbe.renders).toBe(0);
    expect(useFuelSheets.getState().sheet).toBeNull();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith("Food not found", expect.any(String));
    alert.mockRestore();
  });

  describe("when the tapped row syncs before the view opens (Inspector Brad, #625)", () => {
    it("opens the entry under its server id, and removes that", async () => {
      const tapped = entry({ id: "local-abc" });
      const { storage } = setup([tapped]);
      // The create's reply re-keys the row between the tap and the open.
      act(() => storage.swapLocalNutritionEntryId("local-abc", "srv-1"));
      act(() =>
        useFuelSheets.getState().openFood("local-abc", "Bagel", tapped),
      );
      await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));
      expect(mockProbe.last?.visible).toBe(true);

      await act(async () => {
        mockProbe.last!.onRemove();
      });
      await waitFor(() =>
        expect(globalThis.fetch).toHaveBeenCalledWith(
          "https://api.test/nutrition/entries/srv-1",
          expect.objectContaining({ method: "DELETE" }),
        ),
      );
      expect(entries(storage)).toHaveLength(0);
    });

    it("closes and says so when the tapped row has gone", async () => {
      const alert = jest
        .spyOn(popUps, "showPopUp")
        .mockImplementation(() => ({ dismiss: () => {} }));
      const tapped = entry({ id: "local-abc" });
      const { storage } = setup([tapped]);
      act(() => storage.cacheFuelToday(USER, TODAY, day([])));
      act(() =>
        useFuelSheets.getState().openFood("local-abc", "Bagel", tapped),
      );
      await act(async () => {});
      expect(mockProbe.renders).toBe(0);
      expect(useFuelSheets.getState().sheet).toBeNull();
      expect(alert).toHaveBeenCalledWith("Food not found", expect.any(String));
      alert.mockRestore();
    });
  });

  it("opens a logged food on its serving and amount, in its meal", async () => {
    setup([entry()]);
    act(() => useFuelSheets.getState().openFood("e-bagel", "Bagel"));
    await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));
    const p = mockProbe.last!;
    expect(p.visible).toBe(true);
    expect(p.title).toBe("Bagel");
    expect(p.source).toEqual({
      kind: "database",
      text: "From Open Food Facts",
    });
    expect(p.servings[0]?.label).toBe("1 serving (85 g)");
    expect(p.weightLabel).toBe("106 g");
    expect(Math.round(p.macros.kcal)).toBe(230);
    expect(p.confirmLabel).toBe("Save");
    await waitFor(() => expect(mockProbe.last?.mealLabel).toBe("Breakfast"));
    // The meal is shown, not changed (PUT can't move it between meals).
    expect(mockProbe.last?.onSelectMeal).toBeUndefined();
  });

  it("saves a changed amount and closes", async () => {
    const { storage } = setup([entry()]);
    act(() => useFuelSheets.getState().openFood("e-bagel", "Bagel"));
    await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));

    act(() => mockProbe.last!.onPickChip(2));
    await waitFor(() => expect(mockProbe.last?.amountText).toBe("2"));
    await act(async () => {
      mockProbe.last!.onConfirm();
    });

    await waitFor(() => expect(entries(storage)[0]?.servings).toBe(2));
    expect(entries(storage)[0]?.kcal).toBe(368);
    expect(useFuelSheets.getState().sheet).toBeNull();
    expect(useFuelSheets.getState().rev).toBeGreaterThan(0);
    // The queued PUT drains to the server.
    await waitFor(() =>
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "https://api.test/nutrition/entries/e-bagel",
        expect.objectContaining({ method: "PUT" }),
      ),
    );
  });

  describe("when the create syncs while the view is open (Inspector Brad, #625)", () => {
    it("saves to the server id the entry was swapped to", async () => {
      const { storage } = setup([entry({ id: "local-abc" })]);
      act(() => useFuelSheets.getState().openFood("local-abc", "Bagel"));
      await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));

      // The create's reply re-keys the cached entry under the server id.
      act(() => storage.swapLocalNutritionEntryId("local-abc", "srv-1"));

      act(() => mockProbe.last!.onPickChip(2));
      await waitFor(() => expect(mockProbe.last?.amountText).toBe("2"));
      await act(async () => {
        mockProbe.last!.onConfirm();
      });

      await waitFor(() =>
        expect(globalThis.fetch).toHaveBeenCalledWith(
          "https://api.test/nutrition/entries/srv-1",
          expect.objectContaining({ method: "PUT" }),
        ),
      );
      expect(globalThis.fetch).not.toHaveBeenCalledWith(
        "https://api.test/nutrition/entries/local-abc",
        expect.anything(),
      );
      expect(entries(storage)).toEqual([
        expect.objectContaining({ id: "srv-1", servings: 2 }),
      ]);
    });

    it("removes the server row after a swap", async () => {
      const { storage } = setup([entry({ id: "local-abc" })]);
      act(() => useFuelSheets.getState().openFood("local-abc", "Bagel"));
      await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));
      act(() => storage.swapLocalNutritionEntryId("local-abc", "srv-1"));

      await act(async () => {
        mockProbe.last!.onRemove();
      });

      await waitFor(() =>
        expect(globalThis.fetch).toHaveBeenCalledWith(
          "https://api.test/nutrition/entries/srv-1",
          expect.objectContaining({ method: "DELETE" }),
        ),
      );
      expect(entries(storage)).toHaveLength(0);
      expect(useFuelSheets.getState().sheet).toBeNull();
    });

    it("finds the entry after a refresh replaced the day with server rows", async () => {
      const { storage } = setup([entry({ id: "local-abc" })]);
      act(() => useFuelSheets.getState().openFood("local-abc", "Bagel"));
      await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));
      act(() =>
        storage.cacheFuelToday(
          USER,
          TODAY,
          day([
            entry({ id: "local-other", foodId: "f-x" }),
            entry({ id: "srv-9" }),
          ]),
        ),
      );

      await act(async () => {
        mockProbe.last!.onRemove();
      });

      await waitFor(() =>
        expect(globalThis.fetch).toHaveBeenCalledWith(
          "https://api.test/nutrition/entries/srv-9",
          expect.objectContaining({ method: "DELETE" }),
        ),
      );
      expect(entries(storage).map((e) => e.id)).toEqual(["local-other"]);
    });
  });

  describe("when the entry has gone", () => {
    it("closes and says so instead of saving", async () => {
      const alert = jest
        .spyOn(popUps, "showPopUp")
        .mockImplementation(() => ({ dismiss: () => {} }));
      const { storage } = setup([entry()]);
      act(() => useFuelSheets.getState().openFood("e-bagel", "Bagel"));
      await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));
      act(() => storage.cacheFuelToday(USER, TODAY, day([])));

      act(() => mockProbe.last!.onPickChip(2));
      await waitFor(() => expect(mockProbe.last?.amountText).toBe("2"));
      await act(async () => {
        mockProbe.last!.onConfirm();
      });

      await waitFor(() => expect(useFuelSheets.getState().sheet).toBeNull());
      expect(alert).toHaveBeenCalledWith("Food not found", expect.any(String));
      expect(storage.getPendingMutations()).toEqual([]);
      expect(globalThis.fetch).not.toHaveBeenCalled();
      alert.mockRestore();
    });

    it("closes and says so instead of removing", async () => {
      const alert = jest
        .spyOn(popUps, "showPopUp")
        .mockImplementation(() => ({ dismiss: () => {} }));
      const { storage } = setup([entry({ id: "local-abc" })]);
      act(() => useFuelSheets.getState().openFood("local-abc", "Bagel"));
      await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));
      act(() => storage.cacheFuelToday(USER, TODAY, day([])));

      await act(async () => {
        mockProbe.last!.onRemove();
      });

      expect(useFuelSheets.getState().sheet).toBeNull();
      expect(alert).toHaveBeenCalledWith("Food not found", expect.any(String));
      expect(globalThis.fetch).not.toHaveBeenCalled();
      alert.mockRestore();
    });
  });

  it("closes without a PUT when nothing changed", async () => {
    const { storage } = setup([entry()]);
    act(() => useFuelSheets.getState().openFood("e-bagel", "Bagel"));
    await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));
    await act(async () => {
      mockProbe.last!.onConfirm();
    });
    await waitFor(() => expect(useFuelSheets.getState().sheet).toBeNull());
    expect(storage.getPendingMutations()).toEqual([]);
  });

  it("won't save an empty amount", async () => {
    const { storage } = setup([entry()]);
    act(() => useFuelSheets.getState().openFood("e-bagel", "Bagel"));
    await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));
    act(() => mockProbe.last!.onChangeAmount(""));
    await waitFor(() => expect(mockProbe.last?.canConfirm).toBe(false));
    await act(async () => {
      mockProbe.last!.onConfirm();
    });
    expect(useFuelSheets.getState().sheet).toBe("food");
    expect(entries(storage)[0]?.servings).toBe(1.25);
  });

  it("removes the food from its meal", async () => {
    const { storage } = setup([entry()]);
    act(() => useFuelSheets.getState().openFood("e-bagel", "Bagel"));
    await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));
    await act(async () => {
      mockProbe.last!.onRemove();
    });
    await waitFor(() => expect(entries(storage)).toHaveLength(0));
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("opens an entry with no food behind it by the portion, under its meal", async () => {
    const quick = entry({
      id: "e-q",
      foodId: null,
      mealSlot: "snack",
      userMealId: "m-4",
      servings: 1,
      kcal: 450,
      proteinG: 35,
      carbsG: 40,
      fatG: 15,
      customName: "Takeaway burrito",
    });
    const { storage } = setup([quick]);
    act(() => useFuelSheets.getState().openFood("e-q", "Takeaway burrito"));
    await waitFor(() => expect(mockProbe.last?.amountText).toBe("1"));
    expect(mockProbe.last?.source).toEqual({
      kind: "quick",
      text: "Quick log",
    });
    expect(mockProbe.last?.weightLabel).toBeNull();
    expect(mockProbe.last?.factsFor).toBe("1 portion");
    await waitFor(() => expect(mockProbe.last?.mealLabel).toBe("Meal 4"));

    act(() => mockProbe.last!.onChangeAmount("0.5"));
    await waitFor(() => expect(mockProbe.last?.factsFor).toBe("0.5 portions"));
    await act(async () => {
      mockProbe.last!.onConfirm();
    });
    await waitFor(() => expect(entries(storage)[0]?.kcal).toBe(225));
    expect(entries(storage)[0]?.servings).toBe(0.5);
  });

  it("uses the default meals before Your meals have loaded", async () => {
    setup([entry({ mealSlot: "dinner" })], []);
    act(() => useFuelSheets.getState().openFood("e-bagel", "Bagel"));
    await waitFor(() => expect(mockProbe.last?.mealLabel).toBe("Dinner"));
  });

  it("falls back to the slot's name when no meal logs to that slot", async () => {
    setup([entry({ mealSlot: "lunch" })]);
    act(() => useFuelSheets.getState().openFood("e-bagel", "Bagel"));
    await waitFor(() => expect(mockProbe.last?.mealLabel).toBe("Lunch"));
    expect(mockProbe.last?.mealKey).toBe("");
  });

  it("ignores a dismiss once another sheet has taken over", async () => {
    setup([entry()]);
    act(() => useFuelSheets.getState().openFood("e-bagel", "Bagel"));
    await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));
    act(() => useFuelSheets.getState().openScan("lunch"));
    act(() => mockProbe.last!.onClose());
    expect(useFuelSheets.getState().sheet).toBe("scan");
    act(() => useFuelSheets.getState().close());
  });

  it("closes on a dismiss of the open view", async () => {
    setup([entry()]);
    act(() => useFuelSheets.getState().openFood("e-bagel", "Bagel"));
    await waitFor(() => expect(mockProbe.last?.amountText).toBe("1.25"));
    act(() => mockProbe.last!.onClose());
    expect(useFuelSheets.getState().sheet).toBeNull();
  });
});
