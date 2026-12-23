import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  ingredientFromDetail,
  mealItemFromRecipe,
  pickedName,
  pickedUnit,
} from "../lib/libraryNutritionForm";
import { formatBytes, sharedLine, sharedWithLabel } from "../lib/resources";
import { AddToMealDialog } from "../nutrition/AddToMealDialog";
import { clientsLabel, savedMealLine } from "../nutrition/mealPlansLibrary";
import { ShareRecipeDialog } from "../nutrition/ShareRecipeContainer";
import { LinkDialog } from "../resources/ResourceForms";
import { CLIENT_RESOURCES } from "./helpers";
import { RECIPES } from "./mealPlanFixtures";

/** PER-246: the recipes, saved meals and resources screens in German. */

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
});
const switchTo = (language: "en" | "de") =>
  act(() => setCurrentLanguage(language));
const noop = () => {};

describe("German kitchen and resources (PER-246)", () => {
  it("writes labels, plurals, dates and numbers", () => {
    setCurrentLanguage("de");
    expect(clientsLabel(0)).toBe("Noch nicht gesendet");
    expect(clientsLabel(3)).toBe("Bei 3 Kunden");
    expect(savedMealLine({ itemCount: 4 })).toBe(
      "Gespeicherte Mahlzeit · 4 Lebensmittel",
    );
    expect(sharedWithLabel(["x"], () => null)).toBe("1 Kunde");
    expect(sharedWithLabel(["x", "y"], () => null)).toBe("2 Kunden");
    expect(sharedLine(CLIENT_RESOURCES[0]!)).toBe("PDF · geteilt am 20. Okt.");
    expect(formatBytes(2_516_582)).toBe("2,4 MB");
  });

  it("names a portion and a missing food in the language on screen", () => {
    const portion = mealItemFromRecipe(RECIPES[0]!);
    const gone = ingredientFromDetail({
      id: "i1",
      foodId: "food-gone",
      customName: null,
      quantity: 1,
      unit: "g",
      sortOrder: 0,
      food: null,
    });
    expect(pickedUnit(portion)).toBe("× portion");
    expect(pickedName(gone)).toBe("Food no longer available");
    setCurrentLanguage("de");
    expect(pickedUnit(portion)).toBe("× Portion");
    expect(pickedName(gone)).toBe("Lebensmittel nicht mehr verfügbar");
  });

  it("changes an open dialog with the language", () => {
    render(
      <ShareRecipeDialog
        recipe={RECIPES[0]!}
        recipes={null}
        recipeId={RECIPES[0]!.id}
        clientName="Sam Patel"
        clients={null}
        clientId="c1"
        busy={false}
        offline={false}
        error={null}
        onRecipe={noop}
        onClient={noop}
        onShare={noop}
        onClose={noop}
      />,
    );
    expect(screen.getByText("Share a recipe with Sam")).toBeTruthy();
    switchTo("de");
    expect(screen.getByText("Rezept mit Sam teilen")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Abbrechen" })).toBeTruthy();
  });

  it("reads a half serving with a decimal comma", () => {
    setCurrentLanguage("de");
    render(
      <AddToMealDialog
        planName="Plan A"
        mealName="Frühstück"
        tab="foods"
        query=""
        rows={[]}
        empty=""
        selected={new Set()}
        offline={false}
        error={null}
        createLabel={null}
        amount={{
          name: "Oats",
          serving: "100 g",
          amount: "1,5",
          chip: 1.5,
          error: null,
          kcal: "300",
          macros: "10P 50C 5F",
          total: null,
          onAmount: noop,
          onChip: noop,
          onBack: noop,
          onAdd: noop,
        }}
        onTab={noop}
        onQuery={noop}
        onToggle={noop}
        onOpenAmount={noop}
        onCreate={noop}
        onAdd={noop}
        onClose={noop}
      />,
    );
    expect(screen.getByRole("radio", { name: "1,5 Portionen" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "1 Portion" })).toBeTruthy();
  });

  it.each([
    ["en", "Add link", "Enter a full link starting with https://"],
    [
      "de",
      "Link hinzufügen",
      "Gib einen vollständigen Link ein, der mit https:// beginnt",
    ],
  ] as const)(
    "says what is wrong with a link (%s)",
    async (lang, button, text) => {
      setCurrentLanguage(lang);
      const onSave = vi.fn();
      render(<LinkDialog onSave={onSave} onClose={noop} />);
      fireEvent.click(screen.getByRole("button", { name: button }));
      expect(await screen.findByText(text)).toBeTruthy();
      expect(onSave).not.toHaveBeenCalled();
    },
  );
});
