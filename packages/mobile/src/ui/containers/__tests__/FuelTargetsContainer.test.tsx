import { act, render, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { ProfilePageData } from "@/domain/models/profilePage";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useFuelSheets } from "@/state/fuel-sheets";
import type { FuelTargetsPresenterProps } from "@/ui/presenters/FuelTargetsPresenter";
import { logMeasurementCommand } from "@/application/commands/log-measurement.command";
import { WeighInSheetContainer } from "../WeighInSheetContainer";
import { FuelTargetsContainer } from "../FuelTargetsContainer";
import { settleDelay } from "../../../../__tests__/settle";

const mockProbe: { last: FuelTargetsPresenterProps | null } = { last: null };
jest.mock("@/ui/presenters/FuelTargetsPresenter", () => ({
  FuelTargetsPresenter: (props: FuelTargetsPresenterProps) => {
    mockProbe.last = props;
    return null;
  },
}));
const mockMealprintGate = { allowed: true };
jest.mock("@/ui/hooks/useMealprintGate", () => ({
  useMealprintGate: () => mockMealprintGate,
}));

const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, push: mockPush }),
}));

// The container fires an inline `processSyncQueue` drain after Save
// (offline-first: optimistic cache + queue, drain for immediacy). That drain
// calls global fetch — stub it so the drain resolves cleanly.
const mockFetch = jest.fn();
mockFetch.mockResolvedValue({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
});
(globalThis as Record<string, unknown>).fetch = mockFetch;

const SESSION: AuthSession = {
  accessToken: "t",
  refreshToken: "r",
  userId: "user-1",
  email: "alex@example.com",
  expiresAt: Date.now() + 60_000,
};

function makeProfilePagePayload(
  overrides: Partial<ProfilePageData["profile"]> = {},
): ProfilePageData {
  return {
    profile: {
      id: "user-1",
      fullName: "Alex",
      email: "alex@example.com",
      username: null,
      avatarUrl: null,
      role: "user",
      fitnessLevel: "intermediate",
      dateOfBirth: "1996-01-15",
      gender: "male",
      heightCm: 178,
      weightKg: 79.8,
      weightUnit: "kg",
      heightUnit: "cm",
      isProfilePublic: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      ...overrides,
    },
    subscription: {
      tierName: null,
      tierDisplayName: null,
      status: null,
      isFreeTier: true,
      isTrainerTier: false,
      expiresAt: null,
      cancelledAt: null,
      workoutLimit: null,
      isUnlimited: false,
    },
    stats: { workoutsCompleted: 0 },
    recentAchievements: [],
    activeTrainers: [],
    pendingTrainerRequests: [],
  };
}

function makeAdapters(): {
  adapters: Adapters;
  api: InMemoryApiAdapter;
  storage: InMemoryStorageAdapter;
} {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const auth = {
    getSession: jest.fn(async () => ok(SESSION)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(SESSION);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  return {
    api,
    storage,
    adapters: {
      api,
      auth,
      storage,
      health: {} as Adapters["health"],
      notifications: {} as Adapters["notifications"],
      netInfo: {} as Adapters["netInfo"],
    },
  };
}

describe("FuelTargetsContainer", () => {
  beforeEach(() => {
    mockProbe.last = null;
    mockBack.mockClear();
    mockPush.mockClear();
    mockFetch.mockClear();
    mockMealprintGate.allowed = true;
  });

  it("hides the Mealprint preferences entry after entitlement loss", async () => {
    mockMealprintGate.allowed = false;
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());

    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );

    await waitFor(() =>
      expect(mockProbe.last?.showFoodPreferences).toBe(false),
    );
  });

  it("derives age/gender/height from the profile and computes a live kcal target", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );

    await waitFor(() => expect(mockProbe.last?.age).not.toBeNull());
    expect(mockProbe.last?.gender).toBe("male");
    expect(mockProbe.last?.heightCm).toBe(178);
    // No cached body-trend in this fixture — falls back to the (currently
    // unused-by-any-write-path) profile.weightKg snapshot.
    expect(mockProbe.last?.weightKg).toBe(79.8);
    // Complete profile (male/age/height/weight) + default moderate activity +
    // maintain goal → a real, non-null kcal target.
    expect(mockProbe.last?.kcal).not.toBeNull();
    expect(mockProbe.last?.macroGrams).not.toBeNull();
  });

  it("uses the latest logged body-measurement weight over the stale profile snapshot", async () => {
    // Regression: weigh-ins (Home / weigh-in sheet) only ever write to
    // cached_body_trend, never back onto profile.weightKg — so Fuel Targets
    // must read the same source Home does, not the profile field.
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage(
      "user-1",
      makeProfilePagePayload({ weightKg: 79.8 }),
    );
    storage.cacheBodyTrend("user-1", [
      { date: "2026-06-01", weightKg: 80.5, bodyFat: null },
      { date: "2026-06-10", weightKg: 78.2, bodyFat: null },
    ]);
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );

    await waitFor(() => expect(mockProbe.last?.weightKg).toBe(78.2));
  });

  it("falls back to the profile snapshot when the latest measurement has no weight (body-fat-only log)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage(
      "user-1",
      makeProfilePagePayload({ weightKg: 79.8 }),
    );
    storage.cacheBodyTrend("user-1", [
      { date: "2026-06-01", weightKg: 80.5, bodyFat: null },
      { date: "2026-06-10", weightKg: null, bodyFat: 18 },
    ]);
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );

    // Skips the weight-less latest point and uses the most recent point
    // that actually has a weight, rather than falling all the way back to
    // the profile snapshot.
    await waitFor(() => expect(mockProbe.last?.weightKg).toBe(80.5));
  });

  it("shows null kcal/macros when the profile is incomplete (no gender set)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage(
      "user-1",
      makeProfilePagePayload({ gender: null }),
    );
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );

    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    expect(mockProbe.last?.gender).toBeNull();
    expect(mockProbe.last?.kcal).toBeNull();
    expect(mockProbe.last?.macroGrams).toBeNull();
  });

  it("recomputes tdee/kcal live when the activity level changes", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.tdee).not.toBeNull());
    const moderateTdee = mockProbe.last!.tdee!;

    await act(async () => {
      mockProbe.last?.onActivityChange("athlete");
    });
    expect(mockProbe.last?.activityId).toBe("athlete");
    // Athlete multiplier (1.9) > moderate (1.55) for the same BMR.
    expect(mockProbe.last!.tdee!).toBeGreaterThan(moderateTdee);
  });

  it("surfaces the trainer-attribution name from an existing coach-set target", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    api.nutritionTarget = {
      userId: "user-1",
      dailyKcal: 2200,
      proteinG: 165,
      carbsG: 220,
      fatG: 61,
      waterCups: 10,
      preset: "custom",
      setByUserId: "coach-1",
      setByName: "Coach Bradley",
      updatedAt: "2026-06-01T00:00:00.000Z",
    };
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() =>
      expect(mockProbe.last?.trainerName).toBe("Coach Bradley"),
    );
  });

  it("has no trainer attribution when no target exists", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    expect(mockProbe.last?.trainerName).toBeNull();
  });

  it("hydrates the water goal from an existing target once (a later refresh doesn't clobber a user edit)", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    api.nutritionTarget = {
      userId: "user-1",
      dailyKcal: 2200,
      proteinG: 165,
      carbsG: 220,
      fatG: 61,
      waterCups: 10,
      preset: "custom",
      setByUserId: null,
      setByName: null,
      updatedAt: "2026-06-01T00:00:00.000Z",
    };
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.waterCups).toBe(10));

    await act(async () => {
      mockProbe.last?.onWaterCupsChange(12);
    });
    expect(mockProbe.last?.waterCups).toBe(12);
  });

  it("does not clobber a mid-flight water-goal edit when a cache-miss fetch later resolves with an existing target", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    // No cached target on mount (cache-miss) — target.data is null until
    // the background fetch resolves, so the default (8) renders first.
    api.nutritionTarget = {
      userId: "user-1",
      dailyKcal: 2200,
      proteinG: 165,
      carbsG: 220,
      fatG: 61,
      waterCups: 10,
      preset: "custom",
      setByUserId: null,
      setByName: null,
      updatedAt: "2026-06-01T00:00:00.000Z",
    };
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    expect(mockProbe.last?.waterCups).toBe(8);

    // The user edits while the background fetch is still in flight (before
    // it resolves with the existing target's waterCups: 10).
    await act(async () => {
      mockProbe.last?.onWaterCupsChange(12);
    });
    expect(mockProbe.last?.waterCups).toBe(12);

    // The fetch now resolves — the user's edit must win, not the fetched 10.
    await waitFor(() => expect(mockProbe.last?.trainerName).toBeNull());
    expect(mockProbe.last?.waterCups).toBe(12);
  });

  it("still hydrates the water goal from a cache-miss fetch when the user hasn't edited it yet", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    api.nutritionTarget = {
      userId: "user-1",
      dailyKcal: 2200,
      proteinG: 165,
      carbsG: 220,
      fatG: 61,
      waterCups: 10,
      preset: "custom",
      setByUserId: null,
      setByName: null,
      updatedAt: "2026-06-01T00:00:00.000Z",
    };
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    expect(mockProbe.last?.waterCups).toBe(8);
    await waitFor(() => expect(mockProbe.last?.waterCups).toBe(10));
  });

  it("defaults the water goal to 8 cups when no target exists", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    expect(mockProbe.last?.waterCups).toBe(8);
  });

  it("switching into Custom mode snapshots the previous preset's split; sliders then update it independently (no rebalance)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.macroMode).toBe("recommended"));

    await act(async () => {
      mockProbe.last?.onMacroModeChange("high_protein");
    });
    expect(mockProbe.last?.macroSplit).toEqual({
      proteinPct: 40,
      carbsPct: 30,
      fatPct: 30,
    });

    await act(async () => {
      mockProbe.last?.onMacroModeChange("custom");
    });
    // Custom starts from 'high_protein's values, not some other stale default.
    expect(mockProbe.last?.macroSplit).toEqual({
      proteinPct: 40,
      carbsPct: 30,
      fatPct: 30,
    });

    await act(async () => {
      mockProbe.last?.onProteinPctChange(60);
    });
    // Protein moves alone — carbs/fat untouched (no auto-rebalance).
    expect(mockProbe.last?.macroSplit).toEqual({
      proteinPct: 60,
      carbsPct: 30,
      fatPct: 30,
    });

    await act(async () => {
      mockProbe.last?.onCarbsPctChange(10);
    });
    await act(async () => {
      mockProbe.last?.onFatPctChange(30);
    });
    // Each slider updates only its own field.
    expect(mockProbe.last?.macroSplit).toEqual({
      proteinPct: 60,
      carbsPct: 10,
      fatPct: 30,
    });
  });

  it("onOpenProfile routes to Edit Profile", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    await act(async () => {
      mockProbe.last?.onOpenProfile?.();
    });
    expect(mockPush).toHaveBeenCalledWith("/(app)/profile/edit");
  });

  it("withholds both routes out of the journey on the onboarding mount", async () => {
    // Pushing into `(app)` from `(onboarding)` unmounts the journey and
    // discards HabitSetupContainer's unsaved habit draft — the exact bug the
    // detour route exists to avoid, so the links must not merely be
    // redirected, they must not be offered.
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer onboarding />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());

    expect(mockProbe.last?.onOpenProfile).toBeUndefined();
    expect(mockProbe.last?.showFoodPreferences).toBe(false);

    await act(async () => {
      mockProbe.last?.onOpenFoodPreferences();
    });
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("onCancel routes back", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    await act(async () => {
      mockProbe.last?.onCancel();
    });
    expect(mockBack).toHaveBeenCalled();
  });

  it("left while saving: doesn't leave the page opened next", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    const view = render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.kcal).not.toBeNull());
    mockBack.mockClear();
    act(() => void mockProbe.last?.onSave());
    view.unmount();
    await settleDelay(50);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("Save PUTs the live-computed kcal/macros/water and routes back", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.kcal).not.toBeNull());
    const { kcal, macroGrams, waterCups, macroMode } = mockProbe.last!;

    const revBefore = useFuelSheets.getState().rev;
    await act(async () => {
      await mockProbe.last?.onSave();
    });

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    // Signals the Fuel screen to re-read the new target on return (Defect #3).
    expect(useFuelSheets.getState().rev).toBeGreaterThan(revBefore);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(String(url)).toContain("/nutrition/targets");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({
      dailyKcal: kcal,
      proteinG: macroGrams!.proteinG,
      carbsG: macroGrams!.carbsG,
      fatG: macroGrams!.fatG,
      waterCups,
      preset: macroMode,
    });
  });

  it("does not save when the profile is incomplete (container-level guard; presenter also disables Save via canSave)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage(
      "user-1",
      makeProfilePagePayload({ gender: null }),
    );
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.kcal).toBeNull());

    await act(async () => {
      await mockProbe.last?.onSave();
    });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("does not save when the macro split doesn't sum to 100 (write-boundary guard, independent of the presenter's disabled Save button)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.kcal).not.toBeNull());

    await act(async () => {
      mockProbe.last?.onMacroModeChange("custom");
    });
    await act(async () => {
      mockProbe.last?.onProteinPctChange(50);
    });
    await act(async () => {
      mockProbe.last?.onCarbsPctChange(50);
    });
    // proteinPct 50 + carbsPct 50 + fatPct 25 (unchanged) = 125, not 100.
    expect(mockProbe.last?.macroSplit).toEqual({
      proteinPct: 50,
      carbsPct: 50,
      fatPct: 25,
    });

    await act(async () => {
      // Bypasses the presenter's own disabled-Save gate entirely — this
      // asserts the container's write boundary rejects it independently.
      await mockProbe.last?.onSave();
    });
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockBack).not.toHaveBeenCalled();
  });

  // ── Manual calorie mode ───────────────────────────────────────────────────

  it("switching to manual seeds the input from the live calculated kcal", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.kcal).not.toBeNull());
    const calculatedKcal = mockProbe.last!.kcal!;

    await act(async () => {
      mockProbe.last?.onCalorieModeChange("manual");
    });
    expect(mockProbe.last?.calorieMode).toBe("manual");
    expect(mockProbe.last?.manualKcalText).toBe(String(calculatedKcal));
    // Seeded value is in range → preview kcal sticks, tdee is gone.
    expect(mockProbe.last?.kcal).toBe(calculatedKcal);
    expect(mockProbe.last?.tdee).toBeNull();
  });

  it("manual mode works with an INCOMPLETE profile (the calculator's blocker doesn't apply)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage(
      "user-1",
      makeProfilePagePayload({ gender: null }),
    );
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    expect(mockProbe.last?.kcal).toBeNull(); // calculator can't produce one

    await act(async () => {
      mockProbe.last?.onCalorieModeChange("manual");
    });
    await act(async () => {
      mockProbe.last?.onManualKcalTextChange("2200");
    });
    expect(mockProbe.last?.kcal).toBe(2200);
    expect(mockProbe.last?.macroGrams).not.toBeNull();
  });

  it("a user-typed manual kcal survives toggling back to the calculator and back again", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.kcal).not.toBeNull());

    await act(async () => {
      mockProbe.last?.onCalorieModeChange("manual");
    });
    await act(async () => {
      mockProbe.last?.onManualKcalTextChange("1800");
    });
    await act(async () => {
      mockProbe.last?.onCalorieModeChange("calculated");
    });
    await act(async () => {
      mockProbe.last?.onCalorieModeChange("manual");
    });
    // NOT re-seeded from the calculator — the typed value wins.
    expect(mockProbe.last?.manualKcalText).toBe("1800");
    expect(mockProbe.last?.kcal).toBe(1800);
  });

  it("Save in manual mode PUTs the typed kcal with split-derived macros; out-of-range is blocked at the write boundary", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.kcal).not.toBeNull());

    await act(async () => {
      mockProbe.last?.onCalorieModeChange("manual");
    });
    await act(async () => {
      mockProbe.last?.onManualKcalTextChange("120"); // below MANUAL_KCAL_MIN
    });
    expect(mockProbe.last?.kcal).toBeNull();
    await act(async () => {
      await mockProbe.last?.onSave();
    });
    expect(mockFetch).not.toHaveBeenCalled();

    await act(async () => {
      mockProbe.last?.onManualKcalTextChange("2,600");
    });
    await act(async () => {
      mockProbe.last?.onMacroModeChange("high_protein");
    });
    const { macroGrams, waterCups } = mockProbe.last!;
    await act(async () => {
      await mockProbe.last?.onSave();
    });
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(String(url)).toContain("/nutrition/targets");
    expect(JSON.parse(init.body)).toEqual({
      dailyKcal: 2600,
      proteinG: macroGrams!.proteinG,
      carbsG: macroGrams!.carbsG,
      fatG: macroGrams!.fatG,
      waterCups,
      preset: "high_protein",
    });
  });
});

it("completes missing calculator inputs in onboarding without losing the target draft", async () => {
  const { adapters, storage } = makeAdapters();
  storage.cacheProfilePage(
    "user-1",
    makeProfilePagePayload({
      dateOfBirth: null,
      gender: null,
      heightCm: null,
      weightKg: null,
    }),
  );
  render(
    <AdapterProvider adapters={adapters}>
      <FuelTargetsContainer onboarding />
    </AdapterProvider>,
  );
  await waitFor(() => expect(mockProbe.last?.isLoadingInitial).toBe(false));
  expect(mockProbe.last?.kcal).toBeNull();
  act(() => mockProbe.last?.onGoalChange(-10));
  act(() => mockProbe.last?.onWaterCupsChange(12));
  for (const [field, value] of [
    ["age", "1990-01-01"],
    ["gender", "female"],
    ["height", "170"],
  ] as const) {
    act(() => mockProbe.last?.onEditProfileField?.(field));
    const editor = () =>
      (
        mockProbe.last?.profileEditor as React.ReactElement<
          import("@/ui/presenters/FuelProfileEditor").FuelProfileEditorProps
        >
      ).props;
    act(() => editor().onChange(value));
    await act(async () => editor().onSave());
    expect(mockProbe.last?.profileEditor).toBeUndefined();
  }
  act(() => mockProbe.last?.onEditProfileField?.("weight"));
  const sheet = mockProbe.last?.profileEditor as React.ReactElement<
    import("../WeighInSheetContainer").WeighInSheetContainerProps
  >;
  expect(sheet.type).toBe(WeighInSheetContainer);
  expect(sheet.props.visible).toBe(true);
  act(() => {
    expect(
      logMeasurementCommand(
        { storage, userId: "user-1", day: "2026-09-21" },
        { weightKg: 70 },
      ).ok,
    ).toBe(true);
    sheet.props.onSaved?.();
    sheet.props.onClose?.();
  });
  expect(mockProbe.last?.profileEditor).toBeUndefined();
  expect(mockProbe.last?.kcal).not.toBeNull();
  expect(mockProbe.last?.goal).toBe(-10);
  expect(mockProbe.last?.waterCups).toBe(12);
  expect(mockProbe.last?.weightKg).toBe(70);
  expect(mockPush).not.toHaveBeenCalled();
});

it("updates the visible height unit immediately after quick-fill saves", async () => {
  const { adapters, storage } = makeAdapters();
  storage.cacheProfilePage("user-1", makeProfilePagePayload());
  render(
    <AdapterProvider adapters={adapters}>
      <FuelTargetsContainer />
    </AdapterProvider>,
  );
  await waitFor(() => expect(mockProbe.last?.isLoadingInitial).toBe(false));
  act(() => mockProbe.last?.onEditProfileField?.("height"));
  const editor = () =>
    (
      mockProbe.last?.profileEditor as React.ReactElement<
        import("@/ui/presenters/FuelProfileEditor").FuelProfileEditorProps
      >
    ).props;
  act(() => editor().onHeightFormatChange?.("ftin"));
  act(() => editor().onChange("5"));
  act(() => editor().onChange("10", true));
  await act(async () => editor().onSave());
  expect(mockProbe.last?.heightUnit).toBe("ftin");
  expect(mockProbe.last?.heightCm).toBeCloseTo(177.8);
});

describe("FuelTargetsContainer — reopening restores the calculator (PER-97)", () => {
  const store = new Map<string, string>();
  const getItem = AsyncStorage.getItem as jest.Mock;
  const setItem = AsyncStorage.setItem as jest.Mock;

  beforeEach(() => {
    store.clear();
    mockProbe.last = null;
    mockBack.mockClear();
    mockFetch.mockClear();
    getItem.mockImplementation(async (k: string) => store.get(k) ?? null);
    setItem.mockImplementation(async (k: string, v: string) => {
      store.set(k, v);
    });
  });
  afterEach(() => {
    getItem.mockImplementation(async () => null);
    setItem.mockImplementation(async () => undefined);
  });

  it("offers Save when no target is saved yet, since the numbers shown aren't stored (PER-242)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.hasChanges).toBe(true));
  });

  it("offers no Save on reopening a saved target, until something changes (PER-242)", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    const open = () =>
      render(
        <AdapterProvider adapters={adapters}>
          <FuelTargetsContainer />
        </AdapterProvider>,
      );
    const first = open();
    await waitFor(() => expect(mockProbe.last?.kcal).not.toBeNull());
    act(() => mockProbe.last?.onActivityChange("very"));
    expect(mockProbe.last?.hasChanges).toBe(true);
    await act(async () => {
      await mockProbe.last?.onSave();
    });
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    first.unmount();
    // The server has it now too.
    api.nutritionTarget = storage.getCachedNutritionTarget("user-1");
    expect(api.nutritionTarget).not.toBeNull();

    mockProbe.last = null as FuelTargetsPresenterProps | null;
    const second = open();
    await waitFor(() => expect(mockProbe.last?.activityId).toBe("very"));
    await act(async () => {});
    expect(mockProbe.last?.hasChanges).toBe(false);
    act(() => mockProbe.last?.onWaterCupsChange(9));
    expect(mockProbe.last?.hasChanges).toBe(true);
    second.unmount();

    // A weigh-in since then moves the calculated numbers off the saved ones,
    // but it isn't a change made here.
    storage.cacheProfilePage(
      "user-1",
      makeProfilePagePayload({ weightKg: 90 }),
    );
    mockProbe.last = null as FuelTargetsPresenterProps | null;
    open();
    await waitFor(() => expect(mockProbe.last?.activityId).toBe("very"));
    await act(async () => {});
    expect(mockProbe.last?.kcal).not.toBe(api.nutritionTarget?.dailyKcal);
    expect(mockProbe.last?.hasChanges).toBe(false);
  });

  describe("a target this device's calculator didn't set (PER-242)", () => {
    const openOn = async (setBy: { id: string; name: string } | null) => {
      const { adapters, api, storage } = makeAdapters();
      storage.cacheProfilePage("user-1", makeProfilePagePayload());
      api.nutritionTarget = {
        userId: "user-1",
        dailyKcal: 1975,
        proteinG: 171,
        carbsG: 203,
        fatG: 53,
        waterCups: 8,
        preset: null,
        setByUserId: setBy?.id ?? null,
        setByName: setBy?.name ?? null,
        updatedAt: "2026-10-01T00:00:00.000Z",
      };
      render(
        <AdapterProvider adapters={adapters}>
          <FuelTargetsContainer />
        </AdapterProvider>,
      );
      await waitFor(() =>
        expect(storage.getCachedNutritionTarget("user-1")).not.toBeNull(),
      );
      await act(async () => {});
      // The numbers on screen do differ from the saved ones.
      expect(mockProbe.last?.kcal).not.toBeNull();
      expect(mockProbe.last?.kcal).not.toBe(1975);
      return { storage };
    };
    const savedKcal = (storage: InMemoryStorageAdapter) =>
      storage.getCachedNutritionTarget("user-1")?.dailyKcal;

    it.each([
      ["coach-set", { id: "coach-1", name: "Jordan" }],
      ["saved on another device or by hand", null],
    ])("%s: no Save, and no write, until an edit", async (_name, setBy) => {
      const { storage } = await openOn(setBy);
      expect(mockProbe.last?.trainerName).toBe(setBy?.name ?? null);
      expect(mockProbe.last?.hasChanges).toBe(false);

      await act(async () => {
        await mockProbe.last?.onSave();
      });
      expect(savedKcal(storage)).toBe(1975);
      expect(mockBack).not.toHaveBeenCalled();

      act(() => mockProbe.last?.onGoalChange(-10));
      expect(mockProbe.last?.hasChanges).toBe(true);
      const kcal = mockProbe.last?.kcal;
      await act(async () => {
        await mockProbe.last?.onSave();
      });
      expect(savedKcal(storage)).toBe(kcal);
    });

    it("your details count as an edit once saved, not when opened", async () => {
      await openOn(null);
      act(() => mockProbe.last?.onEditProfileField?.("height"));
      const editor = () =>
        (
          mockProbe.last?.profileEditor as React.ReactElement<
            import("@/ui/presenters/FuelProfileEditor").FuelProfileEditorProps
          >
        ).props;
      act(() => editor().onChange("190"));
      expect(mockProbe.last?.hasChanges).toBe(false);
      await act(async () => editor().onSave());
      expect(mockProbe.last?.hasChanges).toBe(true);
    });

    it("so does a weigh-in logged from this screen", async () => {
      await openOn(null);
      act(() => mockProbe.last?.onEditProfileField?.("weight"));
      const sheet = mockProbe.last?.profileEditor as React.ReactElement<
        import("../WeighInSheetContainer").WeighInSheetContainerProps
      >;
      expect(mockProbe.last?.hasChanges).toBe(false);
      act(() => sheet.props.onSaved?.());
      expect(mockProbe.last?.hasChanges).toBe(true);
    });
  });

  it("a target that couldn't be loaded isn't taken for no target (PER-242)", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    const read = jest.spyOn(api, "getNutritionTarget").mockResolvedValue({
      ok: false,
      // Not retried, so the read settles with its error straight away.
      error: { kind: "api", code: "unauthorized", message: "signed out" },
    });
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(read).toHaveBeenCalled());
    await act(async () => {});
    expect(read).toHaveBeenCalledTimes(1);
    expect(mockProbe.last?.kcal).not.toBeNull();
    expect(mockProbe.last?.hasChanges).toBe(false);

    await act(async () => {
      await mockProbe.last?.onSave();
    });
    expect(storage.getCachedNutritionTarget("user-1")).toBeNull();
    expect(mockBack).not.toHaveBeenCalled();

    act(() => mockProbe.last?.onWaterCupsChange(9));
    expect(mockProbe.last?.hasChanges).toBe(true);
  });

  it("reopens on the activity, goal, macro mode and split saved last time", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    const first = render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.kcal).not.toBeNull());
    act(() => mockProbe.last?.onActivityChange("very"));
    act(() => mockProbe.last?.onGoalChange(-0.5));
    act(() => mockProbe.last?.onMacroModeChange("high_protein"));
    act(() => mockProbe.last?.onMacroModeChange("custom"));
    act(() => mockProbe.last?.onProteinPctChange(45));
    act(() => mockProbe.last?.onCarbsPctChange(25));
    const savedKcal = mockProbe.last?.kcal;
    await act(async () => {
      await mockProbe.last?.onSave();
    });
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    first.unmount();

    // Forget the first mount's props so the asserts below read the reopen.
    mockProbe.last = null as FuelTargetsPresenterProps | null;
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.activityId).toBe("very"));
    expect(mockProbe.last?.goal).toBe(-0.5);
    expect(mockProbe.last?.macroMode).toBe("custom");
    expect(mockProbe.last?.macroSplit).toEqual({
      proteinPct: 45,
      carbsPct: 25,
      fatPct: 30,
    });
    expect(mockProbe.last?.calorieMode).toBe("calculated");
    expect(mockProbe.last?.kcal).toBe(savedKcal);
  });

  it("reopens in manual mode with the typed calories", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    const first = render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.kcal).not.toBeNull());
    act(() => mockProbe.last?.onCalorieModeChange("manual"));
    act(() => mockProbe.last?.onManualKcalTextChange("2450"));
    await act(async () => {
      await mockProbe.last?.onSave();
    });
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    first.unmount();

    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.calorieMode).toBe("manual"));
    expect(mockProbe.last?.manualKcalText).toBe("2450");
    expect(mockProbe.last?.kcal).toBe(2450);
  });

  it("without a device record, restores the saved target's preset", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    api.nutritionTarget = {
      userId: "user-1",
      dailyKcal: 2600,
      proteinG: 260,
      carbsG: 195,
      fatG: 87,
      waterCups: 8,
      preset: "high_protein",
      setByUserId: null,
      setByName: null,
      updatedAt: "2026-10-01T00:00:00.000Z",
    };
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.macroMode).toBe("high_protein"));
    expect(mockProbe.last?.activityId).toBe("moderate");
  });

  it("never overwrites a choice made before the saved inputs load", async () => {
    store.set(
      "persistence.fuel.calculator.v1:user-1",
      JSON.stringify({
        activityId: "athlete",
        goal: 0.5,
        calorieMode: "calculated",
        manualKcalText: "",
        macroMode: "low_carb",
        customSplit: { proteinPct: 30, carbsPct: 40, fatPct: 30 },
      }),
    );
    let release: () => void = () => {};
    getItem.mockImplementation(
      (k: string) =>
        new Promise((resolve) => {
          release = () => resolve(store.get(k) ?? null);
        }),
    );
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage("user-1", makeProfilePagePayload());
    render(
      <AdapterProvider adapters={adapters}>
        <FuelTargetsContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(mockProbe.last?.kcal).not.toBeNull());
    act(() => mockProbe.last?.onActivityChange("light"));
    await act(async () => {
      release();
    });
    expect(mockProbe.last?.activityId).toBe("light");
    expect(mockProbe.last?.macroMode).toBe("recommended");
  });
});
