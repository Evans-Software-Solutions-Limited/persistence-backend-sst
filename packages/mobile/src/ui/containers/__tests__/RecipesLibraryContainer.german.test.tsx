import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Meal, Recipe } from "@/domain/models/nutrition";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { RecipesLibraryContainer } from "../RecipesLibraryContainer";
import { renderWithTheme, settle } from "../../../../__tests__/test-utils";

jest.mock("expo-router", () => ({
  __esModule: true,
  router: { back: jest.fn(), push: jest.fn() },
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

const USER = "user-1";

function buildRecipe(overrides: Partial<Recipe> = {}): Recipe {
  return {
    id: "r1",
    userId: USER,
    name: "Protein oats",
    photoUrl: null,
    servings: 1,
    instructions: null,
    source: "manual",
    sourceUrl: null,
    totalKcal: 420,
    totalProteinG: 32,
    totalCarbsG: 58,
    totalFatG: 8,
    ingredients: [],
    ...overrides,
  };
}

function makeAdapters(): {
  adapters: Adapters;
  api: InMemoryApiAdapter;
  storage: InMemoryStorageAdapter;
} {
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
    api,
    storage,
    adapters: {
      api,
      auth,
      storage,
      health: {} as Adapters["health"],
      notifications: {} as Adapters["notifications"],
      netInfo: {} as Adapters["netInfo"],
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

afterEach(() => act(() => setCurrentLanguage("en")));

it("shows German tabs and serving counts, and the tabs keep their values", async () => {
  const { adapters, api, storage } = makeAdapters();
  api.recipes = [
    buildRecipe(),
    buildRecipe({ id: "r2", name: "Chili", servings: 2 }),
  ];
  storage.cacheRecipe(USER, api.recipes[0]);
  storage.cacheRecipe(USER, api.recipes[1]);
  const screen = renderWithTheme(
    <Wrapper adapters={adapters}>
      <RecipesLibraryContainer />
    </Wrapper>,
  );
  await settle();
  fireEvent.press(screen.getByText("Recipes"));
  await waitFor(() =>
    expect(screen.getByText("1 serving · My recipe")).toBeTruthy(),
  );

  // Switched while open: the rows are built again.
  act(() => setCurrentLanguage("de"));
  expect(screen.getByText("1 Portion · Mein Rezept")).toBeTruthy();
  expect(screen.getByText("2 Portionen · Mein Rezept")).toBeTruthy();
  expect(screen.getByText("KH 29 g")).toBeTruthy();

  fireEvent.press(screen.getByText("Mahlzeiten"));
  expect(screen.getByText("Noch keine eigenen Mahlzeiten")).toBeTruthy();
  fireEvent.press(screen.getByText("Rezepte"));
  expect(screen.getByText("1 Portion · Mein Rezept")).toBeTruthy();
  await settle();
});

it("shows and finds a saved meal by its German default name", async () => {
  const { adapters, api, storage } = makeAdapters();
  const meal = {
    id: "m1",
    userId: USER,
    name: "Breakfast",
    totalKcal: 300,
    totalProteinG: 10,
    totalCarbsG: 30,
    totalFatG: 5,
    items: [],
  } as unknown as Meal;
  api.meals = [meal];
  storage.cacheMeal(USER, meal);
  setCurrentLanguage("de");
  const screen = renderWithTheme(
    <Wrapper adapters={adapters}>
      <RecipesLibraryContainer />
    </Wrapper>,
  );
  await waitFor(() => expect(screen.getByText("Frühstück")).toBeTruthy());
  fireEvent.changeText(
    screen.getByPlaceholderText("Mahlzeiten suchen"),
    "früh",
  );
  expect(screen.getByText("Frühstück")).toBeTruthy();
  await settle();
});
