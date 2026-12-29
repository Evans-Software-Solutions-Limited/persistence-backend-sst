import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import * as Haptics from "expo-haptics";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { addDaysISO, localDayISO, previousDayISO } from "@/shared/utils";
import { useAddRecipeMenu } from "@/state/add-recipe-menu";
import { useFuelSheets } from "@/state/fuel-sheets";
import { usePlanSheets } from "@/state/plan-sheets";
import type {
  Food,
  FuelToday,
  NutritionTarget,
} from "@/domain/models/nutrition";
import type { ProfilePageData } from "@/domain/models/profilePage";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { FuelPresenterProps } from "@/ui/presenters/FuelPresenter";
import { clearShoppingListCommand } from "@/application/commands/nutritionPlans.command";
import { localIdFactory } from "@/application/commands/localId";
import type { PlansShoppingList } from "@/domain/models/nutritionPlans";
import { FuelContainer } from "../FuelContainer";
import { settle } from "../../../../__tests__/settle";

const mockPush = jest.fn();
const mockProbe: { last: FuelPresenterProps | null } = { last: null };
// Holder so a test can re-fire the focus callback (simulate returning to Fuel).
const mockFuelFocus: { cb: (() => void | (() => void)) | null } = { cb: null };

jest.mock("expo-router", () => {
  const React = jest.requireActual("react") as typeof import("react");
  return {
    useRouter: () => ({ push: mockPush }),
    useNavigation: () => ({ addListener: () => () => {} }),
    // Capture + run once on mount (= first focus, which useRefreshOnFocus
    // skips); a test re-fires via mockFuelFocus.cb() to exercise re-entry.
    useFocusEffect: (cb: () => void | (() => void)) => {
      mockFuelFocus.cb = cb;
      React.useEffect(cb, [cb]);
    },
  };
});
jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
jest.mock("@/ui/presenters/FuelPresenter", () => ({
  FuelPresenter: (props: FuelPresenterProps) => {
    mockProbe.last = props;
    return null;
  },
}));
// The AI gate pulls react-query (useMySubscription) which needs a provider;
// the gate's own logic is unit-tested elsewhere — stub it locked for M9.
jest.mock("@/ui/hooks/useNutritionAiGate", () => ({
  useNutritionAiGate: () => ({
    allowed: false,
    reason: "tier",
    gateProps: { onUpgrade: jest.fn() },
  }),
}));
// `useMealprintGate` pulls react-query; the Log's quick actions read it.
const mockMealprintGate = {
  allowed: true,
  isResolved: true,
};
jest.mock("@/ui/hooks/useMealprintGate", () => ({
  useMealprintGate: () => mockMealprintGate,
}));

const mockFetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));
(globalThis as Record<string, unknown>).fetch = mockFetch;

const USER = "user-1";

const target: NutritionTarget = {
  userId: USER,
  dailyKcal: 2000,
  proteinG: 150,
  carbsG: 200,
  fatG: 60,
  waterCups: 10,
  preset: "custom",
  setByUserId: null,
  setByName: null,
  updatedAt: null,
};

const food: Food = {
  id: "f1",
  name: "Oatmeal",
  brand: null,
  barcode: "1",
  kcal: 300,
  proteinG: 10,
  carbsG: 50,
  fatG: 5,
  servingSize: 100,
  servingUnit: "g",
  servingQuantity: null,
  source: "user",
  createdBy: USER,
};

function makeFuel(): FuelToday {
  return {
    date: localDayISO(),
    targets: target,
    consumed: { kcal: 300, proteinG: 10, carbsG: 50, fatG: 5, waterCups: 4 },
    remainingKcal: 1700,
    entriesBySlot: {
      breakfast: [
        {
          id: "e1",
          userId: USER,
          foodId: "f1",
          recipeId: null,
          mealId: null,
          mealSlot: "breakfast",
          servings: 1,
          kcal: 300,
          proteinG: 10,
          carbsG: 50,
          fatG: 5,
          loggedAt: `${localDayISO()}T08:00:00.000Z`,
          loggedByUserId: null,
          aiEstimated: false,
          aiConfidence: null,
          customName: null,
        },
      ],
      lunch: [],
      snack: [],
      dinner: [],
    },
  };
}

function makeAdapters(): {
  adapters: Adapters;
  storage: InMemoryStorageAdapter;
} {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "alex@example.com",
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
    },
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

describe("FuelContainer", () => {
  beforeEach(() => {
    mockProbe.last = null;
    mockPush.mockClear();
    mockMealprintGate.allowed = true;
    mockMealprintGate.isResolved = true;
    jest.clearAllMocks();
  });

  it("re-pulls the day's fuel when the tab regains focus (skips the mount focus)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());
    const spy = jest.spyOn(adapters.api, "getFuelToday");
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    const before = spy.mock.calls.length;
    // Re-entry (second focus) → refresh; the mount focus was skipped.
    await act(async () => {
      mockFuelFocus.cb?.();
    });
    await waitFor(() => expect(spy.mock.calls.length).toBeGreaterThan(before));
  });

  it("opens the N3 food view when a logged food is tapped (PER-173)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    act(() => mockProbe.last!.onPressRow!("e1", "breakfast"));
    const st = useFuelSheets.getState();
    expect(st.sheet).toBe("food");
    expect(st.foodEntryId).toBe("e1");
    expect(st.foodTitle).toBe("Oatmeal");
    // The tapped entry rides along, so the view can find it after a sync.
    expect(st.foodTapped).toEqual(expect.objectContaining({ id: "e1" }));
    act(() => useFuelSheets.getState().close());
  });

  it("derives the presenter view-model from the cached day aggregate", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());

    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );

    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    const p = mockProbe.last!;
    expect(p.consumedKcal).toBe(300);
    expect(p.targetKcal).toBe(2000);
    expect(p.consumedCarbsG).toBe(50);
    expect(p.macros.map((m) => m.label)).toEqual(["Protein", "Carbs", "Fat"]);
    // entry name resolved from the cached food
    const breakfast = p.slots.find((s) => s.slot === "breakfast")!;
    expect(breakfast.rows[0]?.name).toBe("Oatmeal");
    // Canvas N1 day label, and the meal's per-meal summary (PER-132).
    expect(p.dateLabel).toMatch(/^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/);
    expect(p.selectedDate).toBe(localDayISO());
    expect(breakfast.kcal).toBe(300);
    expect(breakfast.macroLine).toBe("50g C · 5g F · 10g P");
    // Before Your meals is fetched, the four defaults are placeholders.
    expect(p.slots.map((s) => s.label)).toEqual([
      "Breakfast",
      "Lunch",
      "Snack",
      "Dinner",
    ]);
    // The week strip: 7 days, today selected.
    expect(p.week).toHaveLength(7);
    expect(p.week.find((d) => d.selected)?.state).toBe("today");
  });

  it("groups entries under Your meals once fetched; 1.2.0 entries go to their slot's default (PER-132)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    const fuel = makeFuel();
    const oldEntry = fuel.entriesBySlot.breakfast[0]!;
    fuel.entriesBySlot.snack = [
      { ...oldEntry, id: "e-new", mealSlot: "snack", userMealId: "um-pre" },
      { ...oldEntry, id: "e-old", mealSlot: "snack" },
    ];
    storage.cacheFuelToday(USER, localDayISO(), fuel);
    const meals = [
      ["um-b", "Breakfast", "breakfast", "breakfast"],
      ["um-pre", "Pre-workout", "snack", null],
      ["um-l", "Lunch", "lunch", "lunch"],
      ["um-s", "Snack", "snack", "snack"],
      ["um-d", "Dinner", "dinner", "dinner"],
    ].map(([id, name, logSlot, defaultKey], i) => ({
      id: id as string,
      name: name as string,
      logSlot: logSlot as "snack",
      sortOrder: i,
      defaultKey: defaultKey as "snack" | null,
      clientRequestId: null,
      archivedAt: null,
      updatedAt: "2026-11-20T00:00:00.000Z",
    }));
    storage.cacheUserMeals(USER, meals);
    (adapters.api as InMemoryApiAdapter).userMeals = meals;
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    const p = mockProbe.last!;
    expect(p.slots.map((s) => s.label)).toEqual([
      "Breakfast",
      "Pre-workout",
      "Lunch",
      "Snack",
      "Dinner",
    ]);
    expect(p.slots[1]!.rows.map((r) => r.id)).toEqual(["e-new"]);
    // The entry with no userMealId (1.2.0) sits under the seeded Snack.
    expect(p.slots[3]!.rows.map((r) => r.id)).toEqual(["e-old"]);
  });

  it("locks the AI (Snap) affordance in M9", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    expect(mockProbe.last?.quickActions.aiLocked).toBe(true);
  });

  it("Plan and Meals are sections of Fuel, each with its own content (PER-133)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    expect(mockProbe.last!.section).toBe("log");
    expect(mockProbe.last!.sectionContent).toBeNull();
    act(() => mockProbe.last!.onSection("plan"));
    expect(mockProbe.last!.section).toBe("plan");
    expect(mockProbe.last!.sectionContent).not.toBeNull();
    // The Plan tab reads its data whenever it shows, and opens a coach
    // plan's sheet only while Fuel is focused.
    const content = mockProbe.last!.sectionContent as {
      props: { active: boolean; autoOpen: boolean };
    };
    expect(content.props).toMatchObject({ active: true, autoOpen: true });
    act(() => mockProbe.last!.onRefresh());
    act(() => mockProbe.last!.onSection("meals"));
    expect(mockProbe.last!.section).toBe("meals");
    expect(mockProbe.last!.sectionContent).not.toBeNull();
    act(() => mockProbe.last!.onNew!());
    expect(useAddRecipeMenu.getState().open).toBe(true);
    act(() => useAddRecipeMenu.getState().closeMenu());
    expect(mockPush).not.toHaveBeenCalledWith("/(app)/fuel/recipes");
    await settle();
  });

  it("opens the section another screen asks for, once (PER-134; the retired /fuel/plan-today redirect)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    expect(mockProbe.last!.section).toBe("log");
    act(() => usePlanSheets.getState().showFuelSection("plan"));
    await waitFor(() => expect(mockProbe.last!.section).toBe("plan"));
    // The request is consumed, so a later visit isn't forced back to Plan.
    expect(usePlanSheets.getState().fuelSection).toBeNull();
    act(() => mockProbe.last!.onSection("log"));
    expect(mockProbe.last!.section).toBe("log");
  });

  it("opens the Log on the day a Plan-tab log went to (Brad, 15 Dec)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    // On Plan, browsing an earlier day.
    const earlier = addDaysISO(localDayISO(), -3);
    act(() => mockProbe.last!.onSection("plan"));
    act(() => mockProbe.last!.onSelectDay(earlier));
    await waitFor(() => expect(mockProbe.last!.selectedDate).toBe(earlier));
    act(() => usePlanSheets.getState().showFuelSection("log", localDayISO()));
    await waitFor(() => expect(mockProbe.last!.section).toBe("log"));
    expect(mockProbe.last!.selectedDate).toBe(localDayISO());
    expect(usePlanSheets.getState()).toMatchObject({
      fuelSection: null,
      fuelDate: null,
    });
    // A future day is clamped to today, like every other day pick.
    act(() => mockProbe.last!.onSelectDay(earlier));
    await waitFor(() => expect(mockProbe.last!.selectedDate).toBe(earlier));
    act(() =>
      usePlanSheets
        .getState()
        .showFuelSection("log", addDaysISO(localDayISO(), 2)),
    );
    await waitFor(() =>
      expect(mockProbe.last!.selectedDate).toBe(localDayISO()),
    );
  });

  it("names the meal a quick log went into until it has been shown (PER-266)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    const show = (userMealId: string | null) =>
      act(() =>
        usePlanSheets.getState().showFuelSection("log", localDayISO(), {
          mealSlot: "lunch",
          userMealId,
        }),
      );
    // No meal named: the slot's own.
    show(null);
    const lunch = mockProbe.last!.slots.find((m) => m.slot === "lunch")!;
    await waitFor(() => expect(mockProbe.last!.revealMealKey).toBe(lunch.key));
    expect(usePlanSheets.getState().fuelMeal).toBeNull();
    act(() => mockProbe.last!.onMealRevealed!());
    expect(mockProbe.last!.revealMealKey).toBeNull();
    // A meal named: that one.
    const last = mockProbe.last!.slots.at(-1)!;
    show(last.key);
    await waitFor(() => expect(mockProbe.last!.revealMealKey).toBe(last.key));
  });

  it("fires the goal-hit haptic when a log moves the day into the target band", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    expect(Haptics.notificationAsync as jest.Mock).not.toHaveBeenCalled();
    // A sheet logs food that lands every macro on target.
    storage.cacheFuelToday(USER, localDayISO(), {
      ...makeFuel(),
      consumed: {
        kcal: 2000,
        proteinG: 150,
        carbsG: 200,
        fatG: 60,
        waterCups: 4,
      },
      remainingKcal: 0,
    });
    act(() => useFuelSheets.getState().notifyMutated());
    await waitFor(() => expect(mockProbe.last?.consumedKcal).toBe(2000));
    expect(Haptics.notificationAsync as jest.Mock).toHaveBeenCalledWith(
      Haptics.NotificationFeedbackType.Success,
    );
  });

  it("a cached Mealprint day plan adds no planned rows or plan actions to the Log (PER-178)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());
    const plan = {
      id: "plan-1",
      userId: USER,
      status: "active" as const,
      planDate: localDayISO(),
      groupId: null,
      mealsPerDay: 1,
      effortLevel: "balanced" as const,
      targetKcal: 2200,
      targetProteinG: 160,
      targetCarbsG: 220,
      targetFatG: 70,
      source: "ai",
      createdByUserId: null,
      createdAt: null,
      acceptedAt: null,
      meals: [
        {
          id: "meal-1",
          sortOrder: 0,
          label: "Chicken & rice bowl",
          logSlot: "dinner" as const,
          recipeId: null,
          mealId: null,
          items: null,
          kcal: 640,
          proteinG: 45,
          carbsG: 60,
          fatG: 15,
          aiReason: null,
          state: "planned" as const,
          loggedEntryId: null,
        },
      ],
    };
    storage.cacheMealPlan(USER, plan);
    (adapters.api as InMemoryApiAdapter).activePlanByDate.set(
      localDayISO(),
      plan,
    );
    const getActivePlan = jest.spyOn(adapters.api, "getActivePlan");
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    const props = mockProbe.last! as unknown as Record<string, unknown>;
    // The old Today's plan surfacing is gone: no planned-row data on any
    // meal, no Edit / Clear handlers, no planned-row "Log it".
    for (const slot of mockProbe.last!.slots) {
      expect(slot).not.toHaveProperty("ghostRows");
    }
    expect(props).not.toHaveProperty("mealprintPlanProgress");
    expect(props).not.toHaveProperty("onEditPlan");
    expect(props).not.toHaveProperty("onClearPlan");
    expect(props).not.toHaveProperty("onLogGhost");
    // The Log no longer reads the day plan at all.
    expect(getActivePlan).not.toHaveBeenCalled();
    // Dinner shows only what was logged, never the planned meal.
    const dinner = mockProbe.last!.slots.find((s) => s.slot === "dinner")!;
    expect(dinner.rows.map((r) => r.name)).not.toContain("Chicken & rice bowl");
  });

  it("does not fire the goal-hit haptic on cold start into an already-in-band day", async () => {
    const { adapters, storage } = makeAdapters();
    // consumed == targets → every macro in band → goalHit.all true at hydrate.
    storage.cacheFuelToday(USER, localDayISO(), {
      ...makeFuel(),
      consumed: {
        kcal: 2000,
        proteinG: 150,
        carbsG: 200,
        fatG: 60,
        waterCups: 4,
      },
      remainingKcal: 0,
    });
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    expect(mockProbe.last?.consumedKcal).toBe(2000); // day is in-band…
    // …but opening the tab must NOT buzz — the haptic is for a live transition.
    expect(Haptics.notificationAsync as jest.Mock).not.toHaveBeenCalled();
  });

  it("navigates to the targets and Add to a meal routes", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    act(() => mockProbe.last!.onOpenTargets());
    act(() => mockProbe.last!.onAddToMeal("slot:lunch"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/fuel/targets");
    expect(mockPush).toHaveBeenCalledWith(
      "/(app)/fuel/add-to-meal?meal=slot%3Alunch",
    );
  });

  it("opens the scan + quick-add sheets and the calendar modal", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));

    const q = mockProbe.last!.quickActions;
    act(() => q.onScan());
    expect(useFuelSheets.getState().sheet).toBe("scan");
    act(() => useFuelSheets.getState().close());

    act(() => q.onSearch());
    expect(useFuelSheets.getState().sheet).toBe("quickAdd");
    act(() => useFuelSheets.getState().close());

    act(() => q.onQuickLog());
    expect(useFuelSheets.getState().sheet).toBe("quickLog");
    act(() => useFuelSheets.getState().close());

    // Once Your meals is fetched, the drawers aim at a real meal id.
    await waitFor(() =>
      expect(
        mockProbe.last!.slots.every((m) => !m.key.startsWith("slot:")),
      ).toBe(true),
    );
    act(() => mockProbe.last!.quickActions.onScan());
    expect(useFuelSheets.getState().userMealId).toMatch(/^0000/);
    act(() => useFuelSheets.getState().close());

    act(() => mockProbe.last!.onMealOptions("slot:lunch"));
    expect(useFuelSheets.getState().sheet).toBe("mealOptions");
    expect(useFuelSheets.getState().optionsMealKey).toBe("slot:lunch");
    act(() => mockProbe.last!.onEditMeals());
    expect(useFuelSheets.getState().sheet).toBe("yourMeals");
    act(() => useFuelSheets.getState().close());

    // Snap routes to the upgrade prompt (gate stubbed).
    act(() => q.onSnap());

    // The calendar icon opens the month-grid modal (BRIEF-7 QA-19) — no
    // longer the M9 no-op.
    expect(mockProbe.last!.calendarOpen).toBe(false);
    act(() => mockProbe.last!.onOpenCalendar());
    await waitFor(() => expect(mockProbe.last!.calendarOpen).toBe(true));
    act(() => mockProbe.last!.onCloseCalendar());
    await waitFor(() => expect(mockProbe.last!.calendarOpen).toBe(false));
  });

  describe("day navigation (BRIEF-7 QA-19 + QA-20)", () => {
    it("steps back/forward a day, re-reading the cache + re-labelling the header", async () => {
      const { adapters, storage } = makeAdapters();
      const today = localDayISO();
      const yesterday = previousDayISO(today);
      storage.cacheFuelToday(USER, today, makeFuel());
      storage.cacheFuelToday(USER, yesterday, {
        ...makeFuel(),
        consumed: {
          kcal: 500,
          proteinG: 20,
          carbsG: 60,
          fatG: 10,
          waterCups: 2,
        },
        remainingKcal: 1500,
      });
      render(
        <Wrapper adapters={adapters}>
          <FuelContainer />
        </Wrapper>,
      );
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      expect(mockProbe.last!.consumedKcal).toBe(300);
      const todayLabel = mockProbe.last!.dateLabel;

      act(() => mockProbe.last!.onSelectDay(yesterday));
      await waitFor(() => expect(mockProbe.last!.consumedKcal).toBe(500));
      expect(mockProbe.last!.dateLabel).not.toBe(todayLabel);
      expect(mockProbe.last!.selectedDate).toBe(yesterday);

      act(() => mockProbe.last!.onSelectDay(today));
      await waitFor(() => expect(mockProbe.last!.consumedKcal).toBe(300));
      expect(mockProbe.last!.dateLabel).toBe(todayLabel);
    });

    it("a future day from the week strip clamps to today (defence in depth)", async () => {
      const { adapters, storage } = makeAdapters();
      storage.cacheFuelToday(USER, localDayISO(), makeFuel());
      render(
        <Wrapper adapters={adapters}>
          <FuelContainer />
        </Wrapper>,
      );
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      act(() => mockProbe.last!.onSelectDay("2999-01-01"));
      await waitFor(() => expect(mockProbe.last!.hasData).toBe(true));
      expect(mockProbe.last!.selectedDate).toBe(localDayISO());
    });

    it("selecting a day from the calendar modal jumps there and closes it", async () => {
      const { adapters, storage } = makeAdapters();
      const today = localDayISO();
      const yesterday = previousDayISO(today);
      storage.cacheFuelToday(USER, today, makeFuel());
      storage.cacheFuelToday(USER, yesterday, {
        ...makeFuel(),
        consumed: {
          kcal: 500,
          proteinG: 20,
          carbsG: 60,
          fatG: 10,
          waterCups: 2,
        },
        remainingKcal: 1500,
      });
      render(
        <Wrapper adapters={adapters}>
          <FuelContainer />
        </Wrapper>,
      );
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      act(() => mockProbe.last!.onOpenCalendar());
      expect(mockProbe.last!.calendarOpen).toBe(true);

      act(() => mockProbe.last!.onSelectDate(yesterday));
      await waitFor(() => expect(mockProbe.last!.consumedKcal).toBe(500));
      expect(mockProbe.last!.selectedDate).toBe(yesterday);
      expect(mockProbe.last!.calendarOpen).toBe(false);
    });

    it("selecting a future day from the calendar clamps to today (defence in depth)", async () => {
      const { adapters, storage } = makeAdapters();
      storage.cacheFuelToday(USER, localDayISO(), makeFuel());
      render(
        <Wrapper adapters={adapters}>
          <FuelContainer />
        </Wrapper>,
      );
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      const future = `${Number(localDayISO().slice(0, 4)) + 1}-01-01`;
      act(() => mockProbe.last!.onSelectDate(future));
      await waitFor(() => expect(mockProbe.last!.hasData).toBe(true));
      expect(mockProbe.last!.selectedDate).toBe(localDayISO());
    });

    it("keeps the shared sheet store's active day in sync with the viewed day (QA-20)", async () => {
      const { adapters, storage } = makeAdapters();
      const today = localDayISO();
      const yesterday = previousDayISO(today);
      storage.cacheFuelToday(USER, today, makeFuel());
      storage.cacheFuelToday(USER, yesterday, makeFuel());
      render(
        <Wrapper adapters={adapters}>
          <FuelContainer />
        </Wrapper>,
      );
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      expect(useFuelSheets.getState().date).toBe(today);

      act(() => mockProbe.last!.onSelectDay(yesterday));
      await waitFor(() =>
        expect(useFuelSheets.getState().date).toBe(yesterday),
      );
    });
  });

  it("delete optimistically removes the entry and drains the DELETE", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());

    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    expect(
      mockProbe.last!.slots.find((s) => s.slot === "breakfast")!.rows,
    ).toHaveLength(1);

    // Swipe→Delete calls onDeleteEntry directly (no confirm dialog): the entry
    // drops from the log immediately and the DELETE drains behind it.
    await act(async () => {
      mockProbe.last!.onDeleteEntry!("e1", "breakfast");
    });
    await waitFor(() =>
      expect(
        mockProbe.last!.slots.find((s) => s.slot === "breakfast")!.rows,
      ).toHaveLength(0),
    );
    expect(mockProbe.last!.consumedKcal).toBe(0);
    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.test/nutrition/entries/e1",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  // ─── PER-172: canvas N1 / N5 rows, Copy chip, first-day note ─────────────

  describe("Log rows and empty meals (PER-172)", () => {
    /** Renders Fuel with the server answering today's day with `today`. */
    function renderFuel(adapters: Adapters, today: FuelToday) {
      adapters.storage.cacheFuelToday(USER, localDayISO(), today);
      const real = adapters.api.getFuelToday.bind(adapters.api);
      jest
        .spyOn(adapters.api, "getFuelToday")
        .mockImplementation(async (d: string) =>
          d === localDayISO() ? ok(today) : real(d),
        );
      render(
        <Wrapper adapters={adapters}>
          <FuelContainer />
        </Wrapper>,
      );
    }
    const slotOf = (slot: string) =>
      mockProbe.last!.slots.find((s) => s.slot === slot)!;
    const emptyToday = (): FuelToday => {
      const f = makeFuel();
      f.entriesBySlot.breakfast = [];
      f.consumed = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, waterCups: 0 };
      return f;
    };

    it("shows each row's real portion from the cached food, and no macros", async () => {
      const { adapters, storage } = makeAdapters();
      storage.cacheFoods([food]);
      const fuel = makeFuel();
      const e = fuel.entriesBySlot.breakfast[0]!;
      fuel.entriesBySlot.breakfast = [
        { ...e, servings: 0.36 },
        { ...e, id: "e-meal", foodId: null, mealId: "m1", servings: 1 },
        { ...e, id: "e-rec", foodId: null, recipeId: "r1", servings: 1 },
        { ...e, id: "e-unknown", foodId: "not-cached", servings: 2 },
      ];
      renderFuel(adapters, fuel);
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      const rows = slotOf("breakfast").rows;
      expect(rows.map((r) => r.sub)).toEqual([
        "36 g",
        "Saved meal",
        "Recipe · 1 portion",
        "2 servings",
      ]);
      expect(rows[0]).toEqual({
        id: "e1",
        name: "Oatmeal",
        sub: "36 g",
        kcal: 300,
      });
    });

    it("names and sizes a plan food this phone never cached from the day read (11 Dec screenshot)", async () => {
      const { adapters } = makeAdapters();
      const fuel = makeFuel();
      const e = fuel.entriesBySlot.breakfast[0]!;
      // Logged from a meal plan before PER-245: no cached food, no customName.
      fuel.entriesBySlot.breakfast = [
        {
          ...e,
          id: "e-plan",
          foodId: "plan-food",
          servings: 0.4,
          customName: null,
          refName: "Basmati rice",
          refServingSize: 100,
          refServingUnit: "g",
        },
        {
          ...e,
          id: "e-old",
          foodId: "plan-food-2",
          servings: 0.6,
          customName: null,
        },
      ];
      renderFuel(adapters, fuel);
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      const rows = slotOf("breakfast").rows;
      expect(rows.map((r) => [r.name, r.sub])).toEqual([
        ["Basmati rice", "40 g"],
        // An older server sends neither field: the previous fallback.
        ["Logged food", "0.6 servings"],
      ]);
    });

    it("offers Copy yesterday's … on an empty meal that had food yesterday, today only", async () => {
      const { adapters, storage } = makeAdapters();
      const yesterday = previousDayISO(localDayISO());
      const y = emptyToday();
      y.date = yesterday;
      y.entriesBySlot.lunch = [
        {
          ...makeFuel().entriesBySlot.breakfast[0]!,
          id: "y1",
          mealSlot: "lunch",
        },
      ];
      storage.cacheFuelToday(USER, yesterday, y);
      renderFuel(adapters, makeFuel());
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      expect(slotOf("lunch").copyLabel).toBe("Copy yesterday's lunch");
      expect(slotOf("dinner").copyLabel).toBeUndefined();
      // Breakfast already has food today; the presenter only shows the chip
      // on an empty meal, and yesterday's breakfast was empty anyway.
      expect(slotOf("breakfast").copyLabel).toBeUndefined();
      // Nothing about the first day: there is history.
      expect(mockProbe.last!.slots.every((s) => !s.note)).toBe(true);

      act(() => mockProbe.last!.onCopyYesterday!("slot:lunch"));
      expect(mockPush).toHaveBeenCalledWith(
        "/(app)/fuel/add-to-meal?meal=slot%3Alunch&tab=recent",
      );

      // Viewing yesterday: "yesterday's" would be wrong, so no chip.
      act(() => mockProbe.last!.onSelectDay(yesterday));
      await waitFor(() => expect(mockProbe.last?.selectedDate).toBe(yesterday));
      expect(mockProbe.last!.slots.every((s) => !s.copyLabel)).toBe(true);
    });

    const NOTE =
      "Scan, snap or search to log your first food. Tomorrow you can copy from today.";
    const HOUR = 60 * 60 * 1000;

    /** Caches the profile with the account created `hoursAgo` ago. */
    function cacheAccount(storage: InMemoryStorageAdapter, hoursAgo: number) {
      storage.cacheProfilePage(USER, {
        profile: {
          id: USER,
          createdAt: new Date(Date.now() - hoursAgo * HOUR).toISOString(),
        },
      } as unknown as ProfilePageData);
    }

    /** Caches the 7 earlier days on this device, each with nothing logged. */
    function cacheEmptyEarlierDays(storage: InMemoryStorageAdapter) {
      for (let i = 1; i <= 7; i++) {
        const iso = addDaysISO(localDayISO(), -i);
        storage.cacheFuelToday(USER, iso, { ...emptyToday(), date: iso });
      }
    }

    it("puts the first-day note (N5) under the first meal for an account created today, with nothing cached", async () => {
      const { adapters, storage } = makeAdapters();
      cacheAccount(storage, 2);
      renderFuel(adapters, emptyToday());
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      const [first, ...rest] = mockProbe.last!.slots;
      expect(first!.note).toBe(NOTE);
      expect(rest.every((s) => s.note === undefined)).toBe(true);
      expect(mockProbe.last!.slots.every((s) => !s.copyLabel)).toBe(true);
    });

    it("shows no first-day note for an older account with an empty today, whatever is cached", async () => {
      // Nothing cached (new phone, reinstall, away a week).
      const a = makeAdapters();
      cacheAccount(a.storage, 24 * 30);
      renderFuel(a.adapters, emptyToday());
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      expect(mockProbe.last!.slots.every((s) => !s.note)).toBe(true);
    });

    it("shows no first-day note for an older account even with 7 cached empty days", async () => {
      const { adapters, storage } = makeAdapters();
      cacheAccount(storage, 25);
      cacheEmptyEarlierDays(storage);
      renderFuel(adapters, emptyToday());
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      expect(mockProbe.last!.slots.every((s) => !s.note)).toBe(true);
    });

    it("shows no first-day note for a new account that logged food yesterday, and still offers the chip", async () => {
      // Signed up at 20:00, logged dinner, back the next morning: the 24 hours
      // haven't run out, but yesterday has food.
      const { adapters, storage } = makeAdapters();
      cacheAccount(storage, 12);
      const yesterday = previousDayISO(localDayISO());
      const y = emptyToday();
      y.date = yesterday;
      y.entriesBySlot.dinner = [
        {
          ...makeFuel().entriesBySlot.breakfast[0]!,
          id: "y3",
          mealSlot: "dinner",
        },
      ];
      storage.cacheFuelToday(USER, yesterday, y);
      renderFuel(adapters, emptyToday());
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      expect(mockProbe.last!.slots.every((s) => !s.note)).toBe(true);
      expect(slotOf("dinner").copyLabel).toBe("Copy yesterday's dinner");
    });

    it("shows no first-day note when the profile isn't cached yet", async () => {
      const { adapters } = makeAdapters();
      renderFuel(adapters, emptyToday());
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      expect(mockProbe.last!.slots.every((s) => !s.note)).toBe(true);
    });

    it("re-reads yesterday after a sheet logs food (the chip appears)", async () => {
      const { adapters, storage } = makeAdapters();
      renderFuel(adapters, emptyToday());
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      expect(slotOf("dinner").copyLabel).toBeUndefined();
      // Copy from earlier days wrote yesterday's dinner into the cache.
      const yesterday = previousDayISO(localDayISO());
      const y = emptyToday();
      y.date = yesterday;
      y.entriesBySlot.dinner = [
        {
          ...makeFuel().entriesBySlot.breakfast[0]!,
          id: "y2",
          mealSlot: "dinner",
        },
      ];
      storage.cacheFuelToday(USER, yesterday, y);
      act(() => useFuelSheets.getState().notifyMutated());
      await waitFor(() =>
        expect(slotOf("dinner").copyLabel).toBe("Copy yesterday's dinner"),
      );
    });

    it("drops the first-day note once today has food, even for a new account", async () => {
      const { adapters, storage } = makeAdapters();
      cacheAccount(storage, 1);
      renderFuel(adapters, makeFuel());
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      expect(mockProbe.last!.slots.every((s) => !s.note)).toBe(true);
    });

    it("leaves water off the Log (Home's water sheet keeps it)", async () => {
      const { adapters } = makeAdapters();
      renderFuel(adapters, makeFuel());
      await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
      expect(mockProbe.last).not.toHaveProperty("waterCups");
      expect(mockProbe.last).not.toHaveProperty("onSetWater");
    });
  });
});

describe("FuelContainer shopping list row (staging review, 13 Dec)", () => {
  const twoPlans: PlansShoppingList = {
    aisles: [
      {
        aisle: "Meat & fish",
        items: [
          { id: "chicken", name: "Chicken breast", quantity: "450 g" },
          { id: "turkey", name: "Turkey mince", quantity: "200 g" },
        ],
      },
      {
        aisle: "Cupboard",
        items: [{ id: "oats", name: "Oats", quantity: "160 g" }],
      },
    ],
    totalItems: 3,
    plans: [
      { nutritionPlanId: "p1", mealPlanId: null, addedAt: "x" },
      { nutritionPlanId: null, mealPlanId: "m1", addedAt: "x" },
    ],
    asOf: "2026-12-13T10:00:00.000Z",
  };

  beforeEach(() => {
    mockProbe.last = null;
    mockPush.mockClear();
    act(() => usePlanSheets.getState().showFuelSection(null));
  });

  function renderWithList(list: PlansShoppingList | null, ticked: string[]) {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel());
    if (list) {
      (adapters.api as InMemoryApiAdapter).plansShopping = list;
      storage.cachePlansShopping(USER, { list, ticked });
    }
    render(
      <Wrapper adapters={adapters}>
        <FuelContainer />
      </Wrapper>,
    );
    return { adapters, storage };
  }

  it("Log gets what's on the list, with ticks, and opens the list", async () => {
    renderWithList(twoPlans, ["oats"]);
    await waitFor(() =>
      expect(mockProbe.last?.shoppingList).toEqual({
        plans: 2,
        items: 3,
        done: 1,
      }),
    );
    expect(mockProbe.last!.section).toBe("log");
    act(() => mockProbe.last!.onOpenShoppingList!());
    expect(mockPush).toHaveBeenCalledWith("/(app)/fuel/plans-shopping");
  });

  it("still offers the list when nothing is on it", async () => {
    renderWithList(null, []);
    await waitFor(() => expect(mockProbe.last?.hasData).toBe(true));
    expect(mockProbe.last!.shoppingList).toEqual({
      plans: 0,
      items: 0,
      done: 0,
    });
    expect(mockProbe.last!.onOpenShoppingList).toEqual(expect.any(Function));
  });

  it("empties the row when the list is cleared, offline included", async () => {
    const { storage } = renderWithList(twoPlans, ["oats"]);
    await waitFor(() => expect(mockProbe.last?.shoppingList?.plans).toBe(2));
    act(() => {
      clearShoppingListCommand({
        storage,
        userId: USER,
        idFactory: localIdFactory,
      });
      // The SQLite adapter announces the write itself; the in-memory one
      // needs telling.
      storage.emitChange("cached_plans_shopping");
    });
    await waitFor(() =>
      expect(mockProbe.last?.shoppingList).toEqual({
        plans: 0,
        items: 0,
        done: 0,
      }),
    );
  });

  it("keeps the row on Meals, and pull to refresh re-reads the list", async () => {
    const { adapters } = renderWithList(twoPlans, []);
    await waitFor(() => expect(mockProbe.last?.shoppingList?.plans).toBe(2));
    act(() => mockProbe.last!.onSection("meals"));
    expect(mockProbe.last!.section).toBe("meals");
    expect(mockProbe.last!.shoppingList?.plans).toBe(2);
    const spy = jest.spyOn(adapters.api, "getPlansShoppingList");
    await act(async () => {
      mockProbe.last!.onRefresh();
    });
    await waitFor(() => expect(spy).toHaveBeenCalled());
  });
});
