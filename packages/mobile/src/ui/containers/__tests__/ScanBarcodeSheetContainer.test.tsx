import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { localDayISO, previousDayISO } from "@/shared/utils";
import type { Food } from "@/domain/models/nutrition";
import type { UserMeal } from "@/domain/models/userMeals";
import { useFuelSheets } from "@/state/fuel-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { ScanBarcodeSheetProps } from "@/ui/presenters/ScanBarcodeSheetPresenter";
import { ScanBarcodeSheetContainer } from "../ScanBarcodeSheetContainer";
import { settle } from "../../../../__tests__/test-utils";

const mockProbe: { last: ScanBarcodeSheetProps | null } = { last: null };

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
jest.mock("@/ui/presenters/ScanBarcodeSheetPresenter", () => ({
  ScanBarcodeSheetPresenter: (props: ScanBarcodeSheetProps) => {
    mockProbe.last = props;
    return null;
  },
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

// PER-266: where a quick-action log goes; the moves have their own tests.
const mockShowLoggedFood = jest.fn();
jest.mock("@/ui/navigation/showLogged", () => ({
  showLoggedFood: (...a: unknown[]) => mockShowLoggedFood(...a),
}));

const USER = "user-1";
const food: Food = {
  id: "f1",
  name: "Oatmeal",
  brand: null,
  barcode: "5012345678900",
  kcal: 300,
  proteinG: 10,
  carbsG: 50,
  fatG: 5,
  servingSize: 100,
  servingUnit: "g",
  servingQuantity: null,
  source: "openfoodfacts",
  createdBy: null,
};

function makeAdapters() {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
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
  return {
    storage,
    adapters: {
      api,
      auth,
      storage,
      health: {} as Adapters["health"],
      notifications: {} as Adapters["notifications"],
      netInfo: {
        isConnected: async () => true,
        subscribe: () => () => {},
      } as unknown as Adapters["netInfo"],
    } as Adapters,
  };
}

function Wrapper({
  adapters,
  children,
}: {
  adapters: Adapters;
  children: ReactNode;
}) {
  return <AdapterProvider adapters={adapters}>{children}</AdapterProvider>;
}

describe("ScanBarcodeSheetContainer", () => {
  beforeEach(() => {
    mockProbe.last = null;
    jest.clearAllMocks();
    act(() =>
      useFuelSheets.setState({
        sheet: null,
        slot: "breakfast",
        date: localDayISO(),
        rev: 0,
        userMealId: null,
      }),
    );
  });

  it("resolves a cached barcode to the N3 food view", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    render(
      <Wrapper adapters={adapters}>
        <ScanBarcodeSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openScan("snack"));
    expect(mockProbe.last?.visible).toBe(true);
    expect(mockProbe.last?.view).toBeNull();

    await scan("5012345678900");

    await waitFor(() => expect(mockProbe.last?.stage).toBe("found"));
    const view = mockProbe.last!.view!;
    expect(view.title).toBe("Oatmeal");
    expect(view.source).toEqual({
      kind: "scanned",
      text: "Scanned · Open Food Facts",
    });
    expect(view.amountText).toBe("1");
    expect(view.macros.kcal).toBe(300);
    expect(view.weightLabel).toBe("100 g");
    expect(view.factsFor).toBe("100 g");
    // No meals cached yet: the slot the sheet opened for.
    expect(mockProbe.last?.logLabel).toBe("Log 300 kcal to Snack");
  });

  it("logs the found food and closes", async () => {
    const { storage } = await openFound();

    await act(async () => {
      mockProbe.last!.onLog();
    });

    await waitFor(() =>
      expect(
        storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.snack
          .length,
      ).toBe(1),
    );
    expect(useFuelSheets.getState().sheet).toBeNull();
    expect(useFuelSheets.getState().rev).toBe(1);
  });

  it("goes to Fuel after logging from quick actions, and not otherwise (PER-266)", async () => {
    await openFound();
    await act(async () => {
      mockProbe.last!.onLog();
    });
    expect(mockShowLoggedFood).not.toHaveBeenCalled();

    act(() => useFuelSheets.getState().openQuickAdd("snack", null, true));
    act(() => useFuelSheets.getState().openScan("snack"));
    await scan("5012345678900");
    await waitFor(() => expect(mockProbe.last?.stage).toBe("found"));
    await act(async () => {
      mockProbe.last!.onLog();
    });
    await waitFor(() =>
      expect(mockShowLoggedFood).toHaveBeenCalledWith(
        expect.objectContaining({ mealSlot: "snack" }),
        localDayISO(),
      ),
    );
  });

  it("logs from the check in the corner too", async () => {
    const { storage } = await openFound();
    await act(async () => {
      mockProbe.last!.view!.onConfirm();
    });
    await waitFor(() =>
      expect(
        storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.snack
          .length,
      ).toBe(1),
    );
  });

  it("logs any typed amount, and won't log an empty one", async () => {
    const { storage } = await openFound();

    act(() => mockProbe.last!.view!.onChangeAmount("1,5"));
    await waitFor(() => expect(mockProbe.last?.view?.macros.kcal).toBe(450));
    expect(mockProbe.last?.view?.weightLabel).toBe("150 g");
    expect(mockProbe.last?.logLabel).toBe("Log 450 kcal to Snack");

    act(() => mockProbe.last!.view!.onChangeAmount(""));
    await waitFor(() => expect(mockProbe.last?.canLog).toBe(false));
    await act(async () => {
      mockProbe.last!.onLog();
    });
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.snack
        .length ?? 0,
    ).toBe(0);

    act(() => mockProbe.last!.view!.onChangeAmount("2.25"));
    await waitFor(() => expect(mockProbe.last?.canLog).toBe(true));
    await act(async () => {
      mockProbe.last!.onLog();
    });
    await waitFor(() => {
      const e = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
        .snack[0];
      expect(e?.servings).toBe(2.25);
    });
  });

  it("switches serving without changing how much food it is, and the chips pick the own serving", async () => {
    await openFound();
    expect(mockProbe.last?.view?.servings.map((s) => s.label)).toEqual([
      "100 g",
      "1 g",
    ]);
    act(() => mockProbe.last!.view!.onSelectServing("1"));
    await waitFor(() => expect(mockProbe.last?.view?.amountText).toBe("100"));
    expect(mockProbe.last?.view?.macros.kcal).toBe(300);

    act(() => mockProbe.last!.view!.onPickChip(0.5));
    await waitFor(() => expect(mockProbe.last?.view?.amountText).toBe("0.5"));
    expect(mockProbe.last?.view?.servingKey).toBe("own");
    expect(mockProbe.last?.view?.chips.find((c) => c.on)?.value).toBe(0.5);
    expect(mockProbe.last?.view?.macros.kcal).toBe(150);
  });

  it("logs into the chosen one of Your meals", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    storage.cacheUserMeals(USER, MEALS);
    (adapters.api as InMemoryApiAdapter).userMeals = MEALS;
    render(
      <Wrapper adapters={adapters}>
        <ScanBarcodeSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openScan("breakfast"));
    await scan("5012345678900");
    await waitFor(() => expect(mockProbe.last?.stage).toBe("found"));
    await waitFor(() =>
      expect(mockProbe.last?.view?.meals.map((m) => m.label)).toEqual([
        "Breakfast",
        "Meal 4",
      ]),
    );
    expect(mockProbe.last?.view?.mealLabel).toBe("Breakfast");

    act(() => mockProbe.last!.view!.onSelectMeal!("m-4"));
    await waitFor(() =>
      expect(mockProbe.last?.logLabel).toBe("Log 300 kcal to Meal 4"),
    );
    await act(async () => {
      mockProbe.last!.onLog();
    });
    await waitFor(() => {
      const e = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
        .snack[0];
      expect(e?.userMealId).toBe("m-4");
    });
  });

  it("hands over to Quick log for the same meal", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    storage.cacheUserMeals(USER, MEALS);
    (adapters.api as InMemoryApiAdapter).userMeals = MEALS;
    render(
      <Wrapper adapters={adapters}>
        <ScanBarcodeSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openScan("snack", "m-4"));
    await scan("5012345678900");
    await waitFor(() => expect(mockProbe.last?.view?.mealLabel).toBe("Meal 4"));

    act(() => mockProbe.last!.onQuickLog());
    const st = useFuelSheets.getState();
    expect(st.sheet).toBe("quickLog");
    expect(st.slot).toBe("snack");
    expect(st.userMealId).toBe("m-4");
  });

  it("falls back to the slot when every meal is archived", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    const archived = MEALS.map((m) => ({
      ...m,
      archivedAt: "2026-11-01T00:00:00Z",
    }));
    storage.cacheUserMeals(USER, archived);
    (adapters.api as InMemoryApiAdapter).userMeals = archived;
    render(
      <Wrapper adapters={adapters}>
        <ScanBarcodeSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openScan("dinner"));
    await scan("5012345678900");
    await waitFor(() => expect(mockProbe.last?.stage).toBe("found"));
    await waitFor(() =>
      expect(mockProbe.last?.logLabel).toBe("Log 300 kcal to Dinner"),
    );
    act(() => mockProbe.last!.onQuickLog());
    expect(useFuelSheets.getState().slot).toBe("dinner");
    expect(useFuelSheets.getState().userMealId).toBeNull();
  });

  it("hands over to Quick log for the slot before meals load", async () => {
    await openFound();
    act(() => mockProbe.last!.onQuickLog());
    expect(useFuelSheets.getState().sheet).toBe("quickLog");
    expect(useFuelSheets.getState().slot).toBe("snack");
  });

  it("says when a barcode isn't in the database", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <ScanBarcodeSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openScan());
    await scan("9999999999999");
    await waitFor(() => expect(mockProbe.last?.stage).toBe("not-found"));
    expect(mockProbe.last?.view).toBeNull();
  });

  it("says when the barcode service is down, and asks for the camera", async () => {
    const { adapters } = makeAdapters();
    (adapters.api as InMemoryApiAdapter).nextBarcodeError = {
      status: 503,
      message: "down",
    };
    render(
      <Wrapper adapters={adapters}>
        <ScanBarcodeSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openScan());
    expect(mockProbe.last?.hasPermission).toBe(true);
    act(() => mockProbe.last!.onRequestPermission());
    await scan("9999999999999");
    await waitFor(() => expect(mockProbe.last?.stage).toBe("unavailable"));
  });

  it("closes the store on a dismiss, but not after a handoff", async () => {
    await openFound();
    act(() => mockProbe.last!.onQuickLog());
    act(() => mockProbe.last!.onClose());
    expect(useFuelSheets.getState().sheet).toBe("quickLog");

    act(() => useFuelSheets.getState().openScan("snack"));
    act(() => mockProbe.last!.onClose());
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("debounces duplicate reads, then resets on rescan", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    render(
      <Wrapper adapters={adapters}>
        <ScanBarcodeSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openScan());
    await act(async () => {
      mockProbe.last!.onBarcodeScanned("5012345678900");
      mockProbe.last!.onBarcodeScanned("5012345678900");
    });
    await waitFor(() => expect(mockProbe.last?.stage).toBe("found"));
    act(() => mockProbe.last!.onRescan());
    expect(mockProbe.last?.stage).toBe("scanning");
  });

  it("falls back to the offline state when uncached and offline", async () => {
    const { adapters } = makeAdapters();
    (adapters as { netInfo: unknown }).netInfo = {
      isConnected: async () => false,
      subscribe: (cb: (c: boolean) => void) => {
        cb(false);
        return () => {};
      },
    };
    render(
      <Wrapper adapters={adapters}>
        <ScanBarcodeSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openScan());
    await scan("0000000000000");
    await waitFor(() => expect(mockProbe.last?.stage).toBe("offline"));
  });

  it("logs onto the active day, not always today (BRIEF-7 QA-20)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    const pastDay = previousDayISO(previousDayISO(localDayISO()));
    render(
      <Wrapper adapters={adapters}>
        <ScanBarcodeSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().setDate(pastDay));
    act(() => useFuelSheets.getState().openScan("snack"));
    await scan("5012345678900");
    await waitFor(() => expect(mockProbe.last?.stage).toBe("found"));

    await act(async () => {
      mockProbe.last!.onLog();
    });

    await waitFor(() =>
      expect(
        storage.getCachedFuelToday(USER, pastDay)?.entriesBySlot.snack.length,
      ).toBe(1),
    );
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.snack
        .length ?? 0,
    ).toBe(0);
  });

  it("surfaces a day-context line only when the active day isn't today", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <ScanBarcodeSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openScan("snack"));
    expect(mockProbe.last?.dayContext).toBeUndefined();

    act(() => useFuelSheets.getState().setDate(previousDayISO(localDayISO())));
    expect(mockProbe.last?.dayContext).toEqual(expect.any(String));
    await settle();
  });

  it("opens on the 240 g pack with its per-100 g facts, and logs the pack (PER-95, canvas N2c)", async () => {
    const { adapters, storage } = makeAdapters();
    // Chicken tikka: label macros per 100 g, pack serving 240 g.
    storage.cacheFoods([
      {
        ...food,
        id: "f-tikka",
        name: "Simply Tikka Chicken Breast Pieces",
        barcode: "5000000000240",
        kcal: 139,
        proteinG: 28.75,
        carbsG: 0.83,
        fatG: 2.08,
        servingQuantity: 240,
      },
    ]);
    render(
      <Wrapper adapters={adapters}>
        <ScanBarcodeSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openScan("snack"));
    await scan("5000000000240");
    await waitFor(() => expect(mockProbe.last?.stage).toBe("found"));
    const view = mockProbe.last!.view!;
    expect(view.servings[0]?.label).toBe("1 serving (240 g)");
    expect(view.weightLabel).toBe("240 g");
    expect(view.factsFor).toBe("240 g");
    expect(Math.round(view.macros.kcal)).toBe(334);
    expect(Math.round(view.per100!.kcal)).toBe(139);
    expect(view.chips.map((c) => c.label)).toEqual([
      "½",
      "¾",
      "1 serving",
      "1½",
      "2",
    ]);
    expect(mockProbe.last?.logLabel).toBe("Log 334 kcal to Snack");

    await act(async () => {
      mockProbe.last!.onLog();
    });
    await waitFor(() => {
      const e = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
        .snack[0];
      expect(e?.servings).toBeCloseTo(2.4);
      expect(e?.kcal).toBe(334);
    });
  });
});

async function scan(code: string) {
  await act(async () => {
    mockProbe.last!.onBarcodeScanned(code);
  });
}

async function openFound() {
  const made = makeAdapters();
  made.storage.cacheFoods([food]);
  render(
    <Wrapper adapters={made.adapters}>
      <ScanBarcodeSheetContainer />
    </Wrapper>,
  );
  act(() => useFuelSheets.getState().openScan("snack"));
  await scan("5012345678900");
  await waitFor(() => expect(mockProbe.last?.stage).toBe("found"));
  return made;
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
