import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Food, Recipe } from "@/domain/models/nutrition";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { useRecipeDraft } from "@/state/recipe-draft";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { RecipeCreateContainer } from "../RecipeCreateContainer";
import { renderWithTheme, settle } from "../../../../__tests__/test-utils";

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

const base: Recipe = {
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

// An amount that German would read as 1125 if the field kept the English text.
const stored: Recipe = {
  ...base,
  ingredients: [{ ...base.ingredients[1], quantity: 1.125 }],
};

function renderEdit() {
  const made = makeAdapters();
  return {
    ...made,
    ...renderWithTheme(
      <AdapterProvider adapters={made.adapters}>
        <RecipeCreateContainer editing={stored} />
      </AdapterProvider>,
    ),
  };
}

function savedQuantity(): number | undefined {
  const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
  const put = calls
    .filter(
      ([url, init]) => url.endsWith("/recipes/r-1") && init?.method === "PUT",
    )
    .pop();
  return put && JSON.parse(put[1].body as string).ingredients[0].quantity;
}

const FIELD = "recipe-create-row-row-0-quantity";

beforeEach(() => {
  fetchMock.mockClear();
  mockRouterBack.mockClear();
  useRecipeDraft.getState().clear();
});

afterEach(() => act(() => setCurrentLanguage("en")));

describe.each([
  ["en", "de", "1.125", "1,125"],
  ["de", "en", "1,125", "1.125"],
] as const)("an ingredient amount, %s then %s", (from, to, before, after) => {
  it("is written again and saves unchanged after another field is edited", async () => {
    setCurrentLanguage(from);
    const screen = renderEdit();
    expect(screen.getByTestId(FIELD).props.value).toBe(before);
    act(() => setCurrentLanguage(to));
    expect(screen.getByTestId(FIELD).props.value).toBe(after);
    fireEvent.changeText(screen.getByTestId("recipe-create-name"), "Bowl");
    fireEvent.press(screen.getByTestId("recipe-create-save"));
    await waitFor(() => expect(mockRouterBack).toHaveBeenCalled());
    expect(savedQuantity()).toBe(1.125);
  });
});

it("saves an untouched 1,125 as 1.125 in German", async () => {
  setCurrentLanguage("de");
  const screen = renderEdit();
  expect(screen.getByText("Rezept bearbeiten")).toBeTruthy();
  fireEvent.press(screen.getByTestId("recipe-create-save"));
  await waitFor(() => expect(mockRouterBack).toHaveBeenCalled());
  expect(savedQuantity()).toBe(1.125);
  await settle();
});
