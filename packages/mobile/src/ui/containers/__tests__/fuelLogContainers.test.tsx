/**
 * PER-132 containers: Add to a meal, Your meals, a meal's options, Quick log,
 * the locked Suggest page and the five quick buttons' routing.
 */
import { setCurrentLanguage } from "@persistence/i18n";
import {
  act,
  render,
  renderHook,
  waitFor,
} from "@testing-library/react-native";
import type { ReactNode } from "react";
import { ActionSheetIOS, Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { FuelToday, NutritionEntry } from "@/domain/models/nutrition";
import type { UserMeal } from "@/domain/models/userMeals";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { addDaysISO, localDayISO } from "@/shared/utils";
import { useFuelSheets, type SnapStart } from "@/state/fuel-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useMealQuickActions } from "@/ui/hooks/useMealQuickActions";
import { useLogEntry } from "@/ui/hooks/useLogEntry";
import type { AddToMealProps } from "@/ui/presenters/fuel/AddToMealPresenter";
import type { YourMealsSheetProps } from "@/ui/presenters/fuel/YourMealsSheetPresenter";
import type { MealOptionsSheetProps } from "@/ui/presenters/fuel/MealOptionsSheetPresenter";
import type { QuickLogSheetProps } from "@/ui/presenters/fuel/QuickLogSheetPresenter";
import { AddToMealContainer, earlierDayLabel } from "../AddToMealContainer";
import { YourMealsSheetContainer } from "../YourMealsSheetContainer";
import { MealOptionsSheetContainer } from "../MealOptionsSheetContainer";
import { QuickLogSheetContainer } from "../QuickLogSheetContainer";
import { settle } from "../../../../__tests__/settle";
import { settleDelay } from "../../../../__tests__/settle";

const probe: {
  add: AddToMealProps | null;
  your: YourMealsSheetProps | null;
  options: MealOptionsSheetProps | null;
  quick: QuickLogSheetProps | null;
} = { add: null, your: null, options: null, quick: null };

jest.mock("@/ui/presenters/fuel/AddToMealPresenter", () => ({
  AddToMealPresenter: (p: AddToMealProps) => {
    probe.add = p;
    return null;
  },
}));
jest.mock("@/ui/presenters/fuel/YourMealsSheetPresenter", () => ({
  YourMealsSheetPresenter: (p: YourMealsSheetProps) => {
    probe.your = p;
    return null;
  },
}));
jest.mock("@/ui/presenters/fuel/MealOptionsSheetPresenter", () => ({
  MealOptionsSheetPresenter: (p: MealOptionsSheetProps) => {
    probe.options = p;
    return null;
  },
}));
jest.mock("@/ui/presenters/fuel/QuickLogSheetPresenter", () => ({
  QuickLogSheetPresenter: (p: QuickLogSheetProps) => {
    probe.quick = p;
    return null;
  },
}));

// PER-266: where a quick-action log goes; the moves have their own tests.
const mockShowLoggedFood = jest.fn();
jest.mock("@/ui/navigation/showLogged", () => ({
  showLoggedFood: (...a: unknown[]) => mockShowLoggedFood(...a),
}));

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  __esModule: true,
  router: { push: (...a: unknown[]) => mockPush(...a), back: () => mockBack() },
  useRouter: () => ({ push: mockPush, back: mockBack }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
// PER-165: Snap runs the one-tap choice → camera/library before its sheet.
jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: "file://cam.jpg", width: 100, height: 100 }],
  })),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: jest.fn(async () => ({
    uri: "file://s.jpg",
    base64: "B64",
  })),
  SaveFormat: { JPEG: "jpeg" },
}));
jest.mock("@/lib/nativePermissionQueue", () => ({
  runNativePermissionRequest: (fn: () => Promise<unknown>) => fn(),
}));
const PHOTO_START: SnapStart = {
  kind: "photo",
  photo: { base64: "B64", mediaType: "image/jpeg" },
};
const mockAiGate = { allowed: true, gateProps: { onUpgrade: jest.fn() } };
jest.mock("@/ui/hooks/useNutritionAiGate", () => ({
  useNutritionAiGate: () => mockAiGate,
}));
const mockGate = { allowed: false, isResolved: true, onUpgrade: jest.fn() };
jest.mock("@/ui/hooks/useMealprintGate", () => ({
  useMealprintGate: () => mockGate,
}));
let mockOnline = true;
jest.mock("@/ui/hooks/useOnlineStatus", () => ({
  useOnlineStatus: () => mockOnline,
}));

const mockFetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  json: async () => ({ data: { results: [] } }),
  text: async () => "",
}));
(globalThis as Record<string, unknown>).fetch = mockFetch;

const USER = "user-1";
const TODAY = localDayISO();
const YESTERDAY = addDaysISO(TODAY, -1);

const MEALS: UserMeal[] = (
  [
    ["um-b", "Breakfast", "breakfast", "breakfast"],
    ["um-pre", "Pre-workout", "snack", null],
    ["um-l", "Lunch", "lunch", "lunch"],
  ] as const
).map(([id, name, slot, key], i) => ({
  id,
  name,
  logSlot: slot,
  sortOrder: i,
  defaultKey: key,
  clientRequestId: null,
  archivedAt: null,
  updatedAt: "2026-11-20T00:00:00.000Z",
}));

const entry = (
  id: string,
  extra: Partial<NutritionEntry> = {},
): NutritionEntry => ({
  id,
  userId: USER,
  foodId: null,
  recipeId: null,
  mealId: null,
  mealSlot: "snack",
  servings: 1,
  kcal: 200,
  proteinG: 10,
  carbsG: 20,
  fatG: 5,
  loggedAt: `${YESTERDAY}T12:00:00.000Z`,
  loggedByUserId: null,
  aiEstimated: false,
  aiConfidence: null,
  customName: "Oats",
  userMealId: "um-pre",
  ...extra,
});

const day = (date: string, entries: NutritionEntry[]): FuelToday => ({
  date,
  targets: null,
  consumed: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, waterCups: 0 },
  remainingKcal: 0,
  entriesBySlot: {
    breakfast: entries.filter((e) => e.mealSlot === "breakfast"),
    lunch: entries.filter((e) => e.mealSlot === "lunch"),
    snack: entries.filter((e) => e.mealSlot === "snack"),
    dinner: [],
  },
});

function setup() {
  const api = new InMemoryApiAdapter();
  api.userMeals = MEALS;
  const storage = new InMemoryStorageAdapter();
  void storage.initialize();
  storage.cacheUserMeals(USER, MEALS);
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const adapters: Adapters = {
    api,
    auth: {
      getSession: jest.fn(async () => ok(session)),
      onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
        cb(session);
        return () => {};
      }),
      getAccessToken: jest.fn(async () => "t"),
    } as unknown as Adapters["auth"],
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {
      isConnected: async () => true,
      subscribe: () => () => {},
    } as unknown as Adapters["netInfo"],
  };
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
  return { api, storage, Wrapper };
}

beforeEach(() => {
  for (const k of Object.keys(probe)) probe[k as keyof typeof probe] = null;
  mockPush.mockClear();
  mockBack.mockClear();
  mockParams = {};
  mockGate.allowed = false;
  mockGate.isResolved = true;
  mockAiGate.allowed = true;
  mockOnline = true;
  act(() => {
    useFuelSheets.getState().close();
    useFuelSheets.getState().setDate(TODAY);
  });
});

describe("useMealQuickActions — the five quick buttons for one meal", () => {
  const meal = MEALS[1]!;

  it("Suggest opens Mealprint, which is the locked page for Free and Premium (PER-134)", () => {
    const { Wrapper } = setup();
    const { result } = renderHook(() => useMealQuickActions(meal), {
      wrapper: Wrapper,
    });
    expect(result.current.suggestLocked).toBe(true);
    act(() => result.current.onSuggest());
    expect(mockPush).toHaveBeenCalledWith(
      "/(app)/fuel/mealprint?mode=meal&slot=snack&userMealId=um-pre",
    );
  });

  it("Suggest waits while the plan is unresolved", () => {
    mockGate.isResolved = false;
    const { Wrapper } = setup();
    const { result } = renderHook(() => useMealQuickActions(meal), {
      wrapper: Wrapper,
    });
    expect(result.current.suggestLocked).toBe(false);
    act(() => result.current.onSuggest());
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("Premium+ goes to the preferences wizard first, then One meal preset to the meal", async () => {
    mockGate.allowed = true;
    const { Wrapper, storage } = setup();
    const { result, rerender } = renderHook(() => useMealQuickActions(meal), {
      wrapper: Wrapper,
    });
    act(() => result.current.onSuggest());
    expect(mockPush).toHaveBeenCalledWith(
      "/(app)/fuel/preferences?mode=wizard",
    );

    storage.cacheMealprintPreferences(USER, { isDefault: false } as never);
    const hook2 = renderHook(() => useMealQuickActions(meal), {
      wrapper: Wrapper,
    });
    rerender({});
    act(() => hook2.result.current.onSuggest());
    expect(mockPush).toHaveBeenLastCalledWith(
      "/(app)/fuel/mealprint?mode=meal&slot=snack&userMealId=um-pre",
    );
    await settle();
  });

  it("each other button opens its drawer aimed at the meal", () => {
    const { Wrapper } = setup();
    const { result } = renderHook(() => useMealQuickActions(meal), {
      wrapper: Wrapper,
    });
    const opened = (fn: () => void) => {
      act(fn);
      const s = useFuelSheets.getState();
      const out = [s.sheet, s.slot, s.userMealId];
      act(() => s.close());
      return out;
    };
    expect(opened(result.current.onScan)).toEqual(["scan", "snack", "um-pre"]);
    expect(opened(result.current.onSearch)).toEqual([
      "quickAdd",
      "snack",
      "um-pre",
    ]);
    expect(opened(result.current.onQuickLog)).toEqual([
      "quickLog",
      "snack",
      "um-pre",
    ]);
  });

  it("Snap (PER-165): one tap → Take photo → camera → the Snap sheet aimed at the meal", async () => {
    const choice = jest
      .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
      .mockImplementation((_o, cb) => cb(0));
    const { Wrapper } = setup();
    const { result } = renderHook(() => useMealQuickActions(meal), {
      wrapper: Wrapper,
    });
    await act(async () => {
      result.current.onSnap();
    });
    expect(choice).toHaveBeenCalledTimes(1);
    expect(ImagePicker.launchCameraAsync).toHaveBeenCalled();
    const s = useFuelSheets.getState();
    expect([s.sheet, s.slot, s.userMealId]).toEqual([
      "snap",
      "snack",
      "um-pre",
    ]);
    expect(s.snapStart).toEqual(PHOTO_START);
    choice.mockRestore();
  });

  it("Snap (PER-165): Cancel at the choice opens nothing", async () => {
    const choice = jest
      .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
      .mockImplementation((_o, cb) => cb(2));
    const { Wrapper } = setup();
    const { result } = renderHook(() => useMealQuickActions(meal), {
      wrapper: Wrapper,
    });
    (ImagePicker.launchCameraAsync as jest.Mock).mockClear();
    await act(async () => {
      result.current.onSnap();
    });
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
    expect(useFuelSheets.getState().sheet).toBeNull();
    choice.mockRestore();
  });

  it("Snap upsells without AI and does nothing offline; placeholders send no meal id", () => {
    mockAiGate.allowed = false;
    const choice = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions");
    const { Wrapper } = setup();
    const { result } = renderHook(
      () => useMealQuickActions({ id: "slot:lunch", logSlot: "lunch" }),
      { wrapper: Wrapper },
    );
    act(() => result.current.onSnap());
    expect(mockAiGate.gateProps.onUpgrade).toHaveBeenCalled();
    act(() => result.current.onScan());
    expect(useFuelSheets.getState().userMealId).toBeNull();
    mockOnline = false;
    // Offline wins even when the AI gate allows.
    mockAiGate.allowed = true;
    const offline = renderHook(() => useMealQuickActions(null), {
      wrapper: Wrapper,
    });
    act(() => useFuelSheets.getState().close());
    act(() => offline.result.current.onSnap());
    expect(useFuelSheets.getState().sheet).toBeNull();
    expect(offline.result.current.snapOffline).toBe(true);
    // Neither the gate refusal nor offline shows the choice or a camera.
    expect(choice).not.toHaveBeenCalled();
    choice.mockRestore();
  });
});

describe("useFuelSheets meal target", () => {
  it("a Quick add → Scan/Snap handoff keeps the meal; another slot or an explicit null drops it (Inspector Brad #550)", () => {
    const st = () => useFuelSheets.getState();
    act(() => st().openQuickAdd("snack", "um-pre"));
    act(() => st().openScan("snack"));
    expect(st().userMealId).toBe("um-pre");
    act(() => st().openSnap(PHOTO_START, "snack"));
    expect(st().userMealId).toBe("um-pre");
    act(() => st().openQuickLog("snack"));
    expect(st().userMealId).toBe("um-pre");
    act(() => st().openScan("lunch"));
    expect(st().userMealId).toBeNull();
    act(() => st().openQuickAdd("lunch", "um-l"));
    act(() => st().openQuickAdd("lunch", null));
    expect(st().userMealId).toBeNull();
    act(() => st().openQuickAdd("lunch", "um-l"));
    act(() => st().close());
    act(() => st().openScan("lunch"));
    expect(st().userMealId).toBeNull();
  });
});

describe("useLogEntry — logs go into the meal the drawer was opened for", () => {
  it("attaches the meal while the slot matches, not after the slot changes", async () => {
    const { Wrapper, storage } = setup();
    const { result } = renderHook(() => useLogEntry(), { wrapper: Wrapper });
    act(() => useFuelSheets.getState().openScan("snack", "um-pre"));
    await act(async () => {
      await result.current.mutate({
        mealSlot: "snack",
        servings: 1,
        kcal: 1,
        loggedAt: `${TODAY}T12:00:00.000Z`,
      });
      await result.current.mutate({
        mealSlot: "lunch",
        servings: 1,
        kcal: 1,
        loggedAt: `${TODAY}T12:00:00.000Z`,
      });
    });
    const sent = storage
      .getUncompletedMutations()
      .map((q) => JSON.parse(q.payload).userMealId);
    expect(sent).toEqual(["um-pre", undefined]);
  });
});

describe("AddToMealContainer", () => {
  it("resolves the meal, lists earlier days, and logs the picks into it as one batch", async () => {
    mockParams = { meal: "um-pre" };
    const { Wrapper, storage, api } = setup();
    storage.cacheFuelToday(
      USER,
      YESTERDAY,
      day(YESTERDAY, [
        entry("e1"),
        entry("e2", {
          mealSlot: "lunch",
          userMealId: null,
          customName: "Soup",
        }),
      ]),
    );
    const saved = [
      {
        id: "m1",
        userId: USER,
        name: "Bagel breakfast",
        photoUrl: null,
        totalKcal: 526,
        totalProteinG: 0,
        totalCarbsG: 0,
        totalFatG: 0,
        items: [],
      },
    ];
    const recipes = [
      {
        id: "r1",
        userId: USER,
        name: "Katsu",
        photoUrl: null,
        servings: 2,
        instructions: null,
        source: "manual",
        sourceUrl: null,
        totalKcal: 1560,
        totalProteinG: 0,
        totalCarbsG: 0,
        totalFatG: 0,
        ingredients: [],
      },
    ];
    storage.cacheMeals(USER, saved);
    storage.cacheRecipes(USER, recipes);
    api.meals = saved;
    api.recipes = recipes;
    render(<AddToMealContainer />, { wrapper: Wrapper });
    await waitFor(() => expect(probe.add?.mealName).toBe("Pre-workout"));
    const p = probe.add!;
    expect(p.recentGroups.map((g) => g.heading)).toEqual([
      expect.stringMatching(/ · Pre-workout$/),
      expect.stringMatching(/ · Lunch$/),
    ]);
    expect(p.addLabel).toBe("Pick what to add");
    expect(p.canAdd).toBe(false);

    act(() => probe.add!.onAddAll(p.recentGroups[0]!.key));
    act(() => probe.add!.onToggle("m:m1"));
    act(() => probe.add!.onToggle("r:r1"));
    act(() => probe.add!.onToggle("e:e2"));
    act(() => probe.add!.onToggle("e:e2"));
    expect(probe.add!.addLabel).toBe("Add 3 items · 1,506 kcal");
    expect(probe.add!.recipeRows[0]!.kcal).toBe(780);

    mockFetch.mockClear();
    await act(async () => probe.add!.onAdd());
    const today = storage.getCachedFuelToday(USER, TODAY)!;
    const logged = Object.values(today.entriesBySlot).flat();
    expect(logged).toHaveLength(3);
    expect(
      logged.every((e) => e.userMealId === "um-pre" && e.mealSlot === "snack"),
    ).toBe(true);
    const urls = (mockFetch.mock.calls as unknown as [string][]).map(
      (c) => c[0],
    );
    expect(
      urls.filter((u) => u.endsWith("/nutrition/entries/batch")),
    ).toHaveLength(1);
    expect(mockBack).toHaveBeenCalled();
  });

  it("left while adding: doesn't leave the page opened next", async () => {
    mockParams = { meal: "um-pre" };
    const { Wrapper, storage } = setup();
    storage.cacheFuelToday(USER, YESTERDAY, day(YESTERDAY, [entry("e1")]));
    const view = render(<AddToMealContainer />, { wrapper: Wrapper });
    await waitFor(() => expect(probe.add?.recentGroups).toHaveLength(1));
    act(() => probe.add!.onAddAll(probe.add!.recentGroups[0]!.key));
    mockBack.mockClear();
    act(() => void probe.add!.onAdd());
    view.unmount();
    await settleDelay(50);
    expect(
      Object.values(
        storage.getCachedFuelToday(USER, TODAY)!.entriesBySlot,
      ).flat(),
    ).toHaveLength(1);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("opens on the tab asked for, ignores unknown groups and falls back to the first meal", async () => {
    mockParams = { meal: "slot:lunch", tab: "saved" };
    const { Wrapper } = setup();
    render(<AddToMealContainer />, { wrapper: Wrapper });
    await waitFor(() => expect(probe.add?.tab).toBe("saved"));
    expect(probe.add!.mealName).toBe("Lunch");
    act(() => probe.add!.onAddAll("nope"));
    await act(async () => probe.add!.onAdd()); // nothing picked: no-op
    expect(mockBack).not.toHaveBeenCalled();
    act(() => probe.add!.onBack());
    expect(mockBack).toHaveBeenCalled();
  });

  it("a page opened on a meal's local id follows it once it has synced (Inspector Brad #550)", async () => {
    mockParams = { meal: "local-k9" };
    const { Wrapper, storage, api } = setup();
    const synced = [
      ...MEALS,
      {
        ...MEALS[1]!,
        id: "srv-9",
        name: "Supper",
        sortOrder: 3,
        clientRequestId: "k9",
      },
    ];
    storage.cacheUserMeals(USER, synced);
    api.userMeals = synced;
    render(<AddToMealContainer />, { wrapper: Wrapper });
    await waitFor(() => expect(probe.add?.mealName).toBe("Supper"));
  });

  it("labels earlier days", () => {
    expect(earlierDayLabel(YESTERDAY, TODAY)).toBe("Yesterday");
    expect(earlierDayLabel("2026-11-18", "2026-11-23")).toMatch(/^Wed 18$/);
  });
});

describe("YourMealsSheetContainer", () => {
  it("saves renames, reorders and adds offline-first", async () => {
    const { Wrapper, storage } = setup();
    render(<YourMealsSheetContainer />, { wrapper: Wrapper });
    act(() => useFuelSheets.getState().openYourMeals());
    await waitFor(() => expect(probe.your?.visible).toBe(true));
    expect(probe.your!.editable).toBe(true);
    expect(probe.your!.meals.map((m) => m.sub)).toEqual([
      "Default",
      "Added by you",
      "Default",
    ]);

    await act(async () => probe.your!.onRename("um-l", "Midday"));
    await act(async () => probe.your!.onReorder(["um-l", "um-b", "um-pre"]));
    await act(async () => probe.your!.onAdd("Supper"));
    const cached = storage.getCachedUserMeals(USER)!;
    expect(cached.map((m) => m.name)).toEqual([
      "Midday",
      "Breakfast",
      "Pre-workout",
      "Supper",
    ]);
    act(() => probe.your!.onClose());
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("removes a meal after the person confirms, and queues the shorter list (staging review)", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { Wrapper, storage } = setup();
    render(<YourMealsSheetContainer />, { wrapper: Wrapper });
    act(() => useFuelSheets.getState().openYourMeals());
    await waitFor(() => expect(probe.your?.visible).toBe(true));
    expect(probe.your!.meals.every((m) => m.removable)).toBe(true);

    act(() => probe.your!.onRemove("um-pre"));
    expect(alert).toHaveBeenCalledTimes(1);
    const [title, , buttons] = alert.mock.calls[0]!;
    expect(title).toBe("Remove Pre-workout?");
    // Nothing changes until Remove is tapped.
    expect(storage.getCachedUserMeals(USER)!.map((m) => m.id)).toContain(
      "um-pre",
    );
    const removeButton = buttons!.find((b) => b.text === "Remove")!;
    expect(removeButton.style).toBe("destructive");
    await act(async () => removeButton.onPress!());

    expect(storage.getCachedUserMeals(USER)!.map((m) => m.name)).toEqual([
      "Breakfast",
      "Lunch",
    ]);
    // The PUT that archives it on the server: the list without the meal.
    const calls = mockFetch.mock.calls as unknown as [
      string,
      { method?: string; body?: string },
    ][];
    const put = calls.filter(
      ([url, init]) =>
        url.endsWith("/nutrition/user-meals") && init?.method === "PUT",
    );
    const sent = JSON.parse(put.at(-1)![1].body!) as {
      meals: { id?: string }[];
    };
    expect(sent.meals.map((m) => m.id)).toEqual(["um-b", "um-l"]);
    alert.mockRestore();
  });

  it("never offers to remove the last meal", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { Wrapper, storage, api } = setup();
    storage.cacheUserMeals(USER, [MEALS[0]!]);
    api.userMeals = [MEALS[0]!];
    render(<YourMealsSheetContainer />, { wrapper: Wrapper });
    act(() => useFuelSheets.getState().openYourMeals());
    await waitFor(() => expect(probe.your?.visible).toBe(true));
    await waitFor(() => expect(probe.your!.meals).toHaveLength(1));
    expect(probe.your!.meals[0]!.removable).toBe(false);
    act(() => probe.your!.onRemove(MEALS[0]!.id));
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });
});

describe("useUserMeals server reads (Inspector Brad #550)", () => {
  const edit = (storage: InMemoryStorageAdapter) => {
    storage.enqueueMutation({
      entityType: "user_meals",
      entityId: USER,
      operation: "update",
      payload: { meals: [] },
      endpoint: "/nutrition/user-meals",
      method: "PUT",
    });
    return storage.getPendingMutations()[0]!.id;
  };

  it("an in-flight edit keeps the local list; a dead one lets the server list in", async () => {
    const { Wrapper, storage, api } = setup();
    const local = [{ ...MEALS[0]!, name: "Local name" }];
    storage.cacheUserMeals(USER, local);
    const id = edit(storage);
    storage.markMutationInFlight(id);
    api.userMeals = MEALS;
    render(<YourMealsSheetContainer />, { wrapper: Wrapper });
    act(() => useFuelSheets.getState().openYourMeals());
    await waitFor(() => expect(probe.your?.visible).toBe(true));
    await act(async () => {});
    expect(storage.getCachedUserMeals(USER)![0]!.name).toBe("Local name");

    storage.markMutationPermanentlyFailed(id, "rejected");
    act(() => useFuelSheets.getState().close());
    act(() => useFuelSheets.getState().openYourMeals());
    await waitFor(() =>
      expect(storage.getCachedUserMeals(USER)!.map((m) => m.name)).toEqual([
        "Breakfast",
        "Pre-workout",
        "Lunch",
      ]),
    );
  });
});

describe("useUserMeals: a read that started before an edit", () => {
  it("never overwrites the edit, even if its PUT finished first (Inspector Brad #550)", async () => {
    const { Wrapper, storage, api } = setup();
    let answer: ((v: unknown) => void) | null = null;
    const spy = jest
      .spyOn(api, "getUserMeals")
      .mockImplementationOnce(
        () => new Promise((resolve) => (answer = resolve as never)),
      );
    render(<YourMealsSheetContainer />, { wrapper: Wrapper });
    act(() => useFuelSheets.getState().openYourMeals());
    await waitFor(() => expect(spy).toHaveBeenCalled());
    // The edit is saved and its PUT acknowledged while the GET is pending.
    mockFetch.mockImplementationOnce((async (
      _url: string,
      init: { body: string },
    ) => {
      const sent = JSON.parse(init.body) as {
        meals: { id?: string; name: string; clientRequestId?: string }[];
      };
      const meals = sent.meals.map((m, i) => ({
        ...(MEALS.find((x) => x.id === m.id) ?? MEALS[0]!),
        id: m.id ?? "srv-supper",
        name: m.name,
        sortOrder: i,
        clientRequestId: m.clientRequestId ?? null,
      }));
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { meals } }),
        text: async () => "",
      };
    }) as never);
    await act(async () => probe.your!.onAdd("Supper"));
    expect(storage.getUncompletedMutations()).toHaveLength(0);
    // The stale pre-edit answer arrives last.
    await act(async () => {
      answer!({ ok: true, value: { meals: MEALS, asOf: "old" } });
    });
    expect(storage.getCachedUserMeals(USER)!.map((m) => m.name)).toContain(
      "Supper",
    );
    expect(probe.your!.meals.map((m) => m.name)).toContain("Supper");
  });
});

describe("MealOptionsSheetContainer", () => {
  it("copies, saves as a meal, edits meals and clears the meal's entries", async () => {
    const { Wrapper, storage } = setup();
    storage.cacheFuelToday(
      USER,
      TODAY,
      day(TODAY, [
        entry("t1", { foodId: "f1", loggedAt: `${TODAY}T12:00:00.000Z` }),
        entry("t2", { mealId: "saved", loggedAt: `${TODAY}T12:00:00.000Z` }),
      ]),
    );
    render(<MealOptionsSheetContainer />, { wrapper: Wrapper });
    act(() => useFuelSheets.getState().openMealOptions("um-pre"));
    await waitFor(() => expect(probe.options?.mealName).toBe("Pre-workout"));
    expect(probe.options!.hasEntries).toBe(true);
    expect(probe.options!.canSaveAsMeal).toBe(true);

    act(() => probe.options!.onCopy());
    expect(mockPush).toHaveBeenCalledWith(
      "/(app)/fuel/add-to-meal?meal=um-pre&tab=recent",
    );
    act(() => useFuelSheets.getState().openMealOptions("um-pre"));
    act(() => probe.options!.onSaveAsMeal());
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/fuel/save-meal",
      params: { name: "Pre-workout", entryIds: "t1" },
    });
    act(() => useFuelSheets.getState().openMealOptions("um-pre"));
    act(() => probe.options!.onEditMeals());
    expect(useFuelSheets.getState().sheet).toBe("yourMeals");

    act(() => useFuelSheets.getState().openMealOptions("um-pre"));
    await act(async () => probe.options!.onClear());
    await waitFor(() =>
      expect(
        storage.getCachedFuelToday(USER, TODAY)!.entriesBySlot.snack,
      ).toHaveLength(0),
    );
    act(() => probe.options!.onClose());
  });
});

describe("MealOptionsSheetContainer after a swap", () => {
  it("a menu opened on a meal's local id still finds it once synced (Inspector Brad #550)", async () => {
    const { Wrapper, storage, api } = setup();
    const synced = [
      ...MEALS,
      {
        ...MEALS[1]!,
        id: "srv-9",
        name: "Supper",
        sortOrder: 3,
        clientRequestId: "k9",
      },
    ];
    storage.cacheUserMeals(USER, synced);
    api.userMeals = synced;
    storage.cacheFuelToday(
      USER,
      TODAY,
      day(TODAY, [
        entry("t9", {
          userMealId: "srv-9",
          loggedAt: `${TODAY}T12:00:00.000Z`,
        }),
      ]),
    );
    render(<MealOptionsSheetContainer />, { wrapper: Wrapper });
    act(() => useFuelSheets.getState().openMealOptions("local-k9"));
    await waitFor(() => expect(probe.options?.mealName).toBe("Supper"));
    expect(probe.options!.hasEntries).toBe(true);
  });
});

describe("QuickLogSheetContainer (N2e)", () => {
  it("logs the calories typed into the chosen meal, offline-first", async () => {
    const { Wrapper, storage } = setup();
    render(<QuickLogSheetContainer />, { wrapper: Wrapper });
    act(() => useFuelSheets.getState().openQuickLog("snack", "um-pre"));
    await waitFor(() => expect(probe.quick?.selectedMealKey).toBe("um-pre"));
    expect(probe.quick!.canLog).toBe(false);
    act(() => probe.quick!.onChange("kcal", "450"));
    act(() => probe.quick!.onChange("protein", "35"));
    act(() => probe.quick!.onChange("carbs", "60"));
    act(() => probe.quick!.onChange("fat", "15"));
    act(() => probe.quick!.onChange("name", "Burrito"));
    expect(probe.quick!.warning).toBe(
      "Your macros add up to 515 kcal. We'll log the 450 you typed.",
    );
    expect(probe.quick!.kcalLabel).toBe("450");
    act(() => probe.quick!.onSelectMeal("um-l"));
    expect(probe.quick!.mealLabel).toBe("Lunch");
    await act(async () => probe.quick!.onLog());
    const [e] = storage.getCachedFuelToday(USER, TODAY)!.entriesBySlot.lunch;
    expect(e).toMatchObject({
      kcal: 450,
      customName: "Burrito",
      userMealId: "um-l",
    });
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it.each([
    [true, 1],
    [false, 0],
  ])(
    "goes to Fuel only if it started in quick actions: %s (PER-266)",
    async (fromQuickActions, moves) => {
      mockShowLoggedFood.mockClear();
      const { Wrapper } = setup();
      render(<QuickLogSheetContainer />, { wrapper: Wrapper });
      act(() =>
        useFuelSheets.getState().openQuickAdd("lunch", null, fromQuickActions),
      );
      act(() => useFuelSheets.getState().openQuickLog("lunch"));
      await waitFor(() => expect(probe.quick?.selectedMealKey).toBe("um-l"));
      act(() => probe.quick!.onChange("kcal", "450"));
      await act(async () => probe.quick!.onLog());
      expect(mockShowLoggedFood).toHaveBeenCalledTimes(moves);
      if (moves) {
        expect(mockShowLoggedFood).toHaveBeenCalledWith(
          expect.objectContaining({ mealSlot: "lunch" }),
          TODAY,
        );
      }
    },
  );

  it.each([
    ["en", "de", "1,500"],
    ["de", "en", "1.500"],
  ] as const)(
    "logs the same calories when %s changes to %s (PER-246)",
    async (from, to, typed) => {
      setCurrentLanguage(from);
      try {
        const { Wrapper, storage } = setup();
        render(<QuickLogSheetContainer />, { wrapper: Wrapper });
        act(() => useFuelSheets.getState().openQuickLog("lunch"));
        await waitFor(() => expect(probe.quick?.selectedMealKey).toBe("um-l"));
        act(() => probe.quick!.onChange("kcal", typed));
        act(() => probe.quick!.onChange("name", "1.500"));
        act(() => setCurrentLanguage(to));
        act(() => probe.quick!.onChange("protein", "40"));
        await act(async () => probe.quick!.onLog());
        const [e] = storage.getCachedFuelToday(USER, TODAY)!.entriesBySlot
          .lunch;
        expect(e).toMatchObject({ kcal: 1500, customName: "1.500" });
      } finally {
        act(() => setCurrentLanguage("en"));
      }
    },
  );

  it("a placeholder meal picked before the list loaded follows to its slot's default (Inspector Brad #550)", async () => {
    const { Wrapper } = setup();
    render(<QuickLogSheetContainer />, { wrapper: Wrapper });
    act(() => useFuelSheets.getState().openQuickLog("lunch"));
    await waitFor(() => expect(probe.quick?.visible).toBe(true));
    act(() => probe.quick!.onSelectMeal("slot:lunch"));
    expect(probe.quick!.mealLabel).toBe("Lunch");
    expect(probe.quick!.selectedMealKey).toBe("um-l");
  });

  it("defaults to the slot's meal and closes on dismiss", async () => {
    const { Wrapper } = setup();
    render(<QuickLogSheetContainer />, { wrapper: Wrapper });
    act(() => useFuelSheets.getState().openQuickLog("lunch"));
    await waitFor(() => expect(probe.quick?.selectedMealKey).toBe("um-l"));
    await act(async () => probe.quick!.onLog()); // nothing typed: no-op
    expect(useFuelSheets.getState().sheet).toBe("quickLog");
    act(() => probe.quick!.onClose());
    expect(useFuelSheets.getState().sheet).toBeNull();
  });
});

describe("QuickLogSheetContainer: the ring and the label camera (PER-176, N2e / N2d)", () => {
  const pick = (index: number) =>
    jest
      .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
      .mockImplementation((_o, cb) => cb(index));
  const LABEL = {
    foods: [
      {
        name: "Chicken tikka pieces",
        quantity: 1,
        unit: "pack",
        estimatedGrams: 240,
        kcal: 334,
        proteinG: 69,
        carbsG: 2,
        fatG: 5,
        confidence: 0.9,
      },
    ],
    overallConfidence: 0.88,
    notes: null,
  };

  async function open() {
    const ctx = setup();
    render(<QuickLogSheetContainer />, { wrapper: ctx.Wrapper });
    act(() => useFuelSheets.getState().openQuickLog("snack", "um-pre"));
    await waitFor(() => expect(probe.quick?.selectedMealKey).toBe("um-pre"));
    return ctx;
  }

  /** Hold the next photo estimate until `release()`. */
  function holdEstimate(api: InMemoryApiAdapter) {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const real = api.estimateFromPhoto.bind(api);
    api.estimateFromPhoto = async (input) => {
      await gate;
      return real(input);
    };
    return () => release();
  }

  it("lists Your meals in the Meal field and draws the ring from what's typed", async () => {
    await open();
    expect(probe.quick!.meals.map((m) => m.label)).toEqual([
      "Breakfast",
      "Pre-workout",
      "Lunch",
    ]);
    expect(probe.quick!.ring).toEqual({
      kcal: 0,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
    });
    expect(probe.quick!.labelLine).toEqual({
      text: "Or tap the camera to read a label",
      tone: "muted",
    });
    expect(probe.quick!.amountLabel).toBeNull();
    act(() => probe.quick!.onChange("kcal", "450"));
    act(() => probe.quick!.onChange("protein", "35"));
    act(() => probe.quick!.onChange("carbs", "40"));
    act(() => probe.quick!.onChange("fat", "15"));
    expect(probe.quick!.ring).toEqual({
      kcal: 450,
      proteinG: 35,
      carbsG: 40,
      fatG: 15,
    });
  });

  it("reads a label photo into the form, then logs it as an AI estimate", async () => {
    const choice = pick(0);
    const { api, storage } = await open();
    api.aiEstimate = LABEL;
    await act(async () => probe.quick!.onCamera());
    expect(api.estimateFromPhotoCalls).toEqual([
      { imageBase64: "B64", mediaType: "image/jpeg", mealType: "snack" },
    ]);
    expect(probe.quick!.values).toEqual({
      name: "Chicken tikka pieces",
      kcal: "334",
      protein: "69",
      carbs: "2",
      fat: "5",
    });
    expect(probe.quick!.amountLabel).toBe("1 pack (240 g)");
    expect(probe.quick!.labelLine).toEqual({
      text: "Read from your photo · check the numbers",
      tone: "accent",
    });
    expect(probe.quick!.kcalLabel).toBe("334");
    expect(probe.quick!.canLog).toBe(true);
    await act(async () => probe.quick!.onLog());
    await waitFor(() =>
      expect(
        storage.getCachedFuelToday(USER, TODAY)?.entriesBySlot.snack,
      ).toHaveLength(1),
    );
    const [e] = storage.getCachedFuelToday(USER, TODAY)!.entriesBySlot.snack;
    expect(e).toMatchObject({
      kcal: 334,
      proteinG: 69,
      customName: "Chicken tikka pieces",
      userMealId: "um-pre",
      aiEstimated: true,
      aiConfidence: 0.88,
    });
    expect(useFuelSheets.getState().sheet).toBeNull();
    choice.mockRestore();
  });

  it("shows 'Reading the label…' and switches the camera off while it reads", async () => {
    const choice = pick(0);
    const { api } = await open();
    const release = holdEstimate(api);
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = Promise.resolve(probe.quick!.onCamera());
    });
    await waitFor(() =>
      expect(probe.quick!.labelLine.text).toBe("Reading the label…"),
    );
    expect(probe.quick!.cameraDisabled).toBe(true);
    // The form is blocked (spinner, no Log, no dismiss) while it reads.
    expect(probe.quick!.reading).toBe(true);
    // A second tap while reading starts nothing.
    await act(async () => probe.quick!.onCamera());
    await act(async () => {
      release();
      await pending;
    });
    await waitFor(() =>
      expect(probe.quick!.labelLine.text).toBe(
        "Read from your photo · check the numbers",
      ),
    );
    expect(probe.quick!.reading).toBe(false);
    expect(api.estimateFromPhotoCalls).toHaveLength(1);
    expect(choice).toHaveBeenCalledTimes(1);
    choice.mockRestore();
  });

  it("drops a read that finishes after the sheet closed and reopened", async () => {
    const choice = pick(0);
    const { api } = await open();
    const release = holdEstimate(api);
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = Promise.resolve(probe.quick!.onCamera());
    });
    await waitFor(() =>
      expect(probe.quick!.labelLine.text).toBe("Reading the label…"),
    );
    act(() => probe.quick!.onClose());
    act(() => useFuelSheets.getState().openQuickLog("snack", "um-pre"));
    await act(async () => {
      release();
      await pending;
    });
    expect(probe.quick!.values.kcal).toBe("");
    expect(probe.quick!.labelLine.tone).toBe("muted");
    choice.mockRestore();
  });

  it("says when the label can't be read, nothing was found or the daily limit is hit", async () => {
    const choice = pick(0);
    const { api, storage } = await open();
    api.nextAiEstimateError = { status: 502, message: "bad" };
    await act(async () => probe.quick!.onCamera());
    expect(probe.quick!.labelLine).toEqual({
      text: "Couldn't read this label. Type the numbers in.",
      tone: "warning",
    });
    api.nextAiEstimateError = { status: 429, message: "limit" };
    await act(async () => probe.quick!.onCamera());
    expect(probe.quick!.labelLine.text).toBe(
      "Daily AI limit reached. It resets tomorrow; type the numbers in.",
    );
    api.nextAiEstimateError = null;
    api.aiEstimate = { foods: [], overallConfidence: 0, notes: null };
    await act(async () => probe.quick!.onCamera());
    expect(probe.quick!.labelLine.text).toBe(
      "Couldn't find a label in this photo. Type the numbers in.",
    );
    expect(probe.quick!.values.kcal).toBe("");
    // Typed numbers without a label read are not an AI estimate.
    act(() => probe.quick!.onChange("kcal", "200"));
    await act(async () => probe.quick!.onLog());
    await waitFor(() =>
      expect(
        storage.getCachedFuelToday(USER, TODAY)?.entriesBySlot.snack,
      ).toHaveLength(1),
    );
    const [e] = storage.getCachedFuelToday(USER, TODAY)!.entriesBySlot.snack;
    expect(e!.aiEstimated).toBeFalsy();
    choice.mockRestore();
  });

  it("names a refused or broken camera and an unreadable photo; Cancel changes nothing", async () => {
    const choice = pick(0);
    await open();
    (
      ImagePicker.requestCameraPermissionsAsync as jest.Mock
    ).mockResolvedValueOnce({ granted: false });
    await act(async () => probe.quick!.onCamera());
    expect(probe.quick!.labelLine.text).toBe(
      "Camera access is off. Allow it in Settings, or type the numbers in.",
    );
    (ImagePicker.launchCameraAsync as jest.Mock).mockRejectedValueOnce(
      new Error("no camera"),
    );
    await act(async () => probe.quick!.onCamera());
    expect(probe.quick!.labelLine.text).toBe(
      "Couldn't open the camera — try the photo library.",
    );
    const manipulator = jest.requireMock("expo-image-manipulator") as {
      manipulateAsync: jest.Mock;
    };
    manipulator.manipulateAsync.mockRejectedValueOnce(new Error("heic"));
    await act(async () => probe.quick!.onCamera());
    expect(probe.quick!.labelLine.text).toBe(
      "Couldn't read this photo. Try another one.",
    );
    choice.mockRestore();
    const cancel = pick(2);
    await act(async () => probe.quick!.onCamera());
    expect(probe.quick!.labelLine.text).toBe(
      "Couldn't read this photo. Try another one.",
    );
    cancel.mockRestore();
  });

  /** Read LABEL into the form, then log once the second attempt is set up. */
  async function loggedAfterSecondAttempt(
    second: (api: InMemoryApiAdapter) => Promise<void>,
  ) {
    const ctx = await open();
    ctx.api.aiEstimate = LABEL;
    await act(async () => probe.quick!.onCamera());
    expect(probe.quick!.labelLine.tone).toBe("accent");
    await second(ctx.api);
    await act(async () => probe.quick!.onLog());
    await waitFor(() =>
      expect(
        ctx.storage.getCachedFuelToday(USER, TODAY)?.entriesBySlot.snack,
      ).toHaveLength(1),
    );
    return ctx.storage.getCachedFuelToday(USER, TODAY)!.entriesBySlot.snack[0]!;
  }

  it("keeps an AI-filled entry an AI estimate when a second read fails (Inspector Brad, #662)", async () => {
    const choice = pick(0);
    const e = await loggedAfterSecondAttempt(async (api) => {
      api.nextAiEstimateError = { status: 503, message: "down" };
      await act(async () => probe.quick!.onCamera());
      expect(probe.quick!.labelLine.tone).toBe("warning");
      // The form still holds the first read's numbers.
      expect(probe.quick!.values.kcal).toBe("334");
    });
    expect(e).toMatchObject({
      kcal: 334,
      aiEstimated: true,
      aiConfidence: 0.88,
    });
    choice.mockRestore();
  });

  it("keeps it an AI estimate when the camera is refused on the second try", async () => {
    const choice = pick(0);
    const e = await loggedAfterSecondAttempt(async () => {
      (
        ImagePicker.requestCameraPermissionsAsync as jest.Mock
      ).mockResolvedValueOnce({ granted: false });
      await act(async () => probe.quick!.onCamera());
      expect(probe.quick!.labelLine.text).toBe(
        "Camera access is off. Allow it in Settings, or type the numbers in.",
      );
    });
    expect(e).toMatchObject({ aiEstimated: true, aiConfidence: 0.88 });
    choice.mockRestore();
  });

  it("keeps it an AI estimate when logged while a second read is still reading", async () => {
    const choice = pick(0);
    let release: () => void = () => {};
    const e = await loggedAfterSecondAttempt(async (api) => {
      release = holdEstimate(api);
      act(() => {
        void probe.quick!.onCamera();
      });
      await waitFor(() =>
        expect(probe.quick!.labelLine.text).toBe("Reading the label…"),
      );
    });
    expect(e).toMatchObject({
      kcal: 334,
      aiEstimated: true,
      aiConfidence: 0.88,
    });
    await act(async () => release());
    choice.mockRestore();
  });

  it("closed mid-read and reopened, the camera starts a new read; the old one is dropped (Inspector Brad, #662)", async () => {
    const choice = pick(0);
    const { api } = await open();
    const releaseOld = holdEstimate(api);
    let pendingOld: Promise<void> = Promise.resolve();
    act(() => {
      pendingOld = Promise.resolve(probe.quick!.onCamera());
    });
    await waitFor(() =>
      expect(probe.quick!.labelLine.text).toBe("Reading the label…"),
    );
    act(() => probe.quick!.onClose());
    act(() => useFuelSheets.getState().openQuickLog("snack", "um-pre"));
    await waitFor(() => expect(probe.quick?.visible).toBe(true));
    expect(probe.quick!.cameraDisabled).toBe(false);

    // A new read starts at once, with the old one still in flight.
    const releaseNew = holdEstimate(api);
    let pendingNew: Promise<void> = Promise.resolve();
    act(() => {
      pendingNew = Promise.resolve(probe.quick!.onCamera());
    });
    await waitFor(() =>
      expect(probe.quick!.labelLine.text).toBe("Reading the label…"),
    );
    expect(choice).toHaveBeenCalledTimes(2);

    // The old read settles first and is dropped; the new one is still busy.
    api.aiEstimate = { foods: [], overallConfidence: 0, notes: null };
    await act(async () => {
      releaseOld();
      await pendingOld;
    });
    expect(probe.quick!.labelLine.text).toBe("Reading the label…");
    expect(probe.quick!.values.kcal).toBe("");
    // A tap during the new read starts nothing.
    await act(async () => probe.quick!.onCamera());
    expect(choice).toHaveBeenCalledTimes(2);

    api.aiEstimate = LABEL;
    await act(async () => {
      releaseNew();
      await pendingNew;
    });
    expect(probe.quick!.labelLine.text).toBe(
      "Read from your photo · check the numbers",
    );
    expect(probe.quick!.values.kcal).toBe("334");
    expect(api.estimateFromPhotoCalls).toHaveLength(2);
    choice.mockRestore();
  });

  it("an open clears the AI flag, so typed numbers after a reopen are logged as typed", async () => {
    const choice = pick(0);
    const { api, storage } = await open();
    api.aiEstimate = LABEL;
    await act(async () => probe.quick!.onCamera());
    act(() => probe.quick!.onClose());
    act(() => useFuelSheets.getState().openQuickLog("snack", "um-pre"));
    await waitFor(() => expect(probe.quick!.values.kcal).toBe(""));
    act(() => probe.quick!.onChange("kcal", "120"));
    await act(async () => probe.quick!.onLog());
    await waitFor(() =>
      expect(
        storage.getCachedFuelToday(USER, TODAY)?.entriesBySlot.snack,
      ).toHaveLength(1),
    );
    const [e] = storage.getCachedFuelToday(USER, TODAY)!.entriesBySlot.snack;
    expect(e!.aiEstimated).toBeFalsy();
    choice.mockRestore();
  });

  it("upsells without AI access and does nothing offline", async () => {
    const choice = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions");
    mockAiGate.allowed = false;
    mockAiGate.gateProps.onUpgrade.mockClear();
    const { api } = await open();
    await act(async () => probe.quick!.onCamera());
    expect(mockAiGate.gateProps.onUpgrade).toHaveBeenCalledTimes(1);
    mockAiGate.allowed = true;
    mockOnline = false;
    act(() => probe.quick!.onChange("name", "x"));
    expect(probe.quick!.cameraDisabled).toBe(true);
    await act(async () => probe.quick!.onCamera());
    expect(choice).not.toHaveBeenCalled();
    expect(api.estimateFromPhotoCalls).toHaveLength(0);
    choice.mockRestore();
  });
});
