import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ClientPage } from "../clients/ClientPage";
import { ClientTabsApiContext, type ClientTabsApi } from "../clients/tabs/api";
import {
  clientRuleResolver,
  ruleServerFields,
  sendServerFields,
} from "../lib/ruleForm";
import {
  type EffectiveRule,
  WEEKDAYS,
  dueLabel,
  overrideFrom,
  reminderLabel,
  ruleDetail,
  ruleSummary,
  weekdayName,
} from "../lib/schedule";
import { PlanEditorContainer } from "../nutrition/PlanEditorContainer";
import { RecipeBuilderContainer } from "../nutrition/RecipeBuilder";
import { SavedMealBuilderContainer } from "../nutrition/SavedMealBuilder";
import { TargetsContainer } from "../nutrition/TargetsDialog";
import { FOODS, RECIPES, SAVED_MEALS } from "./mealPlanFixtures";
import { CLIENT_ID, SCHEDULES, fakeApi, renderCoach } from "./helpers";

/**
 * PER-246: the coach web's number fields and reminder labels in German. The
 * pages' own text is converted elsewhere, so fields are found by what they
 * are, not by their labels.
 */

vi.setConfig({ testTimeout: 20_000 });

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
});
const switchTo = (language: "en" | "de") =>
  act(() => setCurrentLanguage(language));

const numbers = () =>
  [
    ...document.querySelectorAll<HTMLInputElement>(
      "input[inputmode=decimal], input[inputmode=numeric]",
    ),
  ].map((i) => i.value);
const type = (index: number, value: string) =>
  fireEvent.change(
    document.querySelectorAll(
      "input[inputmode=decimal], input[inputmode=numeric]",
    )[index]!,
    { target: { value } },
  );
const press = (name: RegExp) =>
  fireEvent.click(
    [...document.querySelectorAll("button")].find((b) =>
      name.test(b.textContent ?? ""),
    )!,
  );
const page = (
  ui: React.ReactElement,
  api = fakeApi(),
  route = "/coach",
  path = route,
) => renderCoach(ui, { route, path, api });

const recipeApi = () =>
  fakeApi({
    recipe: vi.fn().mockResolvedValue({
      ...RECIPES[0]!,
      instructions: null,
      ingredients: [
        {
          id: "i1",
          foodId: "food-salmon",
          customName: null,
          quantity: 1.125,
          unit: "g",
          sortOrder: 0,
          food: FOODS[0],
        },
      ],
    }),
    updateRecipe: vi.fn().mockResolvedValue(RECIPES[0]!),
  });
const recipe = { ...RECIPES[0]!, servings: 1.125 };

describe("number fields in German", () => {
  it.each(["German from the start", "changed to German while open"])(
    "a recipe opens and saves 1.125 unchanged: %s",
    async (when) => {
      const fromStart = when === "German from the start";
      if (fromStart) switchTo("de");
      const api = recipeApi();
      page(
        <RecipeBuilderContainer
          recipe={recipe}
          onSaved={() => {}}
          onClose={() => {}}
        />,
        api,
      );
      await waitFor(() => expect(numbers()).toHaveLength(2));
      if (!fromStart) {
        expect(numbers()).toEqual(["1.125", "1.13"]);
        switchTo("de");
      }
      // Amounts show two decimals; the exact one is kept until it's edited.
      expect(numbers()).toEqual(["1,125", "1,13"]);
      press(/^Save|speichern$/i);
      await waitFor(() => expect(api.updateRecipe).toHaveBeenCalled());
      expect(api.updateRecipe.mock.calls[0]![1]).toMatchObject({
        servings: 1.125,
        ingredients: [{ quantity: 1.125 }],
      });
    },
  );

  it("a saved meal keeps a typed 1.125 when the language changes", async () => {
    const api = fakeApi({
      savedMeal: vi.fn().mockResolvedValue({
        ...SAVED_MEALS[0]!,
        items: [
          {
            id: "i1",
            foodId: "food-salmon",
            recipeId: null,
            servings: 2.5,
            sortOrder: 0,
            food: FOODS[0],
          },
        ],
      }),
      updateSavedMeal: vi.fn().mockResolvedValue(SAVED_MEALS[0]!),
    });
    page(
      <SavedMealBuilderContainer
        meal={SAVED_MEALS[0]!}
        onSaved={() => {}}
        onClose={() => {}}
      />,
      api,
    );
    await waitFor(() => expect(numbers()).toEqual(["2.5"]));
    type(0, "1.125");
    switchTo("de");
    expect(numbers()).toEqual(["1,125"]);
    press(/^Save|speichern$/i);
    await waitFor(() => expect(api.updateSavedMeal).toHaveBeenCalled());
    expect(api.updateSavedMeal.mock.calls[0]![1]).toMatchObject({
      items: [{ servings: 1.125 }],
    });
  });

  it("client targets are read in the language they were typed in", async () => {
    const api = fakeApi({ setClientTarget: vi.fn().mockResolvedValue({}) });
    page(
      <TargetsContainer
        mode="own"
        clientId={CLIENT_ID}
        clientFirst="Sam"
        initial={{ dailyKcal: 2500, proteinG: 180, carbsG: 300, fatG: 70 }}
        onDone={() => {}}
        onClose={() => {}}
      />,
      api,
    );
    type(0, "2,600");
    type(1, "180.125");
    switchTo("de");
    expect(numbers()).toEqual(["2600", "180,125", "300", "70"]);
    press(/^Save|speichern$/i);
    await waitFor(() => expect(api.setClientTarget).toHaveBeenCalled());
    expect(api.setClientTarget.mock.calls[0]![1]).toMatchObject({
      dailyKcal: 2600,
      proteinG: 180.125,
    });
  });

  it("the amount of a food in a plan follows the language", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      page(
        <PlanEditorContainer />,
        fakeApi({ searchFoods: vi.fn().mockResolvedValue(FOODS) }),
        "/coach/library/meal-plans/plan-train/edit",
        "/coach/library/meal-plans/:planId/edit",
      );
      await waitFor(() =>
        expect(
          document.querySelector('button[aria-label^="Add to"]'),
        ).toBeTruthy(),
      );
      fireEvent.click(document.querySelector('button[aria-label^="Add to"]')!);
      fireEvent.change(document.querySelector("[role=dialog] input")!, {
        target: { value: "salmon" },
      });
      await vi.advanceTimersByTimeAsync(350);
      await waitFor(() =>
        expect(
          document.querySelector('button[aria-label^="Choose an amount"]'),
        ).toBeTruthy(),
      );
      fireEvent.click(
        document.querySelector('button[aria-label^="Choose an amount"]')!,
      );
      type(0, "1.125");
      const kcal = "232 kcal";
      expect(document.body.textContent).toContain(kcal);
      switchTo("de");
      expect(numbers()).toEqual(["1,125"]);
      expect(document.body.textContent).toContain(kcal);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the client's habits and measurements", () => {
  const openTab = (tab: "habits" | "body") => {
    const tabs = {
      measurements: vi.fn().mockResolvedValue([]),
      logMeasurement: vi.fn().mockResolvedValue({}),
      bodyTrend: vi.fn().mockResolvedValue([]),
      habitsMonth: vi.fn().mockResolvedValue({
        from: "2026-09-29",
        to: "2026-10-26",
        habits: [],
      }),
      setHabit: vi.fn().mockResolvedValue({}),
      notesTimeline: vi.fn(),
      addNote: vi.fn(),
      sendBrief: vi.fn(),
    };
    page(
      <ClientTabsApiContext.Provider value={tabs as unknown as ClientTabsApi}>
        <ClientPage />
      </ClientTabsApiContext.Provider>,
      fakeApi(),
      `/coach/clients/${CLIENT_ID}/${tab}`,
      "/coach/clients/:clientId/:tab?",
    );
    return tabs;
  };
  const button = async (name: RegExp) => {
    await waitFor(() =>
      expect(
        [...document.querySelectorAll("button")].some((b) =>
          name.test(b.textContent ?? ""),
        ),
      ).toBe(true),
    );
    press(name);
  };
  const save = (selector: string) =>
    fireEvent.submit(document.querySelector(selector)!);

  it.each([
    ["en", "10,000", 10000],
    ["de", "10.000", 10000],
    ["de", "8.500,5", 8500.5],
  ] as const)("in %s, a step target of %s is saved", async (lang, text, n) => {
    const tabs = openTab("habits");
    await button(/^\+ /);
    switchTo(lang);
    expect(numbers()).toEqual(["8000"]);
    type(0, text);
    save("form.habit-add");
    await waitFor(() =>
      expect(tabs.setHabit).toHaveBeenCalledWith(CLIENT_ID, "steps", n),
    );
  });

  it("a weight typed before the language changes is saved as typed", async () => {
    const tabs = openTab("body");
    await button(/^Log weight/);
    type(0, "82.125");
    switchTo("de");
    expect(numbers()).toEqual(["82,125"]);
    save("[role=dialog] form");
    await waitFor(() =>
      expect(tabs.logMeasurement).toHaveBeenCalledWith(CLIENT_ID, {
        weightKg: 82.125,
      }),
    );
  });
});

describe("weekdays and reminders in German", () => {
  const rule: EffectiveRule = {
    trigger: "weekly",
    weekday: 7,
    timeLocal: "09:00",
    dueAfterHours: 27,
    reminders: [{ afterHours: 9 }, { afterHours: 24 }],
  };

  it("names the days Monday first", () => {
    const names = () => WEEKDAYS.map((d) => weekdayName(d, "long"));
    expect(names()[0]).toBe("Monday");
    switchTo("de");
    expect(names()).toEqual([
      "Montag",
      "Dienstag",
      "Mittwoch",
      "Donnerstag",
      "Freitag",
      "Samstag",
      "Sonntag",
    ]);
    expect(weekdayName(2, "short")).toBe("Di");
    expect(weekdayName(3, "abbr")).toBe("Mi");
  });

  it("describes a rule, and sends the same one", () => {
    const schedule = { ...SCHEDULES[0]!, ...rule, weekday: 1 };
    const sent = overrideFrom(schedule, rule);
    switchTo("de");
    expect(ruleSummary(rule)).toBe("Wöchentlich · So 09:00 · 2 Erinnerungen");
    expect(ruleDetail(rule)).toBe(
      "Sonntags 09:00 · fällig Mo 12:00 · 2 Erinnerungen",
    );
    expect(ruleDetail({ ...rule, trigger: "daily", weekday: null })).toContain(
      "Täglich 09:00 · fällig 12:00",
    );
    expect(ruleSummary({ ...rule, reminders: [{ afterHours: 9 }] })).toContain(
      "1 Erinnerung",
    );
    expect(dueLabel(rule)).toBe("Mo 12:00");
    expect(reminderLabel(rule, 9)).toBe("Sonntag 18:00");
    expect(overrideFrom(schedule, rule)).toEqual(sent);
    expect(sent).toEqual({ weekday: 7 });
  });

  it("checks a rule in the language in use then", async () => {
    const errors = async () =>
      (
        await clientRuleResolver(
          { ...rule, weekday: null, timeLocal: "9", dueAfterHours: 0 },
          undefined,
          { fields: {}, shouldUseNativeValidation: false },
        )
      ).errors;
    expect((await errors()).timeLocal?.message).toBe(
      "Choose a time to send it.",
    );
    switchTo("de");
    expect(await errors()).toMatchObject({
      weekday: { message: "Wähle einen Tag für den Versand." },
      timeLocal: { message: "Wähle eine Uhrzeit für den Versand." },
      dueAfterHours: { message: "Wähle, wann es fällig ist." },
    });
    expect(ruleServerFields().reminders).toMatchObject({
      message: "Prüfe die Erinnerungen.",
    });
    expect(sendServerFields().clientIds).toMatchObject({
      message: "Füge mindestens einen Kunden hinzu.",
    });
  });
});
