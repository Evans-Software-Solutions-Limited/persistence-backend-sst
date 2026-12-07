import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coachApi } from "../api/coachApi";
import { saveSession } from "../api/coachAuth";
import {
  clientCountOf,
  clientsLabel,
  matchesQuery,
  mealKcal,
  mealSummary,
  savedMealLine,
} from "../nutrition/mealPlansLibrary";
import { libraryPlan } from "./mealPlanFixtures";

/** PER-210: the Library → Meal plans helpers and its one read. */

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://auth.test/");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("VITE_CORE_API_URL", "https://api.test/");
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Library → Meal plans helpers (C5a, C1)", () => {
  it("matches names by search text, ignoring case and outer spaces", () => {
    expect(matchesQuery("Lean bulk · Rest day", "")).toBe(true);
    expect(matchesQuery("Lean bulk · Rest day", "   ")).toBe(true);
    expect(matchesQuery("Lean bulk · Rest day", "  REST ")).toBe(true);
    expect(matchesQuery("Lean bulk · Rest day", "cut")).toBe(false);
  });

  it("words the client pill as the C1 board does", () => {
    expect(clientsLabel(0)).toBe("Not sent yet");
    expect(clientsLabel(-1)).toBe("Not sent yet");
    expect(clientsLabel(1)).toBe("With 1 client");
    expect(clientsLabel(3)).toBe("With 3 clients");
  });

  it("reads a plan's count, 0 when the plan isn't listed or nothing came", () => {
    expect(clientCountOf({ a: 2 }, "a")).toBe(2);
    expect(clientCountOf({ a: 2 }, "b")).toBe(0);
    expect(clientCountOf(null, "a")).toBe(0);
  });

  it("summarises a meal's foods and kcal", () => {
    const meal = libraryPlan().meals[0]!;
    expect(mealSummary(meal)).toBe(
      "Porridge oats · Chicken, rice and greens bowl",
    );
    expect(mealSummary({ items: [] })).toBe("");
    expect(mealKcal(meal)).toBe("548 kcal");
  });

  it("counts a saved meal's foods when the API says how many", () => {
    expect(savedMealLine({})).toBe("Saved meal");
    expect(savedMealLine({ itemCount: 1 })).toBe("Saved meal · 1 food");
    expect(savedMealLine({ itemCount: 4 })).toBe("Saved meal · 4 foods");
    expect(savedMealLine({ itemCount: 0 })).toBe("Saved meal · 0 foods");
  });
});

describe("coachApi.libraryPlanList (PER-210)", () => {
  function signedIn() {
    saveSession({
      accessToken: "at",
      refreshToken: "rt",
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      email: "e@x.co",
    });
  }

  it("reads the plans and their client counts in one call", async () => {
    signedIn();
    const fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              plans: [{ id: "p1" }],
              deletedIds: [],
              asOf: "x",
              clientCounts: { p1: 2 },
            },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetch);
    expect(await coachApi.libraryPlanList()).toEqual({
      plans: [{ id: "p1" }],
      clientCounts: { p1: 2 },
    });
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toBe(
      "https://api.test/trainers/me/meal-plans",
    );
  });

  it("an older API without counts leaves them out", async () => {
    signedIn();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: { plans: [] } }), {
            status: 200,
          }),
      ),
    );
    expect(await coachApi.libraryPlanList()).toEqual({
      plans: [],
      clientCounts: undefined,
    });
  });
});
