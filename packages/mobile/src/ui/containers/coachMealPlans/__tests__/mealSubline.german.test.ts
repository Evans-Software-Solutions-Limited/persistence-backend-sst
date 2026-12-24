import { setCurrentLanguage } from "@persistence/i18n";
import { mealSubline } from "../CoachMealPlansLibraryContainer";

jest.mock("expo-router", () => ({ router: {} }));

describe("mealSubline in German", () => {
  afterEach(() => setCurrentLanguage("en"));

  it("counts foods in both languages", () => {
    expect(mealSubline({ items: [], itemCount: 1 })).toBe(
      "Saved meal · 1 food",
    );
    expect(mealSubline({ items: [], itemCount: 4 })).toBe(
      "Saved meal · 4 foods",
    );
    setCurrentLanguage("de");
    expect(mealSubline({ items: [] })).toBe("Gespeichertes Gericht");
    expect(mealSubline({ items: [], itemCount: 4 })).toBe(
      "Gespeichertes Gericht · 4 Lebensmittel",
    );
  });
});
