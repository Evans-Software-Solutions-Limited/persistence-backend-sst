import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";
import { setupCoachForms } from "../../__tests__/coachFormsTestKit";
import { MEAL, RECIPE } from "../../plans/__tests__/planFixtures";
import { CoachMealPlansLibraryContainer } from "../CoachMealPlansLibraryContainer";
import { settle } from "../../../../../__tests__/settle";

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));
jest.mock("@/ui/hooks/useGetRecipes", () => ({
  useGetRecipes: () => ({
    data: [
      { ...jest.requireActual("../../plans/__tests__/planFixtures").RECIPE },
      {
        ...jest.requireActual("../../plans/__tests__/planFixtures").RECIPE,
        id: "r2",
        servings: 1,
        sourceUrl: "https://a.de",
      },
    ],
  }),
}));
jest.mock("@/ui/hooks/useGetMeals", () => ({
  useGetMeals: () => ({
    data: [jest.requireActual("../../plans/__tests__/planFixtures").MEAL],
  }),
}));
jest.mock("@/ui/hooks/useGetTrainerClients", () => ({
  useGetTrainerClients: () => ({ data: [] }),
}));

describe("CoachMealPlansLibraryContainer in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("changes recipe and meal lines already on screen", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachMealPlansLibraryContainer />);
    await settle();
    fireEvent.press(view.getByTestId("coach-meals-tabs-recipes"));
    expect(view.getByText("Recipe · 2 portions")).toBeTruthy();
    expect(view.getByText("Imported from a link · 1 portion")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(view.getByText("Rezept · 2 Portionen")).toBeTruthy();
    expect(
      view.getByText("Über einen Link importiert · 1 Portion"),
    ).toBeTruthy();
    expect(view.getAllByText(RECIPE.name)).toHaveLength(2);
    fireEvent.press(view.getByTestId("coach-meals-tabs-meals"));
    expect(view.getByText("Gespeichertes Gericht")).toBeTruthy();
    expect(view.getByText(MEAL.name)).toBeTruthy();
  });
});
