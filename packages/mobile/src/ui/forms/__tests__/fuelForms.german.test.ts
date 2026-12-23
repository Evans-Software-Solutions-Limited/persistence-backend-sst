import { setCurrentLanguage } from "@persistence/i18n";
import { firstMessage } from "@/shared/form";
import { foodAmountResolver } from "../foodViewForm";
import { mealNameResolver, quickLogResolver } from "../fuelForms";

const options = { fields: {}, shouldUseNativeValidation: false };

async function messages() {
  const results = await Promise.all([
    foodAmountResolver({ amount: "" }, undefined, options),
    mealNameResolver({ name: " " }, undefined, options),
    quickLogResolver(
      { name: "", kcal: "0", protein: "", carbs: "", fat: "" },
      undefined,
      options,
    ),
  ]);
  return results.map((r) => firstMessage(r.errors));
}

describe("fuel form errors", () => {
  afterEach(() => setCurrentLanguage("en"));

  it("follow the language in use at each check", async () => {
    expect(await messages()).toEqual([
      "Enter an amount.",
      "Name the meal.",
      "Enter the calories.",
    ]);

    setCurrentLanguage("de");

    expect(await messages()).toEqual([
      "Gib eine Menge ein.",
      "Gib der Mahlzeit einen Namen.",
      "Gib die Kalorien ein.",
    ]);
  });
});
