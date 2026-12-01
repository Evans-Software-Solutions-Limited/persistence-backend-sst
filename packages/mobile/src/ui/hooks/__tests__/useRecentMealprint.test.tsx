import { act, render, waitFor } from "@testing-library/react-native";
import React from "react";
import { Text } from "react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type {
  MealSuggestResult,
  PlanGenerateResult,
  RecentMealprint,
} from "@/domain/models/mealprint";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useMealSuggest } from "@/ui/hooks/useMealSuggest";
import { usePlanGenerate } from "@/ui/hooks/usePlanGenerate";
import { useRecentMealprint } from "@/ui/hooks/useRecentMealprint";

/** PER-157: the reopen check and the hooks' `restore`. */

function adapters(api: InMemoryApiAdapter): Adapters {
  return {
    api,
    auth: {} as Adapters["auth"],
    storage: new InMemoryStorageAdapter(),
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  };
}

function harness<T>(api: InMemoryApiAdapter, useHook: () => T) {
  const seen: T[] = [];
  function Probe() {
    seen.push(useHook());
    return <Text>probe</Text>;
  }
  const utils = render(
    <AdapterProvider adapters={adapters(api)}>
      <Probe />
    </AdapterProvider>,
  );
  return { ...utils, latest: () => seen[seen.length - 1] as T };
}

const IDEAS: MealSuggestResult = {
  suggestions: [],
  emptyReason: null,
  remaining: { kcal: 900, proteinG: 60, carbsG: 90, fatG: 20 },
  containsUnverified: false,
  partialEnforcementOnly: false,
  labelCheckRequired: true,
};
const DAY: PlanGenerateResult = {
  meals: [],
  emptyReason: null,
  target: null,
  totals: null,
  withinTolerance: true,
  labelCheckRequired: true,
};
const RECENT_MEAL: RecentMealprint = {
  kind: "meal_suggest",
  request: {
    shape: "meal",
    occasion: "on_plan",
    date: "2026-11-30",
    steer: null,
    notWantedMeals: [],
  },
  result: IDEAS,
  cachedAt: "2026-11-30T09:00:00.000Z",
};

describe("useRecentMealprint", () => {
  it("hands the stored result over once, then stops checking", async () => {
    const api = new InMemoryApiAdapter();
    api.recentMealprint.meal_suggest = RECENT_MEAL;
    const onFound = jest.fn();
    const h = harness(api, () =>
      useRecentMealprint("meal_suggest", "2026-11-30", true, onFound),
    );
    expect(h.latest().checking).toBe(true);
    await waitFor(() => expect(h.latest().checking).toBe(false));
    expect(onFound).toHaveBeenCalledTimes(1);
    expect(onFound).toHaveBeenCalledWith(RECENT_MEAL);
    h.rerender(
      <AdapterProvider adapters={adapters(api)}>
        <Text>again</Text>
      </AdapterProvider>,
    );
    expect(api.getRecentMealprintCalls).toEqual([
      { kind: "meal_suggest", date: "2026-11-30" },
    ]);
  });

  it("nothing stored, another kind back, or a failure: nothing handed over", async () => {
    for (const prepare of [
      (_a: InMemoryApiAdapter) => undefined,
      (a: InMemoryApiAdapter) => {
        // A mismatched answer is ignored.
        a.recentMealprint.plan_generate = RECENT_MEAL;
      },
      (a: InMemoryApiAdapter) => {
        a.shouldFail = true;
      },
      (a: InMemoryApiAdapter) => {
        a.getRecentMealprint = () => Promise.reject(new Error("boom"));
      },
    ]) {
      const api = new InMemoryApiAdapter();
      prepare(api);
      const onFound = jest.fn();
      const h = harness(api, () =>
        useRecentMealprint("plan_generate", "2026-11-30", true, onFound),
      );
      await waitFor(() => expect(h.latest().checking).toBe(false));
      expect(onFound).not.toHaveBeenCalled();
      h.unmount();
    }
  });

  it("disabled (offline): doesn't ask and isn't checking", () => {
    const api = new InMemoryApiAdapter();
    const h = harness(api, () =>
      useRecentMealprint("meal_suggest", "2026-11-30", false, jest.fn()),
    );
    expect(h.latest().checking).toBe(false);
    expect(api.getRecentMealprintCalls).toHaveLength(0);
  });

  it("asks again when it comes back online before the first answer", async () => {
    const api = new InMemoryApiAdapter();
    let release: () => void = () => undefined;
    const original = api.getRecentMealprint.bind(api);
    let first = true;
    api.getRecentMealprint = (kind, date) => {
      if (first) {
        first = false;
        return new Promise((resolve) => {
          release = () => resolve(original(kind, date));
        }) as ReturnType<typeof original>;
      }
      return original(kind, date);
    };
    api.recentMealprint.meal_suggest = RECENT_MEAL;
    const onFound = jest.fn();
    let enabled = true;
    function Probe() {
      const r = useRecentMealprint(
        "meal_suggest",
        "2026-11-30",
        enabled,
        onFound,
      );
      return <Text>{r.checking ? "checking" : "done"}</Text>;
    }
    const view = render(
      <AdapterProvider adapters={adapters(api)}>
        <Probe />
      </AdapterProvider>,
    );
    enabled = false;
    view.rerender(
      <AdapterProvider adapters={adapters(api)}>
        <Probe />
      </AdapterProvider>,
    );
    await act(async () => release());
    expect(onFound).not.toHaveBeenCalled();
    enabled = true;
    view.rerender(
      <AdapterProvider adapters={adapters(api)}>
        <Probe />
      </AdapterProvider>,
    );
    await waitFor(() => expect(view.getByText("done")).toBeTruthy());
    expect(onFound).toHaveBeenCalledTimes(1);
  });
});

describe("restore (PER-157)", () => {
  it("useMealSuggest shows a stored result as ready, and retry re-runs its input", async () => {
    const api = new InMemoryApiAdapter();
    api.mealSuggestResult = IDEAS;
    const h = harness(api, () => useMealSuggest());
    const input = { shape: "meal" as const, date: "2026-11-30" };
    act(() => h.latest().restore(input, IDEAS));
    expect(h.latest().stage).toBe("ready");
    expect(h.latest().result).toBe(IDEAS);
    expect(api.suggestMealsCalls).toHaveLength(0);
    await act(async () => h.latest().retry());
    expect(api.suggestMealsCalls).toEqual([input]);
  });

  it("usePlanGenerate shows a stored day as ready; ignored while a call is out", async () => {
    const api = new InMemoryApiAdapter();
    api.planGenerateResult = DAY;
    let release: () => void = () => undefined;
    const original = api.generatePlan.bind(api);
    api.generatePlan = (input) =>
      new Promise((resolve) => {
        release = () => resolve(original(input));
      }) as ReturnType<typeof original>;
    const h = harness(api, () => usePlanGenerate());
    act(() => void h.latest().run({ planDate: "2026-11-30" }));
    act(() => h.latest().restore({ planDate: "2026-11-30" }, DAY));
    expect(h.latest().stage).toBe("generating");
    await act(async () => release());
    await waitFor(() => expect(h.latest().stage).toBe("ready"));
    act(() =>
      h.latest().restore({ planDate: "2026-11-30" }, { ...DAY, meals: [] }),
    );
    expect(h.latest().stage).toBe("ready");
  });

  it("useMealSuggest ignores a restore while a call is out", async () => {
    const api = new InMemoryApiAdapter();
    let release: () => void = () => undefined;
    const original = api.suggestMeals.bind(api);
    api.suggestMeals = (input) =>
      new Promise((resolve) => {
        release = () => resolve(original(input));
      }) as ReturnType<typeof original>;
    const h = harness(api, () => useMealSuggest());
    act(() => void h.latest().run({ shape: "meal", date: "2026-11-30" }));
    act(() =>
      h.latest().restore({ shape: "snack", date: "2026-11-30" }, IDEAS),
    );
    expect(h.latest().stage).toBe("generating");
    await act(async () => release());
  });
});
