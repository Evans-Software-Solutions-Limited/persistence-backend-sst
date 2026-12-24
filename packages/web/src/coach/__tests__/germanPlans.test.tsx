import { act, cleanup, screen } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  assignmentStatus,
  emptyPlanValues,
  kcalText,
  planSubline,
  recipeItem,
  recipeSubline,
  servingText,
} from "../lib/mealPlans";
import { noteResolver, planNameMessage } from "../lib/planForm";
import { kcalMessage } from "../lib/planTargetsForm";
import { PlanEditorContainer } from "../nutrition/PlanEditorContainer";
import { libraryPlan, RECIPES } from "./mealPlanFixtures";
import { fakeApi, renderCoach } from "./helpers";

/** PER-246: the coach web's meal plan screens in German. */

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
});

const german = () => setCurrentLanguage("de");

describe("meal plans in German", () => {
  it("writes numbers, plurals and portions the German way", () => {
    const plan = libraryPlan();
    german();
    expect(kcalText(2476.4)).toBe("2.476");
    expect(planSubline({ ...plan, meals: [plan.meals[0]!] })).toBe(
      "1 Mahlzeit · 186E 294K 63F",
    );
    expect(recipeSubline({ ...RECIPES[0]!, servings: 1.5 })).toBe(
      "Rezept · 1,5 Portionen",
    );
    const item = recipeItem(RECIPES[0]!);
    expect(servingText({ ...item, servings: 1.25 })).toBe("1 Portion × 1,25");
  });

  it("says how long ago a plan was sent", () => {
    german();
    expect(
      assignmentStatus(
        {
          status: "sent",
          usedDays: 0,
          sentAt: "2026-12-07T09:00:00",
          openedAt: null,
        },
        "Sam",
        new Date("2026-12-09T09:00:00"),
      ).text,
    ).toBe("Vor 2 Tagen gesendet · nicht geöffnet");
  });

  it("keeps the saved default meal name in English", () => {
    german();
    expect(emptyPlanValues().meals[0]!.name).toBe("Meal 1");
  });

  it("gives form messages in the language in use then", async () => {
    const note = async () =>
      (
        await noteResolver({ note: "x".repeat(501) }, undefined, {
          fields: {},
          shouldUseNativeValidation: false,
        })
      ).errors.note?.message;
    expect(await note()).toBe("Keep the note under 500 characters.");
    expect(kcalMessage()).toBe("Enter calories from 0 to 20,000.");
    german();
    expect(await note()).toBe(
      "Die Notiz darf höchstens 500 Zeichen lang sein.",
    );
    expect(kcalMessage()).toBe("Gib Kalorien von 0 bis 20.000 ein.");
    expect(planNameMessage()).toBe(
      "Gib dem Plan einen Namen mit höchstens 80 Zeichen.",
    );
  });

  it("changes the open editor when the language changes", async () => {
    renderCoach(<PlanEditorContainer />, {
      route: "/coach/library/meal-plans/plan-train/edit",
      path: "/coach/library/meal-plans/:planId/edit",
      api: fakeApi(),
    });
    await screen.findByRole("heading", { name: "Edit meal plan" });
    act(() => german());
    expect(
      screen.getByRole("heading", { name: "Ernährungsplan bearbeiten" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Plan speichern" })).toBeTruthy();
    expect(screen.getByLabelText("Name des Plans")).toBeTruthy();
    expect(document.body.textContent).toContain("2.498");
  });
});
