import { setCurrentLanguage } from "@persistence/i18n";
import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Food, Meal, Recipe } from "@/domain/models/nutrition";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { MealDetailPresenterProps } from "@/ui/presenters/MealDetailPresenter";
import type { RecipeDetailPresenterProps } from "@/ui/presenters/RecipeDetailPresenter";
import { settleDelay } from "../../../../__tests__/settle";
import { MealEditContainer } from "../MealEditContainer";
import { RecipeEditContainer } from "../RecipeEditContainer";
import { MealDetailContainer } from "../MealDetailContainer";
import { RecipeDetailContainer } from "../RecipeDetailContainer";

/**
 * Edit meal / Edit recipe pages (and the Edit button on the detail pages):
 * the form opens only from the full contents, and Save queues the whole list
 * as `PUT /meals/:id` — the body the coach web sends.
 */

type Probe = {
  meal: Record<string, unknown> | null;
  gate: { title: string; state: string } | null;
  recipeForm: { editing: Recipe | null } | null;
  mealDetail: MealDetailPresenterProps | null;
  recipeDetail: RecipeDetailPresenterProps | null;
};
const mockProbe: Probe = {
  meal: null,
  gate: null,
  recipeForm: null,
  mealDetail: null,
  recipeDetail: null,
};
jest.mock("@/ui/presenters/fuel/MealEditPresenter", () => ({
  MealEditPresenter: (props: Record<string, unknown>) => {
    mockProbe.meal = props;
    return null;
  },
}));
jest.mock("@/ui/presenters/fuel/LibraryEditGatePresenter", () => ({
  LibraryEditGatePresenter: (props: { title: string; state: string }) => {
    mockProbe.gate = props;
    return null;
  },
}));
jest.mock("../RecipeCreateContainer", () => ({
  RecipeCreateContainer: (props: { editing: Recipe | null }) => {
    mockProbe.recipeForm = props;
    return null;
  },
}));
jest.mock("@/ui/presenters/MealDetailPresenter", () => ({
  MealDetailPresenter: (props: MealDetailPresenterProps) => {
    mockProbe.mealDetail = props;
    return null;
  },
}));
jest.mock("@/ui/presenters/RecipeDetailPresenter", () => ({
  RecipeDetailPresenter: (props: RecipeDetailPresenterProps) => {
    mockProbe.recipeDetail = props;
    return null;
  },
}));
jest.mock("../LogMealSheetContainer", () => ({
  LogMealSheetContainer: () => null,
}));
jest.mock("../AddToPlanSheetContainer", () => ({
  AddToPlanSheetContainer: () => null,
}));

const mockParams: { id?: string } = {};
const mockRouterBack = jest.fn();
const mockRouterPush = jest.fn();
jest.mock("expo-router", () => ({
  __esModule: true,
  router: {
    back: (...args: unknown[]) => mockRouterBack(...args),
    push: (...args: unknown[]) => mockRouterPush(...args),
  },
  useLocalSearchParams: () => mockParams,
}));

const fetchMock = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));
(globalThis as Record<string, unknown>).fetch = fetchMock;
jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

const USER = "user-1";

const oats: Food = {
  id: "f-oats",
  name: "Oats",
  brand: null,
  barcode: null,
  kcal: 380,
  proteinG: 13,
  carbsG: 60,
  fatG: 7,
  servingSize: 100,
  servingUnit: "g",
  servingQuantity: null,
  source: "user",
  createdBy: USER,
};
const milk: Food = { ...oats, id: "f-milk", name: "Milk", kcal: 64 };

const bowl: Recipe = {
  id: "r-bowl",
  userId: USER,
  name: "Rice bowl",
  photoUrl: null,
  servings: 4,
  instructions: null,
  source: "manual",
  sourceUrl: null,
  totalKcal: 2400,
  totalProteinG: 160,
  totalCarbsG: 240,
  totalFatG: 48,
  ingredients: [
    {
      id: "i1",
      foodId: "f-oats",
      customName: null,
      quantity: 100,
      unit: "g",
      sortOrder: 0,
    },
  ],
};

const meal: Meal = {
  id: "m1",
  userId: USER,
  name: "Breakfast",
  photoUrl: null,
  totalKcal: 980,
  totalProteinG: 0,
  totalCarbsG: 0,
  totalFatG: 0,
  items: [
    {
      id: "mi2",
      foodId: null,
      recipeId: "r-bowl",
      servings: 1,
      sortOrder: 1,
    },
    {
      id: "mi1",
      foodId: "f-oats",
      recipeId: null,
      servings: 1,
      sortOrder: 0,
      food: oats,
    },
    // Its food was deleted (SET NULL): nothing left to keep.
    { id: "mi3", foodId: null, recipeId: null, servings: 1, sortOrder: 2 },
  ],
};

function makeAdapters() {
  const api = new InMemoryApiAdapter();
  api.foods = [oats, milk];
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
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {
      isConnected: async () => true,
      subscribe: (cb: (c: boolean) => void) => {
        cb(true);
        return () => {};
      },
    } as unknown as Adapters["netInfo"],
  };
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
  return { api, storage, Wrapper };
}

const down = fail({
  kind: "api" as const,
  code: "server" as const,
  message: "down",
  status: 500,
});

type MealVM = {
  name: string;
  rows: { key: string; name: string; servingsText: string; kcal: string }[];
  total: string;
  results: { key: string; name: string }[];
  canSave: boolean;
  onNameChange: (v: string) => void;
  onServingsChange: (key: string, text: string) => void;
  onRemove: (key: string) => void;
  onQueryChange: (q: string) => void;
  onAdd: (key: string) => void;
  onSave: () => void;
};
const mealVM = () => mockProbe.meal as unknown as MealVM;

function putBodies(path: string): unknown[] {
  return (fetchMock.mock.calls as unknown as [string, RequestInit][])
    .filter(([url, init]) => url.endsWith(path) && init?.method === "PUT")
    .map(([, init]) => JSON.parse(init.body as string));
}

beforeEach(() => {
  mockProbe.meal = null;
  mockProbe.gate = null;
  mockProbe.recipeForm = null;
  mockProbe.mealDetail = null;
  mockProbe.recipeDetail = null;
  mockRouterBack.mockClear();
  mockRouterPush.mockClear();
  fetchMock.mockClear();
  delete mockParams.id;
});

afterEach(() => jest.useRealTimers());

describe("MealEditContainer", () => {
  it("in German, saving a renamed meal keeps a portion of 1.125 (PER-246)", async () => {
    setCurrentLanguage("de");
    try {
      const { api, storage, Wrapper } = makeAdapters();
      storage.cacheRecipe(USER, bowl);
      const portion = meal.items.map((i) =>
        i.foodId ? { ...i, servings: 1.125 } : i,
      );
      jest
        .spyOn(api, "getMeal")
        .mockResolvedValue(ok({ ...meal, items: portion }));
      mockParams.id = "m1";
      render(
        <Wrapper>
          <MealEditContainer />
        </Wrapper>,
      );
      await waitFor(() => expect(mockProbe.meal).not.toBeNull());
      expect(mealVM().rows[0]!.servingsText).toBe("1,125");
      act(() => mealVM().onNameChange("Frühstück"));
      await act(async () => {
        mealVM().onSave();
      });
      await waitFor(() => expect(mockRouterBack).toHaveBeenCalled());
      expect(putBodies("/meals/m1").pop()).toMatchObject({
        name: "Frühstück",
        items: [{ foodId: "f-oats", servings: 1.125 }, { servings: 1 }],
      });
    } finally {
      await act(async () => setCurrentLanguage("en"));
    }
  });

  it.each([
    ["en", "de", "1.125", "1,125"],
    ["de", "en", "1,125", "1.125"],
  ] as const)(
    "keeps a portion of 1.125 when %s changes to %s while the meal is open (PER-246)",
    async (from, to, before, after) => {
      setCurrentLanguage(from);
      const { api, storage, Wrapper } = makeAdapters();
      storage.cacheRecipe(USER, bowl);
      const items = meal.items.map((i) =>
        i.foodId ? { ...i, servings: 1.125 } : i,
      );
      jest.spyOn(api, "getMeal").mockResolvedValue(ok({ ...meal, items }));
      mockParams.id = "m1";
      render(
        <Wrapper>
          <MealEditContainer />
        </Wrapper>,
      );
      await waitFor(() => expect(mockProbe.meal).not.toBeNull());
      expect(mealVM().rows[0]!.servingsText).toBe(before);
      try {
        await act(async () => setCurrentLanguage(to));
        expect(mealVM().rows[0]!.servingsText).toBe(after);
        act(() => mealVM().onServingsChange(mealVM().rows[1]!.key, "2"));
        await act(async () => {
          mealVM().onSave();
        });
        await waitFor(() => expect(mockRouterBack).toHaveBeenCalled());
        expect(putBodies("/meals/m1").pop()).toMatchObject({
          items: [{ servings: 1.125 }, { servings: 2 }],
        });
      } finally {
        await act(async () => setCurrentLanguage("en"));
      }
    },
  );

  it("opens from the full meal and saves the whole list with PUT /meals/:id", async () => {
    jest.useFakeTimers();
    const { api, storage, Wrapper } = makeAdapters();
    storage.cacheRecipe(USER, bowl);
    jest.spyOn(api, "getMeal").mockResolvedValue(ok(meal));
    mockParams.id = "m1";
    render(
      <Wrapper>
        <MealEditContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.meal).not.toBeNull());
    expect(mealVM().name).toBe("Breakfast");
    // In order; the source-less item is dropped.
    expect(mealVM().rows.map((r) => [r.name, r.servingsText])).toEqual([
      ["Oats", "1"],
      ["Rice bowl", "1"],
    ]);
    expect(mealVM().total).toBe("980 kcal · 53P 120C 19F");

    // Change servings, remove the recipe, add milk from search.
    act(() => mealVM().onServingsChange(mealVM().rows[0]!.key, "0.5"));
    act(() => mealVM().onRemove(mealVM().rows[1]!.key));
    act(() => mealVM().onQueryChange("mil"));
    await waitFor(() =>
      expect(mealVM().results.map((r) => r.key)).toContain("food:f-milk"),
    );
    act(() => mealVM().onAdd("food:f-milk"));
    act(() => mealVM().onNameChange("Light breakfast"));
    expect(mealVM().rows.map((r) => r.name)).toEqual(["Oats", "Milk"]);
    expect(mealVM().canSave).toBe(true);

    await act(async () => {
      mealVM().onSave();
    });
    await waitFor(() => expect(mockRouterBack).toHaveBeenCalled());
    expect(putBodies("/meals/m1").pop()).toEqual({
      name: "Light breakfast",
      items: [
        { foodId: "f-oats", servings: 0.5, sortOrder: 0 },
        { foodId: "f-milk", servings: 1, sortOrder: 1 },
      ],
    });
    const cached = storage.getCachedMeals(USER).find((m) => m.id === "m1")!;
    expect(cached.name).toBe("Light breakfast");
    expect(cached.totalKcal).toBe(254); // 190 + 64
    await settleDelay(300);
  });

  it("left while saving: doesn't leave the page opened next", async () => {
    const { api, storage, Wrapper } = makeAdapters();
    storage.cacheRecipe(USER, bowl);
    jest.spyOn(api, "getMeal").mockResolvedValue(ok(meal));
    mockParams.id = "m1";
    const view = render(
      <Wrapper>
        <MealEditContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.meal).not.toBeNull());
    act(() => mealVM().onNameChange("Light breakfast"));
    mockRouterBack.mockClear();
    act(() => void mealVM().onSave());
    view.unmount();
    await settleDelay(50);
    expect(putBodies("/meals/m1")).toHaveLength(1);
    expect(mockRouterBack).not.toHaveBeenCalled();
  });

  it("adds one of your recipes found by name, and Save waits for valid servings", async () => {
    const { api, storage, Wrapper } = makeAdapters();
    storage.cacheRecipe(USER, bowl);
    jest
      .spyOn(api, "getMeal")
      .mockResolvedValue(ok({ ...meal, items: [meal.items[1]!] }));
    mockParams.id = "m1";
    render(
      <Wrapper>
        <MealEditContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.meal).not.toBeNull());
    act(() => mealVM().onQueryChange("rice"));
    expect(mealVM().results[0]).toMatchObject({
      key: "recipe:r-bowl",
      name: "Rice bowl",
    });
    act(() => mealVM().onAdd("recipe:r-bowl"));
    expect(mealVM().rows.map((r) => r.name)).toEqual(["Oats", "Rice bowl"]);
    act(() => mealVM().onServingsChange(mealVM().rows[1]!.key, "0"));
    expect(mealVM().canSave).toBe(false);
    act(() => mealVM().onServingsChange(mealVM().rows[1]!.key, "2"));
    expect(mealVM().canSave).toBe(true);
    act(() => mealVM().onNameChange(" "));
    expect(mealVM().canSave).toBe(false);
  });

  it("offline with only the list copy (no items): can't edit", async () => {
    const { api, storage, Wrapper } = makeAdapters();
    storage.cacheMeal(USER, { ...meal, items: [] });
    jest.spyOn(api, "getMeal").mockResolvedValue(down);
    mockParams.id = "m1";
    render(
      <Wrapper>
        <MealEditContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.gate?.state).toBe("unavailable"));
    expect(mockProbe.gate?.title).toBe("Edit meal");
    expect(mockProbe.meal).toBeNull();
  });
});

describe("RecipeEditContainer", () => {
  it("opens the form in edit mode once the full recipe is read", async () => {
    const { api, Wrapper } = makeAdapters();
    jest.spyOn(api, "getRecipe").mockResolvedValue(ok(bowl));
    mockParams.id = "r-bowl";
    render(
      <Wrapper>
        <RecipeEditContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.recipeForm).not.toBeNull());
    expect(mockProbe.recipeForm?.editing?.id).toBe("r-bowl");
    expect(mockProbe.recipeForm?.editing?.ingredients).toHaveLength(1);
  });

  it("offline with a list-only copy: can't edit (saving would wipe the list)", async () => {
    const { api, storage, Wrapper } = makeAdapters();
    storage.cacheRecipe(USER, { ...bowl, ingredients: [] });
    jest.spyOn(api, "getRecipe").mockResolvedValue(down);
    mockParams.id = "r-bowl";
    render(
      <Wrapper>
        <RecipeEditContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.gate?.state).toBe("unavailable"));
    expect(mockProbe.gate?.title).toBe("Edit recipe");
    expect(mockProbe.recipeForm).toBeNull();
  });
});

describe("Edit on the detail pages", () => {
  it("the recipe page offers Edit once its ingredients are loaded", async () => {
    const { api, Wrapper } = makeAdapters();
    jest.spyOn(api, "getRecipe").mockResolvedValue(ok(bowl));
    render(
      <Wrapper>
        <RecipeDetailContainer id="r-bowl" />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(mockProbe.recipeDetail?.onEdit).toBeInstanceOf(Function),
    );
    act(() => mockProbe.recipeDetail!.onEdit!());
    expect(mockRouterPush).toHaveBeenCalledWith(
      "/(app)/fuel/recipe-edit?id=r-bowl",
    );
  });

  it("the meal page has no Edit until its items are loaded", async () => {
    const { api, storage, Wrapper } = makeAdapters();
    storage.cacheMeal(USER, { ...meal, items: [] });
    jest.spyOn(api, "getMeal").mockResolvedValue(down);
    render(
      <Wrapper>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.mealDetail?.found).toBe(true));
    expect(mockProbe.mealDetail?.onEdit).toBeUndefined();
  });

  it("the meal page offers Edit once its items are loaded", async () => {
    const { api, Wrapper } = makeAdapters();
    jest.spyOn(api, "getMeal").mockResolvedValue(ok(meal));
    render(
      <Wrapper>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(mockProbe.mealDetail?.onEdit).toBeInstanceOf(Function),
    );
    act(() => mockProbe.mealDetail!.onEdit!());
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/fuel/meal-edit?id=m1");
  });
});
