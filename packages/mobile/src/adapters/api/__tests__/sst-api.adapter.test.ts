/**
 * Targeted SST adapter tests — currently focused on the dashboard
 * client-side timeout behaviour added in M1 fix-forward. The legacy SST
 * adapter is otherwise exercised via integration paths (HomeContainer,
 * ExerciseListContainer, etc.); these tests cover branches that need a
 * direct fetch() seam.
 *
 * Spec: specs/06-progress-goals/requirements.md STORY-005 AC 5.9
 */

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { apiUrl: "http://test.local" } } },
}));

// eslint-disable-next-line import/first
import {
  DASHBOARD_REQUEST_TIMEOUT_MS,
  ONBOARDING_REQUEST_TIMEOUT_MS,
  SSTApiAdapter,
} from "@/adapters/api/sst-api.adapter";
// eslint-disable-next-line import/first
import type { OnboardingUpdateInput } from "@/domain/models/onboarding";
// eslint-disable-next-line import/first
import { ok } from "@/shared/errors";
// eslint-disable-next-line import/first
import { setCurrentLanguage } from "@persistence/i18n";

type FetchImpl = (input: any, init?: any) => Promise<Response>;

const globalScope = globalThis as unknown as { fetch: FetchImpl };
const originalFetch = globalScope.fetch;

afterEach(() => {
  globalScope.fetch = originalFetch;
  jest.useRealTimers();
});

describe("SSTApiAdapter onboarding", () => {
  it("says which added pages it has, reading and saving (PER-242)", async () => {
    // Without this the server hides them, and answers a save from the health
    // page with the page after it.
    const urls: string[] = [];
    installFetchMock(async (input, init) => {
      urls.push(`${init?.method ?? "GET"} ${String(input)}`);
      return new Response(JSON.stringify({ data: null }), {
        headers: { "Content-Type": "application/json" },
      });
    });
    const adapter = new SSTApiAdapter();
    await adapter.getOnboarding();
    await adapter.updateOnboarding({} as OnboardingUpdateInput);
    const path = "http://test.local/users/me/onboarding?pages=language,health";
    expect(urls).toEqual([`GET ${path}`, `PUT ${path}`]);
  });
});

describe("SSTApiAdapter API Gateway error mapping", () => {
  it("preserves the gateway message when React Native provides no status text", async () => {
    installFetchMock(
      async () =>
        new Response(JSON.stringify({ message: "Internal Server Error" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        }),
    );

    const result = await new SSTApiAdapter().getOnboarding();

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatchObject({
      code: "server",
      status: 500,
      message: "Internal Server Error",
    });
  });

  it("counts a hanging token read against the caller's timeout, not on top of it", async () => {
    // The abort controller is armed BEFORE the token is awaited. Allocating it
    // afterwards left the token wait outside the budget and simply added to
    // it, so a caller asking for 10s could wait 10s plus the whole token
    // bound — and the guard this endpoint opted into never started its timer.
    jest.useFakeTimers();
    const fetchMock = installFetchMock(() => {
      throw new Error("fetch must never be reached without a token");
    });
    const adapter = new SSTApiAdapter();
    adapter.setTokenProvider(() => new Promise<string>(() => {}));

    const promise = adapter.getOnboarding();
    await jest.advanceTimersByTimeAsync(ONBOARDING_REQUEST_TIMEOUT_MS + 100);
    const result = await promise;

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatchObject({
      code: "timeout",
      message: `Request timed out after ${ONBOARDING_REQUEST_TIMEOUT_MS}ms`,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("times out a stalled onboarding bootstrap so AuthGate can offer Retry", async () => {
    jest.useFakeTimers();
    installFetchMock((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("Aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    });

    const promise = new SSTApiAdapter().getOnboarding();
    jest.advanceTimersByTime(ONBOARDING_REQUEST_TIMEOUT_MS + 100);
    const result = await promise;

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatchObject({
      code: "timeout",
      message: `Request timed out after ${ONBOARDING_REQUEST_TIMEOUT_MS}ms`,
    });
  });
});

function installFetchMock(impl: FetchImpl): jest.Mock {
  const mock = jest.fn(impl);
  globalScope.fetch = mock as unknown as FetchImpl;
  return mock;
}

describe("SSTApiAdapter.getDashboard timeout", () => {
  it("exposes a 10-second default timeout constant", () => {
    expect(DASHBOARD_REQUEST_TIMEOUT_MS).toBe(10_000);
  });

  it("returns an api/timeout error when the fetch is aborted", async () => {
    jest.useFakeTimers();
    installFetchMock((_url, init) => {
      // Hang until the AbortController fires; reject with a real
      // AbortError so the adapter's error mapping runs end-to-end.
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    });

    const adapter = new SSTApiAdapter();
    const promise = adapter.getDashboard();
    // Fast-forward past the 10s timeout. With real timers the test
    // would have to wait the full 10s; with fake timers we do it in
    // a microsecond.
    jest.advanceTimersByTime(DASHBOARD_REQUEST_TIMEOUT_MS + 100);

    const result = await promise;
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("api");
    expect(result.error.code).toBe("timeout");
    expect(result.error.message).toContain(
      String(DASHBOARD_REQUEST_TIMEOUT_MS),
    );
  });

  it("returns the payload when the fetch settles inside the timeout window", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({ data: { profile: { firstName: "Alex" } } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getDashboard();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(
      (result.value as { profile: { firstName: string } }).profile.firstName,
    ).toBe("Alex");
  });
});

/**
 * `requestPlan`'s `planErrorCode` extraction only fires for strings in
 * `MEAL_PLAN_ERROR_CODES` (`isMealPlanErrorCode`) — an unrecognised wire
 * string is dropped, leaving the caller with nothing to branch on but the
 * raw string as `message`. `meal_not_found`/`meal_already_logged` are the
 * replace route's own codes (spec-26 Phase 2 fix): without them registered,
 * `PlanTodayContainer`'s code-based message mapping can never fire for a 404
 * or 409 replace failure, and the raw wire string leaks as copy instead.
 */
describe("SSTApiAdapter.replacePlanMeal plan error codes", () => {
  it("surfaces meal_not_found as a recognised planErrorCode on a 404", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ error: "meal_not_found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.replacePlanMeal("plan-1", "meal-1", {
      label: "x",
      logSlot: "dinner",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.planErrorCode).toBe("meal_not_found");
  });

  it("surfaces meal_already_logged as a recognised planErrorCode on a 409", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ error: "meal_already_logged" }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.replacePlanMeal("plan-1", "meal-1", {
      label: "x",
      logSlot: "dinner",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.planErrorCode).toBe("meal_already_logged");
  });

  it("maps non-abort errors to api/network — preserving the existing behaviour for genuine network failures", async () => {
    installFetchMock(async () => {
      throw new Error("DNS lookup failed");
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getDashboard();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("api");
    expect(result.error.code).toBe("network");
  });
});

describe("SSTApiAdapter.deleteAccount / restoreAccount (Cluster 2b soft-delete)", () => {
  it("deleteAccount unwraps the { softDeleted, purgeAfter } envelope from DELETE /account", async () => {
    const fetchMock = installFetchMock(async (url) => {
      expect(String(url)).toContain("/account");
      return new Response(
        JSON.stringify({
          data: { softDeleted: true, purgeAfter: "2026-08-12T00:00:00.000Z" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.deleteAccount();

    expect(fetchMock.mock.calls[0][1]?.method).toBe("DELETE");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({
      softDeleted: true,
      purgeAfter: "2026-08-12T00:00:00.000Z",
    });
  });

  it("deleteAccount surfaces a transport failure as an api error", async () => {
    installFetchMock(async () => {
      throw new Error("offline");
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.deleteAccount();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("api");
    expect(result.error.code).toBe("network");
  });

  it("restoreAccount POSTs to /account/restore and unwraps { restored: true }", async () => {
    const fetchMock = installFetchMock(async (url) => {
      expect(String(url)).toContain("/account/restore");
      return new Response(JSON.stringify({ data: { restored: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.restoreAccount();

    expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({ restored: true });
  });

  it("restoreAccount surfaces a 409 (not soft-deleted) as an api error with status 409", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({ error: "Account is not scheduled for deletion" }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.restoreAccount();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("api");
    expect(result.error.status).toBe(409);
  });
});

describe("SSTApiAdapter.getWorkouts envelope (M2)", () => {
  it("unwraps the double-envelope { data, meta } including pagination + quota for type=mine", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: "wo-1",
              name: "Push",
              description: null,
              createdBy: "user-1",
              visibility: "private",
              estimatedDurationMinutes: 45,
              exercises: [],
              createdAt: "2026-04-28T00:00:00Z",
              updatedAt: "2026-04-28T00:00:00Z",
            },
          ],
          meta: {
            pagination: { limit: 20, offset: 0, total: 1 },
            quota: { used: 1, limit: 50 },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getWorkouts({ type: "mine" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.workouts).toHaveLength(1);
    expect(result.value.workouts[0].name).toBe("Push");
    expect(result.value.total).toBe(1);
    expect(result.value.quota).toEqual({ used: 1, limit: 50 });
  });

  it("returns quota=null when the meta envelope omits it (type=default / assigned)", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: [],
          meta: { pagination: { limit: 20, offset: 0, total: 0 } },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getWorkouts({ type: "default" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.workouts).toEqual([]);
    expect(result.value.quota).toBeNull();
  });

  it("propagates HTTP 401 as api/unauthorized", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ error: "unauth" }), { status: 401 });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getWorkouts();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("unauthorized");
  });

  it("forwards type / limit / offset as query params", async () => {
    const fetchMock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: [],
          meta: { pagination: { limit: 5, offset: 10, total: 0 } },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    await adapter.getWorkouts({ type: "assigned", limit: 5, offset: 10 });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("type=assigned");
    expect(url).toContain("limit=5");
    expect(url).toContain("offset=10");
  });

  it("sends ownerLibraryOnly=true only when the flag is set (opt-in)", async () => {
    const fetchMock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: [],
          meta: { pagination: { limit: 20, offset: 0, total: 0 } },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    await adapter.getWorkouts({ type: "mine", ownerLibraryOnly: true });
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "ownerLibraryOnly=true",
    );

    fetchMock.mockClear();
    await adapter.getWorkouts({ type: "mine" });
    expect(String(fetchMock.mock.calls[0][0])).not.toContain(
      "ownerLibraryOnly",
    );

    fetchMock.mockClear();
    await adapter.getWorkouts({ type: "mine", ownerLibraryOnly: false });
    expect(String(fetchMock.mock.calls[0][0])).not.toContain(
      "ownerLibraryOnly",
    );
  });
});

describe("SSTApiAdapter.getWorkoutHistory", () => {
  it("GETs /workouts/:id/history and unwraps the envelope", async () => {
    const fetchMock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            completedCount: 4,
            lastCompletedAt: "2026-07-01T00:00:00Z",
            avgDurationSeconds: 2400,
            lastSession: {
              completedAt: "2026-07-01T00:00:00Z",
              totalVolumeKg: 5000,
              durationSeconds: 2500,
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getWorkoutHistory("wo-1");
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/workouts/wo-1/history",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.completedCount).toBe(4);
    expect(result.value.lastSession?.totalVolumeKg).toBe(5000);
  });

  it("propagates a 404 as api not_found", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ error: "nope" }), { status: 404 });
    });
    const adapter = new SSTApiAdapter();
    const result = await adapter.getWorkoutHistory("missing");
    expect(result.ok).toBe(false);
  });
});

describe("SSTApiAdapter.searchExercises", () => {
  it("hits /exercises/search with the q param and unwraps the double-envelope page", async () => {
    const fetchMock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            data: [
              {
                id: "ex-1",
                name: "Bench Press",
                description: null,
                instructions: null,
                category: "strength",
                difficulty_level: "intermediate",
                primary_muscles: [],
                secondary_muscles: [],
                equipment_required: [],
                accessibility_requirements: [],
                accessibility_modifications: null,
                video_url: null,
                thumbnail_url: null,
                created_by: null,
                is_public: true,
                created_at: "2026-01-01T00:00:00Z",
                updated_at: "2026-01-01T00:00:00Z",
              },
            ],
            meta: { total: 1, offset: 0, limit: 20 },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.searchExercises("bench");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/exercises/search");
    expect(url).toContain("q=bench");
    expect(result.value.data).toHaveLength(1);
    expect(result.value.data[0].name).toBe("Bench Press");
    expect(result.value.hasMore).toBe(false);
  });

  it("forwards limit + offset as query params when provided", async () => {
    const fetchMock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: { data: [], meta: { total: 50, offset: 20, limit: 10 } },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.searchExercises("press", undefined, 20, 10);
    expect(result.ok).toBe(true);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("q=press");
    expect(url).toContain("offset=20");
    expect(url).toContain("limit=10");
    if (!result.ok) return;
    // total=50, offset=20 + 0 returned < 50 → hasMore=true
    expect(result.value.hasMore).toBe(true);
  });

  it("forwards category / equipment / muscles / difficulty / created_by filter axes", async () => {
    const fetchMock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: { data: [], meta: { total: 0, offset: 0, limit: 20 } },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    await adapter.searchExercises("press", {
      category: "cardio",
      difficulties: ["beginner"],
      muscleGroups: ["a1b2c3d4-e5f6-7890-abcd-ef1234567890"],
      equipment: ["c1b2c3d4-e5f6-7890-abcd-ef1234567890"],
      createdBy: "system",
    });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("q=press");
    expect(url).toContain("category=cardio");
    expect(url).toContain("difficulty_level=beginner");
    expect(url).toContain(
      "targeted_muscles_any=a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    );
    expect(url).toContain("equipment_any=c1b2c3d4-e5f6-7890-abcd-ef1234567890");
    expect(url).toContain("created_by=system");
  });

  it("propagates HTTP 400 (q too short) as api error", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({ error: "q must be at least 2 characters after trim" }),
        { status: 400 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.searchExercises("a");
    expect(result.ok).toBe(false);
  });
});

describe("SSTApiAdapter.getExercisePerformanceSummary", () => {
  describe("getExerciseHistory", () => {
    const answer = (body: unknown, status = 200) =>
      jest.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const PAGE = {
      overview: null,
      workouts: [],
      nextCursor: null,
      addedLater: 1,
    };

    it("reads the first page, then the page after a cursor", async () => {
      const fetchMock = answer({ data: PAGE });
      const result = await new SSTApiAdapter().getExerciseHistory("bench-1");
      expect(result).toEqual(ok(PAGE));
      const first = new URL(fetchMock.mock.calls[0][0] as string);
      expect(first.pathname).toMatch(/\/exercises\/bench-1\/history$/);
      expect(first.searchParams.has("cursor")).toBe(false);

      answer({ data: PAGE });
      await new SSTApiAdapter().getExerciseHistory("bench-1", "2026_x");
      const next = new URL(fetchMock.mock.calls.at(-1)![0] as string);
      expect(next.searchParams.get("cursor")).toBe("2026_x");
    });

    it("fails, and never throws, on a server without the route", async () => {
      answer({ message: "NOT_FOUND" }, 404);
      const missing = await new SSTApiAdapter().getExerciseHistory("bench-1");
      expect(missing.ok).toBe(false);
      answer({ data: { something: "else" } });
      const other = await new SSTApiAdapter().getExerciseHistory("bench-1");
      expect(other.ok).toBe(false);
    });
  });

  it("uses the exercise-scoped route and preserves the summary contract", async () => {
    const fetchMock = installFetchMock(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              estimatedOneRepMax: {
                estimateKg: 120,
                source: {
                  weightKg: 100,
                  reps: 6,
                  completedAt: "2026-09-01T10:00:00Z",
                },
              },
              estimatedTenRepMax: null,
              tenRepMax: null,
              heaviestSet: {
                weightKg: 100,
                source: {
                  weightKg: 100,
                  reps: 6,
                  completedAt: "2026-09-01T10:00:00Z",
                },
              },
              bestSetVolume: {
                volumeKg: 600,
                source: {
                  weightKg: 100,
                  reps: 6,
                  completedAt: "2026-09-01T10:00:00Z",
                },
              },
              lifetimeVolumeKg: 600,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );

    const result = await new SSTApiAdapter().getExercisePerformanceSummary(
      "bench-1",
    );
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/exercises/bench-1/performance-summary",
    );
    expect(result).toEqual(
      ok({
        estimatedOneRepMax: {
          estimateKg: 120,
          source: {
            weightKg: 100,
            reps: 6,
            completedAt: "2026-09-01T10:00:00Z",
          },
        },
        estimatedTenRepMax: null,
        tenRepMax: null,
        heaviestSet: {
          weightKg: 100,
          source: {
            weightKg: 100,
            reps: 6,
            completedAt: "2026-09-01T10:00:00Z",
          },
        },
        bestSetVolume: {
          volumeKg: 600,
          source: {
            weightKg: 100,
            reps: 6,
            completedAt: "2026-09-01T10:00:00Z",
          },
        },
        lifetimeVolumeKg: 600,
      }),
    );
  });
});

describe("SSTApiAdapter.getSubscriptionTiers (M10)", () => {
  it("GETs /subscription-tiers and parses decimal-string prices to numbers", async () => {
    const mock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: [
            {
              tierName: "premium",
              displayName: "Basic",
              description: null,
              priceMonthly: "4.99",
              priceYearly: "49.99",
              currency: "GBP",
              features: { workouts: 10 },
              workoutLimit: 10,
              aiAccess: true,
              aiWorkoutLimit: 1,
              gymBuddyAccess: false,
              trainerClientLimit: null,
              isTrainerTier: false,
              analyticsAccess: false,
              exportAccess: false,
              stripePriceIdMonthly: "price_basic_m",
              stripePriceIdYearly: "price_basic_y",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getSubscriptionTiers();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(1);
    expect(result.value[0].tierName).toBe("premium");
    expect(result.value[0].priceMonthly).toBe(4.99);
    expect(result.value[0].priceYearly).toBe(49.99);
    expect(mock.mock.calls[0][0]).toBe("http://test.local/subscription-tiers");
  });

  it("passes through numeric prices when backend already emits numbers", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: [
            {
              tierName: "premium",
              displayName: "Premium",
              description: null,
              priceMonthly: 14.99,
              priceYearly: null,
              currency: "GBP",
              features: {},
              workoutLimit: null,
              aiAccess: true,
              aiWorkoutLimit: 6,
              gymBuddyAccess: true,
              trainerClientLimit: null,
              isTrainerTier: false,
              analyticsAccess: false,
              exportAccess: false,
              stripePriceIdMonthly: "price_premium_m",
              stripePriceIdYearly: null,
            },
          ],
        }),
        { status: 200 },
      );
    });
    const adapter = new SSTApiAdapter();
    const result = await adapter.getSubscriptionTiers();
    if (!result.ok) throw new Error("expected ok");
    expect(result.value[0].priceMonthly).toBe(14.99);
    expect(result.value[0].priceYearly).toBe(null);
  });

  it("returns an empty list when catalog is empty (200 + data: [])", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });
    const adapter = new SSTApiAdapter();
    const result = await adapter.getSubscriptionTiers();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual([]);
  });

  it("propagates a server failure", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ error: "boom" }), { status: 500 });
    });
    const adapter = new SSTApiAdapter();
    const result = await adapter.getSubscriptionTiers();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("server");
  });
});

describe("SSTApiAdapter.getMySubscription (M10)", () => {
  it("GETs /subscriptions/me and unwraps the envelope", async () => {
    const mock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            subscriptionId: "us_1",
            tierName: "premium",
            paymentStatus: "active",
            billingCycle: "monthly",
            startsAt: "2026-01-01T00:00:00.000Z",
            expiresAt: "2030-01-01T00:00:00.000Z",
            cancelledAt: null,
            trialEndsAt: null,
            externalSubscriptionId: "sub_test",
            tierDisplayName: "Premium",
            tierDescription: null,
            workoutLimit: null,
            aiAccess: true,
            aiWorkoutLimit: 6,
            gymBuddyAccess: true,
            trainerClientLimit: null,
            isTrainerTier: false,
            role: "user",
            hasUsedUserTrial: false,
            hasUsedTrainerTrial: false,
            isEligibleForUserTrial: true,
            isEligibleForTrainerTrial: true,
            scheduledChange: null,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getMySubscription();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.tierName).toBe("premium");
    expect(result.value.isEligibleForUserTrial).toBe(true);
    expect(mock.mock.calls[0][0]).toBe("http://test.local/subscriptions/me");
  });

  it("maps 401 → api/unauthorized", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
      });
    });
    const adapter = new SSTApiAdapter();
    const result = await adapter.getMySubscription();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("unauthorized");
  });
});

describe("SSTApiAdapter referrals", () => {
  const applied = {
    code: "UONFRESHERS",
    label: "UoN Freshers",
    partnerName: "University of Nottingham",
    lockedAt: null,
  };

  it("reads the applied referral from the data envelope", async () => {
    const mock = installFetchMock(async () =>
      Promise.resolve(
        new Response(JSON.stringify({ data: { applied } }), { status: 200 }),
      ),
    );

    const result = await new SSTApiAdapter().getAppliedReferral();

    expect(result).toEqual({ ok: true, value: applied });
    expect(mock.mock.calls[0][0]).toBe("http://test.local/referrals/me");
    expect(mock.mock.calls[0][1]?.method).toBe("GET");
  });

  it("claims a referral and preserves the server's neutral error", async () => {
    const mock = installFetchMock(async (_url, init) => {
      if (JSON.parse(String(init?.body)).code === "NOPE") {
        return new Response(
          JSON.stringify({ message: "That code isn't valid" }),
          {
            status: 404,
          },
        );
      }
      return new Response(JSON.stringify({ data: { applied } }), {
        status: 200,
      });
    });
    const adapter = new SSTApiAdapter();

    const success = await adapter.claimReferral("UONFRESHERS");
    const failure = await adapter.claimReferral("NOPE");

    expect(success).toEqual({ ok: true, value: applied });
    expect(failure).toMatchObject({
      ok: false,
      error: { status: 404, message: "That code isn't valid" },
    });
    expect(mock.mock.calls[0][0]).toBe("http://test.local/referrals/claim");
    expect(mock.mock.calls[0][1]).toMatchObject({
      method: "POST",
      body: JSON.stringify({ code: "UONFRESHERS" }),
    });
  });

  it("removes an unlocked referral", async () => {
    const mock = installFetchMock(async () =>
      Promise.resolve(
        new Response(JSON.stringify({ data: { removed: true } }), {
          status: 200,
        }),
      ),
    );

    const result = await new SSTApiAdapter().removeReferral();

    expect(result).toEqual({ ok: true, value: { removed: true } });
    expect(mock.mock.calls[0][1]?.method).toBe("DELETE");
  });
});

describe("SSTApiAdapter.syncSubscription", () => {
  it("POSTs /subscriptions/sync with no body and unwraps the refreshed subscription", async () => {
    const mock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            subscriptionId: "us_1",
            tierName: "premium",
            paymentStatus: "active",
            billingCycle: "monthly",
            startsAt: "2026-01-01T00:00:00.000Z",
            expiresAt: "2030-01-01T00:00:00.000Z",
            cancelledAt: null,
            trialEndsAt: null,
            externalSubscriptionId: "sub_test",
            tierDisplayName: "Premium",
            tierDescription: null,
            workoutLimit: null,
            aiAccess: true,
            aiWorkoutLimit: 6,
            gymBuddyAccess: true,
            trainerClientLimit: null,
            isTrainerTier: false,
            role: "user",
            hasUsedUserTrial: false,
            hasUsedTrainerTrial: false,
            isEligibleForUserTrial: true,
            isEligibleForTrainerTrial: true,
            scheduledChange: null,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.syncSubscription();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.tierName).toBe("premium");
    expect(mock.mock.calls[0][0]).toBe("http://test.local/subscriptions/sync");
    expect(mock.mock.calls[0][1]?.method).toBe("POST");
  });

  it("maps a 502 subscription_sync_failed (RevenueCat REST unreachable) to a generic api error", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({ error: "subscription_sync_failed" }),
        { status: 502 },
      );
    });
    const adapter = new SSTApiAdapter();
    const result = await adapter.syncSubscription();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("api");
    expect(result.error.status).toBe(502);
    expect(result.error.message).toBe("subscription_sync_failed");
  });

  it("maps 401 → api/unauthorized", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
      });
    });
    const adapter = new SSTApiAdapter();
    const result = await adapter.syncSubscription();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("unauthorized");
  });
});

describe("SSTApiAdapter.createSubscription (M7 / M10)", () => {
  it("POSTs camelCase input as snake_case body and returns the M10 domain shape", async () => {
    const mock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          success: true,
          requires_action: false,
          subscription_id: "us_abc",
          stripe_subscription_id: "sub_abc",
          trial_ends_at: "2026-06-01T00:00:00.000Z",
          next_billing_date: "2026-07-01T00:00:00.000Z",
          payment_status: "trialing",
          change_type: "new",
          scheduled: false,
          effective_at: null,
          is_trial: true,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createSubscription({
      tierName: "premium",
      billingCycle: "monthly",
      paymentMethodId: "pm_card",
      useTrial: true,
      platform: "ios",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      success: true,
      requiresAction: false,
      subscriptionId: "us_abc",
      stripeSubscriptionId: "sub_abc",
      paymentStatus: "trialing",
      changeType: "new",
      scheduled: false,
      effectiveAt: null,
      isTrial: true,
    });

    const [url, init] = mock.mock.calls[0];
    expect(url).toBe("http://test.local/subscriptions");
    expect((init as { method: string }).method).toBe("POST");
    const body = JSON.parse((init as { body: string }).body);
    expect(body).toEqual({
      tier_name: "premium",
      billing_cycle: "monthly",
      payment_method_id: "pm_card",
      use_trial: true,
      platform: "ios",
    });
  });

  it("omits payment_method_id from the wire body when input.paymentMethodId is undefined (M10 change-of-tier)", async () => {
    const mock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          success: true,
          requires_action: false,
          subscription_id: "us_dg",
          stripe_subscription_id: "sub_dg",
          trial_ends_at: null,
          next_billing_date: null,
          payment_status: "active",
          change_type: "downgrade",
          scheduled: true,
          effective_at: "2026-07-01T00:00:00.000Z",
          is_trial: false,
        }),
        { status: 200 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createSubscription({
      tierName: "premium",
      billingCycle: "monthly",
      useTrial: false,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.changeType).toBe("downgrade");
    expect(result.value.scheduled).toBe(true);
    expect(result.value.effectiveAt).toBe("2026-07-01T00:00:00.000Z");

    const [, init] = mock.mock.calls[0];
    const body = JSON.parse((init as { body: string }).body);
    expect(body).toEqual({
      tier_name: "premium",
      billing_cycle: "monthly",
      use_trial: false,
    });
    expect(body.payment_method_id).toBeUndefined();
    expect(body.platform).toBeUndefined();
  });

  it("propagates the requiresAction shape including clientSecret + reinstated", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          success: true,
          requires_action: true,
          subscription_id: "us_3ds",
          stripe_subscription_id: "sub_3ds",
          trial_ends_at: null,
          next_billing_date: null,
          payment_status: "incomplete",
          client_secret: "pi_3ds_secret",
          reinstated: true,
          change_type: "reinstate",
          scheduled: false,
          effective_at: null,
          is_trial: false,
        }),
        { status: 200 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createSubscription({
      tierName: "premium",
      billingCycle: "monthly",
      paymentMethodId: "pm_card",
      useTrial: false,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.requiresAction).toBe(true);
    expect(result.value.clientSecret).toBe("pi_3ds_secret");
    expect(result.value.reinstated).toBe(true);
    expect(result.value.changeType).toBe("reinstate");
  });

  it("maps a backend 400 + { error } into api/server with the message preserved", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          error:
            "Cannot create subscription for free tier. Free tier is the default state.",
        }),
        { status: 400 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createSubscription({
      tierName: "free",
      billingCycle: "monthly",
      paymentMethodId: "pm_card",
      useTrial: false,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toContain("free tier");
    expect(result.error.status).toBe(400);
  });

  it("maps input.idempotencyKey → idempotency_key on the wire body (spec 17)", async () => {
    const mock = installFetchMock(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            requires_action: false,
            subscription_id: "us_idem",
            stripe_subscription_id: "sub_idem",
            trial_ends_at: null,
            next_billing_date: null,
            payment_status: "active",
            change_type: "new",
            scheduled: false,
            effective_at: null,
            is_trial: false,
          }),
          { status: 200 },
        ),
    );

    const adapter = new SSTApiAdapter();
    await adapter.createSubscription({
      tierName: "premium",
      billingCycle: "monthly",
      paymentMethodId: "pm_card",
      useTrial: false,
      idempotencyKey: "sub-create-123",
    });

    const [, init] = mock.mock.calls[0];
    const body = JSON.parse((init as { body: string }).body);
    expect(body.idempotency_key).toBe("sub-create-123");
  });
});

describe("SSTApiAdapter.cancelSubscription (M7 / M10)", () => {
  it("POSTs to /subscriptions/:id/cancel with the body, returns the domain shape", async () => {
    const mock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          success: true,
          cancelled_at: "2026-05-21T12:00:00.000Z",
          subscription_ends_at: "2026-06-01T00:00:00.000Z",
          message:
            "Subscription will be cancelled at the end of the billing period",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.cancelSubscription("us_abc", {
      cancelImmediately: false,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      success: true,
      cancelledAt: "2026-05-21T12:00:00.000Z",
      subscriptionEndsAt: "2026-06-01T00:00:00.000Z",
    });

    const [url, init] = mock.mock.calls[0];
    expect(url).toBe("http://test.local/subscriptions/us_abc/cancel");
    expect((init as { method: string }).method).toBe("POST");
    const body = JSON.parse((init as { body: string }).body);
    expect(body).toEqual({ cancel_immediately: false });
  });

  it("defaults the body to {} when no input is provided", async () => {
    const mock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          success: true,
          cancelled_at: "2026-05-21T12:00:00.000Z",
          subscription_ends_at: "2026-06-01T00:00:00.000Z",
          message:
            "Subscription will be cancelled at the end of the billing period",
        }),
        { status: 200 },
      );
    });

    const adapter = new SSTApiAdapter();
    await adapter.cancelSubscription("us_abc");
    const [, init] = mock.mock.calls[0];
    expect(JSON.parse((init as { body: string }).body)).toEqual({});
  });

  it("maps a backend 404 + { error } into api/not_found", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ error: "Subscription not found" }), {
        status: 404,
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.cancelSubscription("us_missing");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("not_found");
  });

  it("maps input.idempotencyKey → idempotency_key on the wire body (spec 17)", async () => {
    const mock = installFetchMock(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            cancelled_at: "2026-05-21T12:00:00.000Z",
            subscription_ends_at: "2026-06-01T00:00:00.000Z",
            message: "ok",
          }),
          { status: 200 },
        ),
    );

    const adapter = new SSTApiAdapter();
    await adapter.cancelSubscription("us_abc", {
      cancelImmediately: false,
      idempotencyKey: "sub-cancel-123",
    });

    const [, init] = mock.mock.calls[0];
    expect(JSON.parse((init as { body: string }).body)).toEqual({
      cancel_immediately: false,
      idempotency_key: "sub-cancel-123",
    });
  });
});

describe("SSTApiAdapter 402 entitlement-denied interception (M10.5)", () => {
  it("parses a structured 402 body into an ApiError with the entitlement payload populated", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "ENTITLEMENT_DENIED",
          error: "Subscription does not include this feature",
          feature: "create_workout",
          current_tier: "premium",
          upgrade_to: "premium",
          upgrade_price_monthly: 14.99,
        }),
        { status: 402, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createWorkout({
      name: "Push Day",
      visibility: "private",
      exercises: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("entitlement_denied");
    expect(result.error.status).toBe(402);
    expect(result.error.message).toBe(
      "Subscription does not include this feature",
    );
    expect(result.error.entitlement).toEqual({
      feature: "create_workout",
      currentTier: "premium",
      upgradeTo: "premium",
      upgradePriceMonthly: 14.99,
    });
  });

  it("carries the wire body's `reason` through to the entitlement payload — distinguishes workout_limit_exceeded from an ordinary limit deny", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "ENTITLEMENT_DENIED",
          error: "Subscription does not include this feature",
          feature: "create_workout",
          reason: "workout_limit_exceeded",
          current_tier: "free",
          upgrade_to: "premium",
          upgrade_price_monthly: 12.99,
        }),
        { status: 402, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createWorkout({
      name: "Push Day",
      visibility: "private",
      exercises: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.entitlement).toEqual({
      feature: "create_workout",
      currentTier: "free",
      upgradeTo: "premium",
      upgradePriceMonthly: 12.99,
      reason: "workout_limit_exceeded",
    });
  });

  it("converts snake_case wire fields to camelCase on the domain payload", async () => {
    // Anti-regression: the contract is camelCase domain-side. Any drift
    // would leave snake_case keys leaking into containers/presenters.
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "ENTITLEMENT_DENIED",
          error: "denied",
          feature: "ai_workout",
          current_tier: "free",
          upgrade_to: "premium",
          upgrade_price_monthly: 4.99,
        }),
        { status: 402 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.recordSession({
      workoutId: null,
      startedAt: "2026-05-24T00:00:00.000Z",
      status: "completed",
      exercises: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.entitlement).toBeDefined();
    // The shape MUST be camelCase. The presence of a snake_case key
    // would be a contract bug.
    const e = result.error.entitlement!;
    expect(Object.keys(e)).toEqual(
      expect.arrayContaining([
        "feature",
        "currentTier",
        "upgradeTo",
        "upgradePriceMonthly",
      ]),
    );
    expect((e as Record<string, unknown>).current_tier).toBeUndefined();
    expect((e as Record<string, unknown>).upgrade_to).toBeUndefined();
    expect(
      (e as Record<string, unknown>).upgrade_price_monthly,
    ).toBeUndefined();
  });

  it("preserves null upgrade_to + null upgrade_price_monthly (top-tier denial path)", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "ENTITLEMENT_DENIED",
          error: "Already at top tier",
          feature: "trainer_clients",
          current_tier: "individual_trainer",
          upgrade_to: null,
          upgrade_price_monthly: null,
        }),
        { status: 402 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createWorkout({
      name: "x",
      visibility: "private",
      exercises: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("entitlement_denied");
    expect(result.error.entitlement).toEqual({
      feature: "trainer_clients",
      currentTier: "individual_trainer",
      upgradeTo: null,
      upgradePriceMonthly: null,
    });
  });

  it("falls back to api/server when the 402 body is malformed (no code field)", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          error: "Payment required but no entitlement context",
        }),
        { status: 402 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createWorkout({
      name: "x",
      visibility: "private",
      exercises: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    // Status preserved so containers can still render a generic 402
    // message, but no entitlement claim is made (don't pretend it's a
    // gate we can route around).
    expect(result.error.code).toBe("server");
    expect(result.error.status).toBe(402);
    expect(result.error.entitlement).toBeUndefined();
  });

  it("falls back to api/server when the 402 body has code but is missing required fields", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "ENTITLEMENT_DENIED",
          error: "denied",
          // Missing feature / current_tier — the wire contract requires
          // both. Adapter must NOT silently default them.
        }),
        { status: 402 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createWorkout({
      name: "x",
      visibility: "private",
      exercises: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("server");
    expect(result.error.entitlement).toBeUndefined();
  });

  it("falls back to api/server when the 402 body has wrong field types (defensive against contract drift)", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "ENTITLEMENT_DENIED",
          error: "denied",
          feature: "create_workout",
          current_tier: 42, // wrong type — should be string
          upgrade_to: "premium",
          upgrade_price_monthly: 14.99,
        }),
        { status: 402 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createWorkout({
      name: "x",
      visibility: "private",
      exercises: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("server");
    expect(result.error.entitlement).toBeUndefined();
  });

  it("falls back to api/server when upgrade_to or upgrade_price_monthly is the wrong type", async () => {
    // upgrade_to must be string|null (NOT undefined / number).
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "ENTITLEMENT_DENIED",
          error: "denied",
          feature: "ai_workout",
          current_tier: "free",
          upgrade_to: 42, // wrong type
          upgrade_price_monthly: 4.99,
        }),
        { status: 402 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createWorkout({
      name: "x",
      visibility: "private",
      exercises: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("server");
    expect(result.error.entitlement).toBeUndefined();
  });

  it("falls back to api/server when upgrade_price_monthly is the wrong type", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "ENTITLEMENT_DENIED",
          error: "denied",
          feature: "ai_workout",
          current_tier: "free",
          upgrade_to: "premium",
          upgrade_price_monthly: "4.99", // wrong type — string, not number
        }),
        { status: 402 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createWorkout({
      name: "x",
      visibility: "private",
      exercises: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("server");
    expect(result.error.entitlement).toBeUndefined();
  });

  it("falls back to api/server when the 402 body is not JSON (text/html, empty, etc.)", async () => {
    installFetchMock(async () => {
      return new Response("<html>402 Payment Required</html>", { status: 402 });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createWorkout({
      name: "x",
      visibility: "private",
      exercises: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("server");
    expect(result.error.entitlement).toBeUndefined();
  });

  it("does not stamp entitlement payload on 401 / 403 / 404 / 500 responses (only 402)", async () => {
    const statuses = [401, 403, 404, 500];
    for (const status of statuses) {
      installFetchMock(async () => {
        return new Response(
          JSON.stringify({
            // Even if a malicious / broken backend echoed the
            // ENTITLEMENT_DENIED shape on a non-402 status, the
            // adapter must NOT promote it — code stays per-status
            // and the entitlement field stays unset.
            code: "ENTITLEMENT_DENIED",
            error: "test",
            feature: "create_workout",
            current_tier: "premium",
            upgrade_to: "premium",
            upgrade_price_monthly: 14.99,
          }),
          { status },
        );
      });

      const adapter = new SSTApiAdapter();
      const result = await adapter.createWorkout({
        name: "x",
        visibility: "private",
        exercises: [],
      });
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error.code).not.toBe("entitlement_denied");
      expect(result.error.entitlement).toBeUndefined();
      expect(result.error.status).toBe(status);
    }
  });

  it("intercepts 402 on the multipart avatar-upload path too (uniform handling)", async () => {
    // uploadAvatar has its own fetch loop because of FormData — verify
    // the same mapping applies there. The backend doesn't gate avatar
    // uploads today, but the adapter shouldn't silently drop a 402 if
    // a future endpoint gets gated.
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "ENTITLEMENT_DENIED",
          error: "denied",
          feature: "create_workout",
          current_tier: "free",
          upgrade_to: "premium",
          upgrade_price_monthly: 4.99,
        }),
        { status: 402 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.uploadAvatar({
      uri: "file:///tmp/avatar.jpg",
      mimeType: "image/jpeg",
      name: "avatar.jpg",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("entitlement_denied");
    expect(result.error.entitlement?.feature).toBe("create_workout");
  });
});

describe("SSTApiAdapter Programs (19-programs, Phase 9 mobile — coach F1)", () => {
  it("listPrograms unwraps the { data: ProgramSummary[] } envelope", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: "program-1",
              name: "Strength Block",
              description: null,
              durationWeeks: 12,
              daysPerWeek: 4,
              workoutCount: 8,
              activeClientCount: 2,
              createdAt: "2026-06-01T00:00:00.000Z",
              updatedAt: "2026-06-01T00:00:00.000Z",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.listPrograms();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(1);
    expect(result.value[0].name).toBe("Strength Block");
  });

  it("listPrograms surfaces a network error", async () => {
    installFetchMock(async () => {
      throw new Error("DNS lookup failed");
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.listPrograms();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("network");
  });

  it("getClientActiveProgramme unwraps the envelope + hits the trainer path", async () => {
    const fetchMock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            assignmentId: "pa1",
            programId: "p1",
            name: "Strength Foundations",
            week: 4,
            totalWeeks: 12,
            endDate: "2026-08-01",
            startDate: "2026-05-01",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getClientActiveProgramme("client-9");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value?.programId).toBe("p1");
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/trainers/me/clients/client-9/active-programme",
    );
  });

  it("getClientActiveProgramme returns null when the client has no live plan", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ data: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getClientActiveProgramme("client-9");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBeNull();
  });

  it("getClientDetail unwraps the { data: ClientDetail } envelope + hits the aggregate path", async () => {
    const fetchMock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            client: {
              id: "client-9",
              name: "Marcus Reid",
              initials: "MR",
              avatarUrl: null,
              status: "active",
              ageYears: 32,
              heightCm: 178,
              preferredUnits: null,
            },
            adherence: { overall: 64, band: "atRisk", categories: [] },
            prs: [],
            volume: { weekKg: null, daily: [] },
            calorieHit: null,
            goal: null,
            habits: null,
            aiSummary: {
              summary: null,
              coversDate: null,
              generatedAt: null,
              canManualRefresh: false,
            },
            thisWeek: {
              workoutsCompleted: 0,
              workoutsPlanned: null,
              volumeKg: null,
              prs: 0,
              checkIns: null,
            },
            recentSessions: [],
            notes: [],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getClientDetail("client-9");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.client.name).toBe("Marcus Reid");
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/trainers/me/clients/client-9",
    );
  });

  it("assignClientGoal returns the goal on 201 + POSTs to the on-behalf path", async () => {
    const fetchMock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            id: "goal-1",
            userId: "client-9",
            goalTypeId: "gt-1",
            priority: 1,
            targetDate: null,
            isActive: true,
            createdAt: "2026-07-06T00:00:00.000Z",
            updatedAt: "2026-07-06T00:00:00.000Z",
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.assignClientGoal("client-9", {
      goalTypeId: "gt-1",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.id).toBe("goal-1");
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/trainers/me/clients/client-9/goals",
    );
    expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
  });

  it("updateClientGoal surfaces not_assigner on a 403 body", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "not_assigner",
          message: "You can only edit goals you assigned",
        }),
        { status: 403 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.updateClientGoal("client-9", "goal-1", {
      targetDate: "2026-09-01",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.goalCode).toBe("not_assigner");
  });

  it("setClientNutritionTarget PUTs the target + unwraps the envelope", async () => {
    const fetchMock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            userId: "client-9",
            dailyKcal: 2400,
            proteinG: 180,
            carbsG: 250,
            fatG: 70,
            waterCups: 8,
            preset: "custom",
            setByUserId: "trainer-1",
            setByName: "Coach Test",
            updatedAt: "2026-07-06T00:00:00.000Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.setClientNutritionTarget("client-9", {
      dailyKcal: 2400,
      proteinG: 180,
      carbsG: 250,
      fatG: 70,
      waterCups: 8,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.dailyKcal).toBe(2400);
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/trainers/me/clients/client-9/nutrition/target",
    );
    expect(fetchMock.mock.calls[0][1]?.method).toBe("PUT");
  });

  it("getProgram unwraps the { data: ProgramDetail } envelope", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            id: "program-1",
            name: "Strength Block",
            description: null,
            durationWeeks: 12,
            daysPerWeek: 4,
            workoutCount: 1,
            activeClientCount: 0,
            createdAt: null,
            updatedAt: null,
            workouts: [
              {
                id: "pw-1",
                workoutId: "workout-1",
                position: 0,
                name: "Push Day",
                estimatedDurationMinutes: 45,
              },
            ],
            assignments: [],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getProgram("program-1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.workouts).toHaveLength(1);
  });

  it("getProgram maps a 404 to a not_found ApiError", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ error: "not found" }), {
        status: 404,
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getProgram("missing");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("not_found");
  });

  it("getAthleteProgram unwraps the { data } envelope + hits the athlete path", async () => {
    const fetchMock = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            id: "program-1",
            name: "Strength Block",
            description: "Linear progression",
            durationWeeks: 8,
            daysPerWeek: 4,
            workoutCount: 1,
            status: "started",
            startDate: "2026-07-01",
            endDate: "2026-08-26",
            week: 2,
            workouts: [
              {
                id: "pw-1",
                workoutId: "workout-1",
                position: 0,
                name: "Push Day",
                estimatedDurationMinutes: 45,
              },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getAthleteProgram("program-1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.week).toBe(2);
    expect(result.value.workouts).toHaveLength(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/programs/program-1");
  });

  it("getAthleteProgram maps a 404 (not assigned/missing) to a not_found ApiError", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ error: "not found" }), {
        status: 404,
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getAthleteProgram("missing");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("not_found");
  });

  it("createProgram returns the created ProgramDetail on 201", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            id: "program-2",
            name: "New Program",
            description: null,
            durationWeeks: null,
            daysPerWeek: 3,
            workoutCount: 0,
            activeClientCount: 0,
            createdAt: null,
            updatedAt: null,
            workouts: [],
            assignments: [],
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createProgram({
      name: "New Program",
      description: null,
      durationWeeks: null,
      daysPerWeek: 3,
      workoutIds: [],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.id).toBe("program-2");
  });

  it("createProgram surfaces the domain code on a 422 invalid_workouts body", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "invalid_workouts",
          message: "One or more workouts do not exist",
        }),
        { status: 422 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.createProgram({
      name: "Bad Program",
      description: null,
      durationWeeks: null,
      daysPerWeek: 3,
      workoutIds: ["missing-workout"],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.programCode).toBe("invalid_workouts");
    expect(result.error.status).toBe(422);
  });

  it("updateProgram returns the updated ProgramDetail", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            id: "program-1",
            name: "Renamed",
            description: null,
            durationWeeks: 8,
            daysPerWeek: 4,
            workoutCount: 0,
            activeClientCount: 0,
            createdAt: null,
            updatedAt: null,
            workouts: [],
            assignments: [],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.updateProgram("program-1", {
      name: "Renamed",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.name).toBe("Renamed");
  });

  it("updateProgram maps a 404 body to programCode not_found", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({ code: "not_found", message: "Program not found" }),
        { status: 404 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.updateProgram("missing", { name: "X" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.programCode).toBe("not_found");
  });

  it("deleteProgram returns { deleted: true }", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ data: { deleted: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.deleteProgram("program-1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.deleted).toBe(true);
  });

  it("deleteProgram surfaces PROGRAM_HAS_LIVE_ASSIGNMENTS on a 409 body", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "PROGRAM_HAS_LIVE_ASSIGNMENTS",
          message: "Clients are still assigned",
        }),
        { status: 409 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.deleteProgram("program-1");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.programCode).toBe("PROGRAM_HAS_LIVE_ASSIGNMENTS");
    expect(result.error.status).toBe(409);
  });

  it("assignProgram returns the raw ProgramAssignment row on 201", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            id: "assignment-1",
            programId: "program-1",
            clientId: "client-1",
            assignedBy: "trainer-1",
            startDate: "2026-07-06",
            endDate: null,
            status: "assigned",
            showInPlan: true,
            showInLibrary: true,
            createdAt: "2026-07-05T00:00:00.000Z",
            updatedAt: "2026-07-05T00:00:00.000Z",
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.assignProgram("program-1", {
      clientId: "client-1",
      startDate: "2026-07-06",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe("assigned");
  });

  it("assignProgram surfaces already_assigned on a 409 body", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "already_assigned",
          message: "Client already has this programme",
        }),
        { status: 409 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.assignProgram("program-1", {
      clientId: "client-1",
      startDate: "2026-07-06",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.programCode).toBe("already_assigned");
  });

  it("unassignProgram returns { unassigned: true }", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ data: { unassigned: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.unassignProgram("program-1", "assignment-1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.unassigned).toBe(true);
  });

  it("unassignProgram maps a 404 to a not_found ApiError", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ error: "not found" }), {
        status: 404,
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.unassignProgram("program-1", "missing");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("not_found");
  });

  it("assignWorkout returns the raw WorkoutAssignment row on 201", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            id: "wa-1",
            clientId: "client-1",
            workoutId: "workout-1",
            assignedBy: "trainer-1",
            dueDate: null,
            showInPlan: true,
            showInLibrary: true,
            trainerNotes: null,
            status: "assigned",
            createdAt: "2026-07-05T00:00:00.000Z",
            updatedAt: "2026-07-05T00:00:00.000Z",
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.assignWorkout("client-1", {
      workoutId: "workout-1",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.workoutId).toBe("workout-1");
  });

  it("assignWorkout surfaces invalid_workout on a 422 body", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "invalid_workout",
          message: "Workout does not exist",
        }),
        { status: 422 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.assignWorkout("client-1", {
      workoutId: "missing-workout",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.programCode).toBe("invalid_workout");
  });

  it("unassignWorkout returns { deleted: true }", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ data: { deleted: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.unassignWorkout("client-1", "wa-1");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.deleted).toBe(true);
  });

  it("unassignWorkout surfaces not_deletable on a 409 body", async () => {
    installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          code: "not_deletable",
          message: "Assignment already completed",
        }),
        { status: 409 },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.unassignWorkout("client-1", "wa-1");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.programCode).toBe("not_deletable");
  });
});

describe("SSTApiAdapter Trainer invite-code / QR (Coach Mode Phase 8)", () => {
  describe("createTrainerInviteCode", () => {
    it("unwraps the { data: TrainerInviteCode } envelope + POSTs with no body", async () => {
      const fetchMock = installFetchMock(async () => {
        return new Response(
          JSON.stringify({
            data: {
              id: "invite-1",
              code: "AB23CD",
              expiresAt: "2026-08-01T00:00:00.000Z",
              isExisting: false,
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      });

      const adapter = new SSTApiAdapter();
      const result = await adapter.createTrainerInviteCode();
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.code).toBe("AB23CD");
      expect(result.value.isExisting).toBe(false);
      expect(String(fetchMock.mock.calls[0][0])).toContain(
        "/trainers/me/invite-codes",
      );
      expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
    });

    it("surfaces 403 for a non-trainer caller", async () => {
      installFetchMock(async () => {
        return new Response(JSON.stringify({ error: "Not a trainer" }), {
          status: 403,
        });
      });

      const adapter = new SSTApiAdapter();
      const result = await adapter.createTrainerInviteCode();
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("server");
      expect(result.error.status).toBe(403);
    });

    it("surfaces a 402 entitlement denial when minting would exceed the client-seat cap", async () => {
      installFetchMock(async () => {
        return new Response(
          JSON.stringify({
            code: "ENTITLEMENT_DENIED",
            error: "Client seat cap reached",
            feature: "trainer_clients",
            current_tier: "individual_trainer",
            upgrade_to: "premium_trainer",
            upgrade_price_monthly: 29.99,
          }),
          { status: 402 },
        );
      });

      const adapter = new SSTApiAdapter();
      const result = await adapter.createTrainerInviteCode();
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("entitlement_denied");
      expect(result.error.entitlement?.feature).toBe("trainer_clients");
    });
  });

  describe("acceptTrainerInviteCode", () => {
    it("unwraps the { data: AcceptInviteCodeResult } envelope on 201 + POSTs the code", async () => {
      const fetchMock = installFetchMock(async () => {
        return new Response(
          JSON.stringify({
            data: {
              success: true,
              relationshipId: "rel-1",
              trainerName: "Coach Carter",
              message: "You are now connected with Coach Carter",
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      });

      const adapter = new SSTApiAdapter();
      const result = await adapter.acceptTrainerInviteCode(
        "AB23CD",
        true,
        "v1-2026-07",
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.relationshipId).toBe("rel-1");
      expect(result.value.trainerName).toBe("Coach Carter");
      expect(String(fetchMock.mock.calls[0][0])).toContain(
        "/trainers/accept-invite-code",
      );
      const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
      // 28-coach-data-sharing-consent: consent/consentVersion ride on the
      // same POST body.
      expect(body).toEqual({
        code: "AB23CD",
        consent: true,
        consentVersion: "v1-2026-07",
      });
    });

    it("PER-212: sends the C11j area ticks with the consent when given", async () => {
      const fetchMock = installFetchMock(
        async () =>
          new Response(
            JSON.stringify({
              data: {
                success: true,
                relationshipId: "rel-1",
                trainerName: "Coach Carter",
                message: "ok",
              },
            }),
            { status: 201, headers: { "Content-Type": "application/json" } },
          ),
      );
      const areas = {
        workouts: true,
        food: false,
        body: false,
        habits: true,
        photos: false,
        sleep: true,
      };
      const result = await new SSTApiAdapter().acceptTrainerInviteCode(
        "AB23CD",
        true,
        "v1-2026-07",
        areas,
      );
      expect(result.ok).toBe(true);
      const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
      expect(body).toEqual({
        code: "AB23CD",
        consent: true,
        consentVersion: "v1-2026-07",
        areas,
      });
    });

    it.each([
      ["invalid_code", 404],
      ["self_invite", 400],
      ["exists", 409],
      ["code_already_used", 409],
      ["coach_client_limit_reached", 409],
      ["consent_required", 400],
    ] as const)(
      "stamps %s (status %d) onto AcceptInviteCodeApiError.acceptCode",
      async (code, status) => {
        installFetchMock(async () => {
          return new Response(
            JSON.stringify({ code, message: `domain failure: ${code}` }),
            { status },
          );
        });

        const adapter = new SSTApiAdapter();
        const result = await adapter.acceptTrainerInviteCode(
          "BAD000",
          true,
          "v1-2026-07",
        );
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error.acceptCode).toBe(code);
        expect(result.error.status).toBe(status);
        expect(result.error.message).toBe(`domain failure: ${code}`);
      },
    );

    it("surfaces a network error without a domain code", async () => {
      installFetchMock(async () => {
        throw new Error("DNS lookup failed");
      });

      const adapter = new SSTApiAdapter();
      const result = await adapter.acceptTrainerInviteCode(
        "AB23CD",
        true,
        "v1-2026-07",
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("network");
      expect(result.error.acceptCode).toBeUndefined();
    });
  });

  // PER-126 (APP-A3)
  describe("getMyCoaching", () => {
    it("GETs /users/me/coaching and unwraps the envelope", async () => {
      const payload = {
        coaches: [
          {
            relationshipId: "rel-1",
            trainerId: "t-1",
            name: "Ellie Hart",
            avatarUrl: null,
            since: "2026-08-04T09:00:00.000Z",
            features: {
              nutrition: true,
              checkIns: true,
              photos: true,
              habits: true,
              messages: true,
              resources: true,
            },
            due: { forms: 0 },
            newPlans: 0,
            resources: 0,
          },
        ],
        asOf: "2026-11-23T09:00:00.000Z",
      };
      const fetchMock = installFetchMock(
        async () =>
          new Response(JSON.stringify({ data: payload }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      );
      const result = await new SSTApiAdapter().getMyCoaching();
      expect(result).toEqual({ ok: true, value: payload });
      expect(String(fetchMock.mock.calls[0][0])).toContain(
        "/users/me/coaching",
      );
    });
  });

  describe("getInvitePreview", () => {
    it("GETs /invites/:code/preview (encoded) and unwraps the envelope", async () => {
      const preview = {
        kind: "general",
        coach: { name: "Marcus Lee", avatarUrl: null },
        ready: null,
        expiresAt: "2026-11-30T09:00:00.000Z",
      };
      const fetchMock = installFetchMock(
        async () =>
          new Response(JSON.stringify({ data: preview }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      );
      const result = await new SSTApiAdapter().getInvitePreview("AB 23");
      expect(result).toEqual({ ok: true, value: preview });
      expect(String(fetchMock.mock.calls[0][0])).toContain(
        "/invites/AB%2023/preview",
      );
    });

    it.each([
      ["invalid_code", 404],
      ["rate_limited", 429],
    ] as const)(
      "stamps %s (status %d) onto acceptCode",
      async (code, status) => {
        installFetchMock(
          async () =>
            new Response(JSON.stringify({ code, message: `no: ${code}` }), {
              status,
              headers: { "Content-Type": "application/json" },
            }),
        );
        const result = await new SSTApiAdapter().getInvitePreview("BAD000");
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error.acceptCode).toBe(code);
        expect(result.error.status).toBe(status);
        expect(result.error.message).toBe(`no: ${code}`);
      },
    );

    it("a body without a domain code keeps the HTTP mapping only", async () => {
      installFetchMock(
        async () =>
          new Response("null", {
            status: 500,
            headers: { "Content-Type": "application/json" },
          }),
      );
      const result = await new SSTApiAdapter().getInvitePreview("BAD000");
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.acceptCode).toBeUndefined();
      expect(result.error.status).toBe(500);
    });

    it("surfaces a network error without a domain code", async () => {
      installFetchMock(async () => {
        throw new Error("DNS lookup failed");
      });
      const result = await new SSTApiAdapter().getInvitePreview("AB23CD");
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("network");
      expect(result.error.acceptCode).toBeUndefined();
    });
  });

  describe("respondToRelationship", () => {
    it("sends consent + consentVersion on the POST body when accepting (28-coach-data-sharing-consent)", async () => {
      const fetchMock = installFetchMock(async () => {
        return new Response(
          JSON.stringify({
            data: {
              relationshipId: "rel-1",
              trainerId: "trainer-1",
              status: "active",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      });

      const adapter = new SSTApiAdapter();
      const result = await adapter.respondToRelationship(
        "rel-1",
        "accept",
        true,
        "v1-2026-07",
      );
      expect(result.ok).toBe(true);
      expect(String(fetchMock.mock.calls[0][0])).toContain(
        "/clients/me/relationships/rel-1/respond",
      );
      const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
      expect(body).toEqual({
        action: "accept",
        consent: true,
        consentVersion: "v1-2026-07",
      });
    });

    it("PER-239 PR 2: sends the areas on accept when given (the email invite sends every area off)", async () => {
      const fetchMock = installFetchMock(async () => {
        return new Response(
          JSON.stringify({
            data: {
              relationshipId: "rel-1",
              trainerId: "trainer-1",
              status: "active",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      });

      const adapter = new SSTApiAdapter();
      const none = {
        workouts: false,
        food: false,
        body: false,
        habits: false,
        photos: false,
        sleep: false,
      };
      const result = await adapter.respondToRelationship(
        "rel-1",
        "accept",
        true,
        "v2-2026-12",
        none,
      );
      expect(result.ok).toBe(true);
      const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
      expect(body).toEqual({
        action: "accept",
        consent: true,
        consentVersion: "v2-2026-12",
        areas: none,
      });
    });

    it("omits consent/consentVersion from the POST body when declining", async () => {
      const fetchMock = installFetchMock(async () => {
        return new Response(
          JSON.stringify({
            data: {
              relationshipId: "rel-1",
              trainerId: "trainer-1",
              status: "terminated",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      });

      const adapter = new SSTApiAdapter();
      const result = await adapter.respondToRelationship("rel-1", "decline");
      expect(result.ok).toBe(true);
      const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
      expect(body).toEqual({ action: "decline" });
    });
  });

  describe("respondToClientRelationship", () => {
    it("unwraps the { data } envelope + POSTs the action to the coach respond path", async () => {
      const fetchMock = installFetchMock(async () => {
        return new Response(
          JSON.stringify({
            data: {
              success: true,
              relationshipId: "rel-1",
              clientId: "client-1",
              status: "active",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      });

      const adapter = new SSTApiAdapter();
      const result = await adapter.respondToClientRelationship(
        "rel-1",
        "accept",
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.clientId).toBe("client-1");
      expect(result.value.status).toBe("active");
      expect(String(fetchMock.mock.calls[0][0])).toContain(
        "/trainers/me/relationships/rel-1/respond",
      );
      const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
      expect(body).toEqual({ action: "accept" });
    });

    it("surfaces 404 when the relationship isn't found / owned", async () => {
      installFetchMock(async () => {
        return new Response(JSON.stringify({ error: "Not found" }), {
          status: 404,
        });
      });

      const adapter = new SSTApiAdapter();
      const result = await adapter.respondToClientRelationship(
        "rel-missing",
        "decline",
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("not_found");
    });

    it("surfaces 403 for a non-trainer caller", async () => {
      installFetchMock(async () => {
        return new Response(JSON.stringify({ error: "Not a trainer" }), {
          status: 403,
        });
      });

      const adapter = new SSTApiAdapter();
      const result = await adapter.respondToClientRelationship(
        "rel-1",
        "accept",
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("server");
      expect(result.error.status).toBe(403);
    });

    it("surfaces a 402 entitlement denial when accepting would exceed the client-seat cap", async () => {
      installFetchMock(async () => {
        return new Response(
          JSON.stringify({
            code: "ENTITLEMENT_DENIED",
            error: "Client seat cap reached",
            feature: "trainer_clients",
            current_tier: "individual_trainer",
            upgrade_to: "premium_trainer",
            upgrade_price_monthly: 29.99,
          }),
          { status: 402 },
        );
      });

      const adapter = new SSTApiAdapter();
      const result = await adapter.respondToClientRelationship(
        "rel-1",
        "accept",
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("entitlement_denied");
      expect(result.error.entitlement?.feature).toBe("trainer_clients");
    });
  });
});

describe("SSTApiAdapter sleep quick-log (20-sleep-quicklog)", () => {
  it("logSleep POSTs /health/sleep and unwraps the standard {data} envelope", async () => {
    const mockFetch = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          data: {
            id: "sleep-1",
            userId: "u1",
            sleepDate: "2026-07-16",
            durationMinutes: 450,
            qualityScore: null,
            deepSleepMinutes: null,
            lightSleepMinutes: null,
            remSleepMinutes: null,
            awakeMinutes: null,
            sleepStart: "2026-07-15T23:30:00.000Z",
            sleepEnd: "2026-07-16T07:00:00.000Z",
            dataSource: "manual",
            createdAt: "2026-07-16T07:05:00.000Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.logSleep({
      sleepDate: "2026-07-16",
      durationMinutes: 450,
      sleepStart: "2026-07-15T23:30:00.000Z",
      sleepEnd: "2026-07-16T07:00:00.000Z",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.durationMinutes).toBe(450);
    expect(result.value.dataSource).toBe("manual");

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/health/sleep");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      sleepDate: "2026-07-16",
      durationMinutes: 450,
      sleepStart: "2026-07-15T23:30:00.000Z",
      sleepEnd: "2026-07-16T07:00:00.000Z",
    });
  });

  it("getSleepToday GETs /health/sleep?date= and unwraps the ASYMMETRIC {sleep} envelope", async () => {
    const mockFetch = installFetchMock(async () => {
      return new Response(
        JSON.stringify({
          sleep: {
            id: "sleep-1",
            userId: "u1",
            sleepDate: "2026-07-16",
            durationMinutes: 420,
            qualityScore: null,
            deepSleepMinutes: null,
            lightSleepMinutes: null,
            remSleepMinutes: null,
            awakeMinutes: null,
            sleepStart: null,
            sleepEnd: null,
            dataSource: "manual",
            createdAt: "2026-07-16T07:05:00.000Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getSleepToday("2026-07-16");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value?.durationMinutes).toBe(420);

    const [url] = mockFetch.mock.calls[0] as [string];
    expect(url).toContain("/health/sleep");
    expect(url).toContain("date=2026-07-16");
  });

  it("getSleepToday returns null (not an error) when the backend has no record for the day", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ sleep: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getSleepToday("2026-07-16");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBeNull();
  });

  it("getSleepToday surfaces a transport error on a non-2xx response", async () => {
    installFetchMock(async () => {
      return new Response(JSON.stringify({ error: "boom" }), {
        status: 500,
      });
    });

    const adapter = new SSTApiAdapter();
    const result = await adapter.getSleepToday("2026-07-16");
    expect(result.ok).toBe(false);
  });
});

// BRIEF-7 QA-1..QA-4 (mobile half): `includeDerived` is opt-in — omitted
// (not `includeDerived=false`) when the caller doesn't ask for it, so an
// older/other caller's request URL is byte-identical to before this change.
describe("SSTApiAdapter.getHabitCompletions includeDerived", () => {
  function installOkFetch() {
    return installFetchMock(async () => {
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
  }

  it("omits includeDerived from the query string when not passed", async () => {
    const fetchMock = installOkFetch();
    const adapter = new SSTApiAdapter();
    await adapter.getHabitCompletions({ window: "7d" });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("window=7d");
    expect(url).not.toContain("includeDerived");
  });

  it("omits includeDerived when explicitly false", async () => {
    const fetchMock = installOkFetch();
    const adapter = new SSTApiAdapter();
    await adapter.getHabitCompletions({ window: "7d", includeDerived: false });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).not.toContain("includeDerived");
  });

  it("sends includeDerived=true when requested", async () => {
    const fetchMock = installOkFetch();
    const adapter = new SSTApiAdapter();
    await adapter.getHabitCompletions({ window: "7d", includeDerived: true });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("includeDerived=true");
  });
});

describe("SSTApiAdapter Mealprint (spec-26 Phase 0/1)", () => {
  const PREFERENCES = {
    userId: "user-1",
    dietaryPatterns: ["vegan"],
    avoidAllergens: ["peanuts"],
    avoidFoods: ["olives"],
    likedFoods: ["tofu"],
    mealsPerDay: 4,
    effortLevel: "balanced",
    locale: "en-GB",
    updatedAt: "2026-08-03T12:00:00.000Z",
    isDefault: false,
  };

  it("getMealprintPreferences GETs /nutrition/preferences and unwraps {data}", async () => {
    const mockFetch = installFetchMock(
      async () =>
        new Response(JSON.stringify({ data: PREFERENCES }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    const result = await new SSTApiAdapter().getMealprintPreferences();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.dietaryPatterns).toEqual(["vegan"]);
    expect(String(mockFetch.mock.calls[0][0])).toContain(
      "/nutrition/preferences",
    );
  });

  it("setMealprintPreferences PUTs the body and returns the SERVER's row", async () => {
    // The handler normalises the free-text lists on write, so the response — not
    // the submitted body — is what should be cached.
    const mockFetch = installFetchMock(
      async () =>
        new Response(
          JSON.stringify({ data: { ...PREFERENCES, avoidFoods: ["olives"] } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );

    const result = await new SSTApiAdapter().setMealprintPreferences({
      dietaryPatterns: ["vegan"],
      avoidAllergens: ["peanuts"],
      avoidFoods: ["Olives"],
      likedFoods: ["tofu"],
      mealsPerDay: 4,
      effortLevel: "balanced",
      locale: "en-GB",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.avoidFoods).toEqual(["olives"]);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/nutrition/preferences");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toMatchObject({
      avoidFoods: ["Olives"],
    });
  });

  it("⚠ carries the 400's FIELD and MESSAGE off the flat body, not an empty string", async () => {
    // The whole reason `requestPreferenceWrite` exists instead of
    // `requestEnvelope`: the 400 answers `{ code, field, value, message }` rather
    // than `{ error }`, and the generic path reads its message from `body.error`
    // then falls back to `statusText` — which React Native leaves as "". That made
    // a rejected save a blank error on the screen where a user enters allergen
    // data, with nothing to branch on.
    installFetchMock(
      async () =>
        new Response(
          JSON.stringify({
            code: "INVALID_PREFERENCE",
            field: "avoidFoods",
            value: "x".repeat(200),
            message: "avoidFoods entries must be 120 characters or fewer",
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
    );

    const result = await new SSTApiAdapter().setMealprintPreferences({
      dietaryPatterns: [],
      avoidAllergens: [],
      avoidFoods: ["x".repeat(200)],
      likedFoods: [],
      mealsPerDay: 4,
      effortLevel: "balanced",
      locale: "en-GB",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.status).toBe(400);
    expect(result.error.preferenceField).toBe("avoidFoods");
    expect(result.error.message).toContain("120 characters");
  });

  it("falls back to a readable message when the error body carries none", async () => {
    installFetchMock(
      async () => new Response("null", { status: 500, headers: {} }),
    );
    const result = await new SSTApiAdapter().setMealprintPreferences({
      dietaryPatterns: [],
      avoidAllergens: [],
      avoidFoods: [],
      likedFoods: [],
      mealsPerDay: 4,
      effortLevel: "balanced",
      locale: "en-GB",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toBe("Couldn't save your preferences.");
    expect(result.error.preferenceField).toBeUndefined();
  });

  it("reads an `{ error }` envelope when the generic Elysia path produced one", async () => {
    installFetchMock(
      async () =>
        new Response(JSON.stringify({ error: "validation failed" }), {
          status: 422,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await new SSTApiAdapter().setMealprintPreferences({
      dietaryPatterns: [],
      avoidAllergens: [],
      avoidFoods: [],
      likedFoods: [],
      mealsPerDay: 4,
      effortLevel: "balanced",
      locale: "en-GB",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toBe("validation failed");
  });

  it("suggestMeals POSTs the shape/date/steer and unwraps {data}", async () => {
    const mockFetch = installFetchMock(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              suggestions: [],
              emptyReason: "no_candidates",
              remaining: null,
              containsUnverified: false,
              partialEnforcementOnly: false,
              labelCheckRequired: true,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );

    const result = await new SSTApiAdapter().suggestMeals({
      shape: "snack",
      date: "2026-08-03",
      steer: "something sweet",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // ⚠ An empty result is a 200 with a reason, not a failure.
    expect(result.value.emptyReason).toBe("no_candidates");
    expect(result.value.labelCheckRequired).toBe(true);

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/nutrition/ai/meal-suggest");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      shape: "snack",
      date: "2026-08-03",
      steer: "something sweet",
    });
  });

  it("suggestMeals preserves the STATUS so callers can tell 429 from 503", async () => {
    for (const status of [402, 422, 429, 503]) {
      installFetchMock(
        async () =>
          new Response(JSON.stringify({ error: "nope" }), {
            status,
            headers: { "Content-Type": "application/json" },
          }),
      );
      const result = await new SSTApiAdapter().suggestMeals({
        shape: "either",
        date: "2026-08-03",
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.status).toBe(status);
    }
  });

  it("suggestMeals opts into a client timeout long enough for the server's own budget", async () => {
    // The handler budgets against a 29 s route ceiling and does six sequential
    // round trips before the model call. Giving up earlier still bills the user a
    // daily suggestion for an inference that reached the provider.
    let sawSignal = false;
    installFetchMock(async (_url, init) => {
      sawSignal = init?.signal != null;
      return new Response(
        JSON.stringify({
          data: {
            suggestions: [],
            emptyReason: "budget_exhausted",
            remaining: null,
            containsUnverified: false,
            partialEnforcementOnly: false,
            labelCheckRequired: true,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    await new SSTApiAdapter().suggestMeals({
      shape: "either",
      date: "2026-08-03",
    });
    expect(sawSignal).toBe(true);
  });
});

describe("Together own PREV query", () => {
  it("encodes bounded exercise IDs and original start on the authenticated own endpoint", async () => {
    const fetchMock = installFetchMock(
      async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const adapter = new SSTApiAdapter();
    adapter.setTokenProvider(async () => "own-token");
    expect(
      await adapter.getRecentSets({
        exerciseIds: ["squat", "press"],
        before: "2026-10-05T10:00:00Z",
      }),
    ).toEqual(ok([]));
    expect(fetchMock).toHaveBeenCalledWith(
      "http://test.local/sessions/recent-sets?exerciseIds=squat%2Cpress&before=2026-10-05T10%3A00%3A00Z",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer own-token" }),
      }),
    );
  });
});

describe("completed session summary opt-in", () => {
  it("preserves ordinary session reads and requests canonical summary fields explicitly", async () => {
    const summary = {
      id: "saved",
      userId: "owner",
      status: "completed",
      personalRecords: [],
      workoutsThisMonth: 7,
    };
    const fetchMock = installFetchMock(
      async () =>
        new Response(JSON.stringify({ data: summary }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const adapter = new SSTApiAdapter();
    await adapter.getSession("saved");
    const result = await adapter.getSession("saved", { summary: true });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "http://test.local/sessions/saved",
    );
    expect(String(fetchMock.mock.calls[1][0])).toBe(
      "http://test.local/sessions/saved?summary=true",
    );
    expect(result).toEqual({ ok: true, value: summary });
    expect(
      fetchMock.mock.calls.every(([, options]) => options?.method === "GET"),
    ).toBe(true);
  });
});

describe("SSTApiAdapter getClientSingleWorkouts (PER-140)", () => {
  it("GETs ?scope=single and unwraps { data: { assignments } }", async () => {
    const row = {
      assignmentId: "wa-1",
      workoutId: "w-1",
      name: "Core",
      estimatedDurationMinutes: null,
      dueDate: null,
      status: "assigned",
      isProgrammeOccurrence: false,
      occurrenceIndex: null,
      isSwapped: false,
    };
    const fetchMock = installFetchMock(
      async () =>
        new Response(JSON.stringify({ data: { assignments: [row] } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await new SSTApiAdapter().getClientSingleWorkouts("c-1");
    expect(result).toEqual({ ok: true, value: [row] });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "http://test.local/trainers/me/clients/c-1/workout-assignments?scope=single",
    );
  });

  it("passes a failure through", async () => {
    installFetchMock(
      async () =>
        new Response(JSON.stringify({ code: "not_your_client" }), {
          status: 403,
        }),
    );
    const result = await new SSTApiAdapter().getClientSingleWorkouts("c-1");
    expect(result.ok).toBe(false);
  });
});

describe("SSTApiAdapter.getCoachClientWeeklySummary (PER-128)", () => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });

  it("GETs the summary and stamps when it was read", async () => {
    const data = {
      state: "ready",
      summary: "s",
      coversDate: "2026-10-27",
      generatedAt: "2026-10-28T06:00:00.000Z",
      canManualRefresh: false,
      headline: "h",
      areas: [],
      ask: null,
      weekOfProgramme: null,
      refreshing: false,
    };
    const fetchMock = installFetchMock(async () => json({ data }));
    const result = await new SSTApiAdapter().getCoachClientWeeklySummary("c 1");
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "http://test.local/trainers/me/clients/c%201/ai-summary",
    );
    expect(fetchMock.mock.calls[0][1]?.method ?? "GET").toBe("GET");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject(data);
    expect(typeof result.value.readAt).toBe("string");
  });

  it("a 503 keeps its status but isn't a retryable server error", async () => {
    installFetchMock(async () => json({ error: "ai_unavailable" }, 503));
    const result = await new SSTApiAdapter().getCoachClientWeeklySummary("c-1");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.status).toBe(503);
    expect(result.error.code).toBe("unknown");
  });

  it("passes a refusal through", async () => {
    installFetchMock(async () => json({ error: "forbidden" }, 403));
    const result = await new SSTApiAdapter().getCoachClientWeeklySummary("c-1");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.status).toBe(403);
  });
});

describe("SSTApiAdapter.updateCoachSharing (PER-212)", () => {
  const AREAS = {
    workouts: true,
    food: true,
    body: false,
    habits: true,
    photos: false,
    sleep: true,
  };

  it("PUTs all six areas and the consent version to the relationship and unwraps the envelope", async () => {
    const fetchMock = installFetchMock(
      async () =>
        new Response(
          JSON.stringify({ data: { relationshipId: "rel 1", areas: AREAS } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    const result = await new SSTApiAdapter().updateCoachSharing(
      "rel 1",
      AREAS,
      "v2-2026-12",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({ relationshipId: "rel 1", areas: AREAS });
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/clients/me/relationships/rel%201/sharing",
    );
    expect(fetchMock.mock.calls[0][1]?.method).toBe("PUT");
    expect(JSON.parse(fetchMock.mock.calls[0][1]?.body as string)).toEqual({
      areas: AREAS,
      consentVersion: "v2-2026-12",
    });
  });

  it("a 404 (coaching ended) comes back as an error with its status", async () => {
    installFetchMock(
      async () =>
        new Response(JSON.stringify({ code: "not_found", message: "gone" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await new SSTApiAdapter().updateCoachSharing(
      "rel-1",
      AREAS,
      "v2-2026-12",
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.status).toBe(404);
  });
});

describe("the exercise reads' language (PER-246)", () => {
  afterEach(() => setCurrentLanguage("en"));

  const row = (names: { name: string; nameEn?: string }) => ({
    id: "bench",
    ...names,
    description: null,
    instructions: null,
    category: "strength",
    difficultyLevel: "beginner",
    primaryMuscles: [],
    secondaryMuscles: [],
    equipmentRequired: [],
    videoUrl: null,
    thumbnailUrl: null,
    createdBy: null,
  });
  /** Each read's `lang`, and the exercise it gave. */
  async function readAll(names: { name: string; nameEn?: string }) {
    const fetchMock = installFetchMock(async (input) =>
      Response.json({
        data: String(input).includes("/exercises/bench")
          ? row(names)
          : {
              data: [row(names)],
              meta: { total: 1, offset: 0, limit: 20 },
            },
      }),
    );
    const adapter = new SSTApiAdapter();
    const list = await adapter.getExercises(undefined, 0, 20);
    const search = await adapter.searchExercises("bench");
    const one = await adapter.getExercise("bench");
    return {
      lang: fetchMock.mock.calls.map(([url]) =>
        new URL(String(url)).searchParams.get("lang"),
      ),
      read: [
        list.ok && list.value.data[0],
        search.ok && search.value.data[0],
        one.ok && one.value,
      ],
    };
  }

  it("asks for German and keeps the English name beside it", async () => {
    setCurrentLanguage("de");
    const names = { name: "Bankdrücken", nameEn: "Bench Press" };
    const { lang, read } = await readAll(names);
    expect(lang).toEqual(["de", "de", "de"]);
    for (const exercise of read) expect(exercise).toMatchObject(names);
  });

  it("asks for no language in English, as before", async () => {
    const { lang, read } = await readAll({ name: "Bench Press" });
    expect(lang).toEqual([null, null, null]);
    for (const exercise of read) expect(exercise).not.toHaveProperty("nameEn");
  });

  it("words a failure in the language on screen", async () => {
    installFetchMock(async () => new Response("{}", { status: 500 }));
    const message = async () => {
      const result = await new SSTApiAdapter().getExercise("bench");
      return !result.ok && result.error.message;
    };
    expect(await message()).toBe("Request failed");
    setCurrentLanguage("de");
    expect(await message()).toBe("Anfrage fehlgeschlagen");
  });

  it("reads the language a refresh started in, whatever is on screen", async () => {
    const fetchMock = installFetchMock(async () =>
      Response.json({
        data: { data: [], meta: { total: 0, offset: 0, limit: 1 } },
      }),
    );
    await new SSTApiAdapter().getExercises(undefined, 0, 1, "de");
    expect(String(fetchMock.mock.calls[0][0])).toContain("lang=de");
  });
});
