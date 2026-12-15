import { act, render } from "@testing-library/react-native";
import React from "react";
import { Text } from "react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { usePlanGenerate } from "@/ui/hooks/usePlanGenerate";
import { usePlanSwap } from "@/ui/hooks/usePlanSwap";
import { usePlanAccept } from "@/ui/hooks/usePlanAccept";
import type {
  MealPlan,
  PlanAcceptInput,
  PlanGenerateResult,
} from "@/domain/models/mealprint";

/** Same harness shape as `useMealprintHooks.test.tsx` — no react-query needed
 * for these hooks (none of them use `useCachedResource`). */
function makeAdapters(
  api: InMemoryApiAdapter,
  storage = new InMemoryStorageAdapter(),
): Adapters {
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: "user-1",
    email: "u@example.com",
    expiresAt: Date.now() + 60_000,
  };
  return {
    api,
    auth: {
      getSession: jest.fn(async () => ({ ok: true, value: session })),
      onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
        cb(session);
        return () => {};
      }),
      getAccessToken: jest.fn(async () => "t"),
    } as unknown as Adapters["auth"],
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  };
}

function harness<T>(
  api: InMemoryApiAdapter,
  useHook: () => T,
  storage = new InMemoryStorageAdapter(),
) {
  const seen: T[] = [];
  function Probe() {
    seen.push(useHook());
    return <Text>probe</Text>;
  }
  const utils = render(
    <AdapterProvider adapters={makeAdapters(api, storage)}>
      <Probe />
    </AdapterProvider>,
  );
  return { ...utils, storage, latest: () => seen[seen.length - 1] as T };
}

function planGenerateResult(
  over: Partial<PlanGenerateResult> = {},
): PlanGenerateResult {
  return {
    meals: [
      {
        name: "Chicken & rice bowl",
        reason: "protein",
        logSlot: "dinner",
        items: [
          {
            candidateId: "food-1",
            kind: "food",
            servings: 1,
            name: "Chicken",
            kcal: 600,
            proteinG: 45,
            carbsG: 60,
            fatG: 15,
          },
        ],
        kcal: 600,
        proteinG: 45,
        carbsG: 60,
        fatG: 15,
        containsUnverified: false,
        flaggedUnsafe: false,
      },
    ],
    emptyReason: null,
    target: { kcal: 2200, proteinG: 160, carbsG: 220, fatG: 70 },
    totals: { kcal: 600, proteinG: 45, carbsG: 60, fatG: 15 },
    withinTolerance: false,
    labelCheckRequired: true,
    ...over,
  };
}

function acceptInput(over: Partial<PlanAcceptInput> = {}): PlanAcceptInput {
  return {
    planDate: "2026-08-05",
    mealsPerDay: 4,
    meals: [
      {
        label: "Chicken & rice bowl",
        logSlot: "dinner",
        items: [{ foodId: "food-1", servings: 1 }],
      },
    ],
    ...over,
  };
}

describe("usePlanGenerate", () => {
  it("moves idle → generating → ready with the result", async () => {
    const api = new InMemoryApiAdapter();
    api.planGenerateResult = planGenerateResult();
    const { latest } = harness(api, usePlanGenerate);
    expect(latest().stage).toBe("idle");
    await act(async () => {
      await latest().run({ planDate: "2026-08-05" });
    });
    expect(latest().stage).toBe("ready");
    expect(latest().result?.meals).toHaveLength(1);
  });

  it("classifies 402 as an entitlement denial, 429 as non-retryable", async () => {
    const api = new InMemoryApiAdapter();
    api.nextPlanGenerateError = { status: 402, message: "denied" };
    const { latest } = harness(api, usePlanGenerate);
    await act(async () => {
      await latest().run({ planDate: "2026-08-05" });
    });
    expect(latest().failure?.entitlementDenied).toBe(true);

    api.nextPlanGenerateError = { status: 429, message: "ai_daily_limit" };
    const { latest: latest2 } = harness(api, usePlanGenerate);
    await act(async () => {
      await latest2().run({ planDate: "2026-08-05" });
    });
    expect(latest2().failure?.retryable).toBe(false);
    expect(latest2().failure?.message).toMatch(/reset tomorrow/i);
  });

  it("retry re-sends the last input", async () => {
    const api = new InMemoryApiAdapter();
    api.planGenerateResult = planGenerateResult();
    const { latest } = harness(api, usePlanGenerate);
    await act(async () => {
      await latest().run({ planDate: "2026-08-05", steer: "high protein" });
    });
    await act(async () => {
      await latest().retry();
    });
    expect(api.generatePlanCalls).toHaveLength(2);
    expect(api.generatePlanCalls[1]).toEqual({
      planDate: "2026-08-05",
      steer: "high protein",
    });
  });

  it("reset clears the result and returns to idle", async () => {
    const api = new InMemoryApiAdapter();
    api.planGenerateResult = planGenerateResult();
    const { latest } = harness(api, usePlanGenerate);
    await act(async () => {
      await latest().run({ planDate: "2026-08-05" });
    });
    act(() => latest().reset());
    expect(latest().stage).toBe("idle");
    expect(latest().result).toBeNull();
  });

  it("classifies 422 as retryable and 503 as retryable-but-not-a-prompt-problem", async () => {
    const api = new InMemoryApiAdapter();
    api.nextPlanGenerateError = { status: 422, message: "ai_unreadable" };
    const { latest } = harness(api, usePlanGenerate);
    await act(async () => {
      await latest().run({ planDate: "2026-08-05" });
    });
    expect(latest().failure?.retryable).toBe(true);

    api.nextPlanGenerateError = { status: 503, message: "ai_unavailable" };
    const { latest: latest2 } = harness(api, usePlanGenerate);
    await act(async () => {
      await latest2().run({ planDate: "2026-08-05" });
    });
    expect(latest2().failure?.retryable).toBe(true);
    expect(latest2().failure?.message).not.toMatch(/rephras/i);
  });

  it("falls back to a transport message for an unrecognised status", async () => {
    const api = new InMemoryApiAdapter();
    api.nextPlanGenerateError = { status: 500, message: "server" };
    const { latest } = harness(api, usePlanGenerate);
    await act(async () => {
      await latest().run({ planDate: "2026-08-05" });
    });
    expect(latest().failure?.message).toMatch(/connection/i);
  });

  it("rejects a concurrent run rather than billing two inferences", async () => {
    const api = new InMemoryApiAdapter();
    let resolve!: (
      r: Awaited<ReturnType<InMemoryApiAdapter["generatePlan"]>>,
    ) => void;
    const spy = jest
      .spyOn(api, "generatePlan")
      .mockReturnValue(new Promise((r) => (resolve = r)));
    const { latest } = harness(api, usePlanGenerate);
    act(() => {
      void latest().run({ planDate: "2026-08-05" });
    });
    act(() => {
      void latest().run({ planDate: "2026-08-05" });
    });
    expect(spy).toHaveBeenCalledTimes(1);
    resolve({ ok: true, value: planGenerateResult() });
    await act(async () => {
      await Promise.resolve();
    });
  });

  it("retry() is a no-op when there has not been a prior run", async () => {
    const api = new InMemoryApiAdapter();
    const spy = jest.spyOn(api, "generatePlan");
    const { latest } = harness(api, usePlanGenerate);
    await act(async () => {
      await latest().retry();
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it("reset while a request is still in flight keeps the generating stage and the last input", async () => {
    const api = new InMemoryApiAdapter();
    let resolve!: (
      r: Awaited<ReturnType<InMemoryApiAdapter["generatePlan"]>>,
    ) => void;
    const spy = jest
      .spyOn(api, "generatePlan")
      .mockReturnValue(new Promise((r) => (resolve = r)));
    const { latest } = harness(api, usePlanGenerate);
    let runPromise!: Promise<void>;
    act(() => {
      runPromise = latest().run({ planDate: "2026-08-05" });
    });
    expect(latest().stage).toBe("generating");

    act(() => latest().reset());
    // Must NOT drop to idle — a live Generate button here would silently
    // no-op while the abandoned request is still out.
    expect(latest().stage).toBe("generating");

    resolve({ ok: true, value: planGenerateResult() });
    await act(async () => {
      await runPromise;
    });

    // The retry still has an input to work from.
    spy.mockRestore();
    await act(async () => {
      await latest().retry();
    });
    expect(api.generatePlanCalls.length).toBeGreaterThanOrEqual(1);
  });
});

describe("usePlanSwap", () => {
  const input = {
    dayTarget: { kcal: 2200, proteinG: 160, carbsG: 220, fatG: 70 },
    heldTotals: { kcal: 1600, proteinG: 115, carbsG: 160, fatG: 55 },
    logSlot: "dinner" as const,
    mealsPerDay: 4,
  };

  it("resolves with the swapped meal", async () => {
    const api = new InMemoryApiAdapter();
    api.planSwapResult = {
      meal: {
        name: "Salmon & greens",
        reason: "omega-3",
        logSlot: "dinner",
        items: [
          {
            candidateId: "food-2",
            kind: "food",
            servings: 1,
            name: "Salmon",
            kcal: 500,
            proteinG: 40,
            carbsG: 20,
            fatG: 20,
          },
        ],
        kcal: 500,
        proteinG: 40,
        carbsG: 20,
        fatG: 20,
        containsUnverified: false,
      },
      emptyReason: null,
      labelCheckRequired: true,
    };
    const { latest } = harness(api, usePlanSwap);
    await act(async () => {
      await latest().run(input);
    });
    expect(latest().stage).toBe("ready");
    expect(latest().result?.meal?.name).toBe("Salmon & greens");
  });

  it("classifies 429 as the swap ceiling", async () => {
    const api = new InMemoryApiAdapter();
    api.nextPlanSwapError = { status: 429, message: "ai_daily_limit" };
    const { latest } = harness(api, usePlanSwap);
    await act(async () => {
      await latest().run(input);
    });
    expect(latest().failure?.message).toMatch(/reset tomorrow/i);
    expect(latest().failure?.retryable).toBe(false);
  });

  it("classifies 402 as an entitlement denial", async () => {
    const api = new InMemoryApiAdapter();
    api.nextPlanSwapError = { status: 402, message: "denied" };
    const { latest } = harness(api, usePlanSwap);
    await act(async () => {
      await latest().run(input);
    });
    expect(latest().failure?.entitlementDenied).toBe(true);
    expect(latest().failure?.retryable).toBe(false);
  });

  it("classifies 422 and 503 as retryable, and falls back for anything else", async () => {
    const api = new InMemoryApiAdapter();
    api.nextPlanSwapError = { status: 422, message: "ai_unreadable" };
    const { latest } = harness(api, usePlanSwap);
    await act(async () => {
      await latest().run(input);
    });
    expect(latest().failure?.retryable).toBe(true);

    api.nextPlanSwapError = { status: 503, message: "ai_unavailable" };
    const { latest: latest2 } = harness(api, usePlanSwap);
    await act(async () => {
      await latest2().run(input);
    });
    expect(latest2().failure?.retryable).toBe(true);

    api.nextPlanSwapError = { status: 500, message: "server" };
    const { latest: latest3 } = harness(api, usePlanSwap);
    await act(async () => {
      await latest3().run(input);
    });
    expect(latest3().failure?.message).toMatch(/connection/i);
  });

  it("a second run() while one is in flight is rejected, and reset() while in flight is a no-op", async () => {
    const api = new InMemoryApiAdapter();
    let resolve!: (
      r: Awaited<ReturnType<InMemoryApiAdapter["swapPlanMeal"]>>,
    ) => void;
    const spy = jest
      .spyOn(api, "swapPlanMeal")
      .mockReturnValue(new Promise((r) => (resolve = r)));
    const { latest } = harness(api, usePlanSwap);
    act(() => {
      void latest().run(input);
    });
    expect(latest().stage).toBe("swapping");

    act(() => void latest().run(input));
    // The guard rejected the second call synchronously — the spy was only
    // ever invoked once.
    expect(spy).toHaveBeenCalledTimes(1);

    act(() => latest().reset());
    expect(latest().stage).toBe("swapping");

    resolve({
      ok: true,
      value: {
        meal: null,
        emptyReason: "no_candidates",
        labelCheckRequired: true,
      },
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(latest().result?.meal).toBeNull();
  });
});

describe("usePlanSwap cancel (15 Dec)", () => {
  const input = {
    dayTarget: { kcal: 2200, proteinG: 160, carbsG: 220, fatG: 70 },
    heldTotals: { kcal: 1600, proteinG: 115, carbsG: 160, fatG: 55 },
    logSlot: "dinner" as const,
    mealsPerDay: 4,
  };
  type SwapResponse = Awaited<ReturnType<InMemoryApiAdapter["swapPlanMeal"]>>;

  it("goes idle at once, frees run() for a new call, and ignores the dropped answer", async () => {
    const api = new InMemoryApiAdapter();
    let resolveOld!: (r: SwapResponse) => void;
    let resolveNew!: (r: SwapResponse) => void;
    const spy = jest
      .spyOn(api, "swapPlanMeal")
      .mockReturnValueOnce(new Promise((r) => (resolveOld = r)))
      .mockReturnValueOnce(new Promise((r) => (resolveNew = r)));
    const { latest } = harness(api, usePlanSwap);
    act(() => void latest().run(input));
    expect(latest().stage).toBe("swapping");

    act(() => latest().cancel());
    expect(latest().stage).toBe("idle");

    act(() => void latest().run(input));
    expect(spy).toHaveBeenCalledTimes(2);
    expect(latest().stage).toBe("swapping");

    // The dropped call lands (even as an error): nothing changes.
    await act(async () => {
      resolveOld({
        ok: false,
        error: { kind: "api", code: "server", message: "x", status: 500 },
      } as SwapResponse);
      await Promise.resolve();
    });
    expect(latest().stage).toBe("swapping");
    expect(latest().failure).toBeNull();
    // The dropped call didn't free the guard the live call holds.
    act(() => void latest().run(input));
    expect(spy).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveNew({
        ok: true,
        value: {
          meal: null,
          emptyReason: "no_candidates",
          labelCheckRequired: true,
        },
      });
      await Promise.resolve();
    });
    expect(latest().stage).toBe("ready");
  });
});

describe("usePlanAccept", () => {
  it("accepts and writes the plan through to the cache", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const { latest } = harness(api, usePlanAccept, storage);
    let plan: MealPlan | null = null;
    await act(async () => {
      plan = await latest().accept(acceptInput());
    });
    expect(plan).not.toBeNull();
    expect(storage.getCachedActiveMealPlan("user-1", "2026-08-05")).toEqual(
      plan,
    );
  });

  it("surfaces the plan error code on an unresolvable_items 400", async () => {
    const api = new InMemoryApiAdapter();
    api.nextAcceptPlanError = {
      kind: "api",
      code: "server",
      message: "unresolvable_items",
      status: 400,
      planErrorCode: "unresolvable_items",
      unresolvableItems: ["food:stale-id"],
    };
    const { latest } = harness(api, usePlanAccept);
    let plan: MealPlan | null = null;
    await act(async () => {
      plan = await latest().accept(acceptInput());
    });
    expect(plan).toBeNull();
    expect(latest().failure?.code).toBe("unresolvable_items");
    expect(latest().failure?.unresolvableItems).toEqual(["food:stale-id"]);
  });

  it("surfaces active_plan_exists with the conflicting date", async () => {
    const api = new InMemoryApiAdapter();
    api.nextAcceptPlanError = {
      kind: "api",
      code: "server",
      message: "active_plan_exists",
      status: 409,
      planErrorCode: "active_plan_exists",
      activePlanDate: "2026-08-05",
    };
    const { latest } = harness(api, usePlanAccept);
    await act(async () => {
      await latest().accept(acceptInput());
    });
    expect(latest().failure?.code).toBe("active_plan_exists");
    expect(latest().failure?.activePlanDate).toBe("2026-08-05");
  });

  it("reset clears the failure", async () => {
    const api = new InMemoryApiAdapter();
    api.nextAcceptPlanError = {
      kind: "api",
      code: "server",
      message: "no_targets",
      status: 400,
      planErrorCode: "no_targets",
    };
    const { latest } = harness(api, usePlanAccept);
    await act(async () => {
      await latest().accept(acceptInput());
    });
    expect(latest().failure).not.toBeNull();
    act(() => latest().reset());
    expect(latest().failure).toBeNull();
  });
});
