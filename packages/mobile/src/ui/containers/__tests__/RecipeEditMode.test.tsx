import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Food, Recipe } from "@/domain/models/nutrition";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { useRecipeDraft } from "@/state/recipe-draft";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { RecipeCreatePresenterProps } from "@/ui/presenters/RecipeCreatePresenter";
import { RecipeCreateContainer } from "../RecipeCreateContainer";
import { settle } from "../../../../__tests__/test-utils";

/**
 * Edit recipe: the create form in edit mode (`editing`). Same rows, same
 * rules; Save queues `PUT /recipes/:id` with the whole recipe — the body the
 * coach web sends — and goes back to the recipe.
 */

const mockProbe: { last: RecipeCreatePresenterProps | null } = { last: null };
jest.mock("@/ui/presenters/RecipeCreatePresenter", () => ({
  RecipeCreatePresenter: (props: RecipeCreatePresenterProps) => {
    mockProbe.last = props;
    return null;
  },
}));

const mockRouterBack = jest.fn();
const mockRouterReplace = jest.fn();
jest.mock("expo-router", () => ({
  __esModule: true,
  router: {
    back: (...args: unknown[]) => mockRouterBack(...args),
    replace: (...args: unknown[]) => mockRouterReplace(...args),
  },
}));

jest.mock("@/ui/hooks/useNutritionAiGate", () => ({
  useNutritionAiGate: () => ({
    allowed: true,
    reason: "tier",
    gateProps: { onUpgrade: jest.fn() },
  }),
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

const chicken: Food = {
  id: "f-chicken",
  name: "Chicken breast",
  brand: null,
  barcode: null,
  kcal: 165,
  proteinG: 31,
  carbsG: 0,
  fatG: 3.6,
  servingSize: 100,
  servingUnit: "g",
  servingQuantity: null,
  source: "openfoodfacts",
  createdBy: null,
};

const stored: Recipe = {
  id: "r-1",
  userId: USER,
  name: "Chicken bowl",
  photoUrl: null,
  servings: 2,
  instructions: "Grill it.",
  source: "url_import",
  sourceUrl: "https://x.test/bowl",
  // An imported total: not the sum of the linked foods.
  totalKcal: 900,
  totalProteinG: 60,
  totalCarbsG: 80,
  totalFatG: 30,
  ingredients: [
    {
      id: "i-2",
      foodId: null,
      customName: "Pinch of salt",
      quantity: 1,
      unit: "",
      sortOrder: 1,
    },
    {
      id: "i-1",
      foodId: "f-chicken",
      customName: null,
      quantity: 200,
      unit: "g",
      sortOrder: 0,
      food: chicken,
    },
  ],
};

function makeAdapters() {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  storage.cacheFoods([chicken]);
  storage.cacheRecipe(USER, stored);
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
  return { adapters, storage };
}

function renderEdit() {
  const made = makeAdapters();
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={made.adapters}>{children}</AdapterProvider>
  );
  render(
    <Wrapper>
      <RecipeCreateContainer editing={stored} />
    </Wrapper>,
  );
  return made;
}

function putBodies(): unknown[] {
  return (fetchMock.mock.calls as unknown as [string, RequestInit][])
    .filter(
      ([url, init]) => url.endsWith("/recipes/r-1") && init?.method === "PUT",
    )
    .map(([, init]) => JSON.parse(init.body as string));
}

describe("RecipeCreateContainer — edit mode", () => {
  beforeEach(() => {
    mockProbe.last = null;
    mockRouterBack.mockClear();
    mockRouterReplace.mockClear();
    fetchMock.mockClear();
    useRecipeDraft.getState().clear();
  });

  it("opens the same form seeded from the stored recipe, in order", async () => {
    // A leftover import seed must not leak into an edit.
    useRecipeDraft.getState().setSeed({
      title: "Seeded soup",
      servings: 9,
      instructions: "",
      ingredients: [{ name: "water", quantity: 1, unit: "l" }],
      source: "import",
    } as never);
    renderEdit();
    const p = mockProbe.last!;
    expect(p.mode).toBe("edit");
    expect(p.name).toBe("Chicken bowl");
    expect(p.servings).toBe(2);
    expect(p.instructions).toBe("Grill it.");
    expect(p.extractionMethod).toBeUndefined();
    expect(
      p.rows.map((r) => [r.name, r.quantity, r.unit, r.foodId, r.foodName]),
    ).toEqual([
      ["Chicken breast", 200, "g", "f-chicken", "Chicken breast"],
      ["Pinch of salt", 1, "", null, null],
    ]);
    // Unchanged list: the stored (imported) total, per serving.
    expect(p.macroTotal.kcal).toBe(450);
    expect(p.canSave).toBe(true);
    await settle();
  });

  it("re-totals once the list changes, and saves the whole recipe with PUT", async () => {
    const { storage } = renderEdit();
    const chickenRow = mockProbe.last!.rows[0].id;
    act(() => mockProbe.last!.onChangeRowQuantity(chickenRow, 300));
    // 300 g of chicken = 495 kcal, over 2 servings.
    expect(mockProbe.last!.macroTotal.kcal).toBe(248);
    act(() => mockProbe.last!.onNameChange("Big chicken bowl"));
    act(() => mockProbe.last!.onInstructionsChange(""));

    await act(async () => {
      mockProbe.last!.onSave();
    });
    await waitFor(() => expect(mockRouterBack).toHaveBeenCalled());
    expect(mockRouterReplace).not.toHaveBeenCalled();
    expect(putBodies().pop()).toEqual({
      name: "Big chicken bowl",
      servings: 2,
      instructions: "",
      ingredients: [
        { foodId: "f-chicken", quantity: 300, unit: "g", sortOrder: 0 },
        { customName: "Pinch of salt", quantity: 1, unit: "", sortOrder: 1 },
      ],
    });
    // The cached recipe is the edited one: same id, derived totals.
    const cached = storage.getCachedRecipe(USER, "r-1")!;
    expect(cached.name).toBe("Big chicken bowl");
    expect(cached.instructions).toBeNull();
    expect(cached.totalKcal).toBe(495);
  });

  it("a rename alone keeps the stored total and the ingredient rows", async () => {
    const { storage } = renderEdit();
    act(() => mockProbe.last!.onNameChange("Renamed bowl"));
    await act(async () => {
      mockProbe.last!.onSave();
    });
    await waitFor(() => expect(mockRouterBack).toHaveBeenCalled());
    const cached = storage.getCachedRecipe(USER, "r-1")!;
    expect(cached.name).toBe("Renamed bowl");
    expect(cached.totalKcal).toBe(900);
    expect(cached.ingredients.map((i) => i.id).sort()).toEqual(["i-1", "i-2"]);
    const body = putBodies().pop() as { ingredients: unknown[] };
    expect(body.ingredients).toHaveLength(2);
  });

  it("removing every ingredient can't be saved (the same rule as create)", async () => {
    renderEdit();
    const ids = mockProbe.last!.rows.map((r) => r.id);
    act(() => ids.forEach((id) => mockProbe.last!.onRemoveRow(id)));
    expect(mockProbe.last!.canSave).toBe(false);
    await settle();
  });
});
