import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { ProfilePageData } from "@/domain/models/profilePage";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { StubHealthAdapter } from "@/adapters/health";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { WeighInSheetContainer } from "../WeighInSheetContainer";
import { useHomeSheets } from "@/state/home-sheets";

function makeProfilePagePayload(
  overrides: Partial<ProfilePageData["profile"]> = {},
): ProfilePageData {
  return {
    profile: {
      id: "user-1",
      fullName: "Brad Simms",
      email: "brad@example.com",
      username: null,
      avatarUrl: null,
      role: "user",
      fitnessLevel: "intermediate",
      dateOfBirth: null,
      gender: null,
      heightCm: null,
      weightKg: null,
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

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

const mockFetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));
(globalThis as Record<string, unknown>).fetch = mockFetch;

// PER-266: where a quick-action log goes; the move has its own tests.
const mockShowLoggedWeight = jest.fn();
jest.mock("@/ui/navigation/showLogged", () => ({
  showLoggedWeight: () => mockShowLoggedWeight(),
}));

const USER = "user-1";

function makeAdapters(): {
  adapters: Adapters;
  storage: InMemoryStorageAdapter;
} {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "u@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  return {
    storage,
    adapters: {
      api,
      auth,
      storage,
      health: new StubHealthAdapter(),
      notifications: {} as Adapters["notifications"],
      netInfo: {} as Adapters["netInfo"],
    },
  };
}

describe("WeighInSheetContainer", () => {
  // Root-mounted now: open-state comes from the store, not props.
  beforeEach(() => {
    useHomeSheets.setState({
      sheet: "weighIn",
      measurementContext: "weight",
      measurementOrigin: "home",
      habitsRev: 0,
      measurementsRev: 0,
    });
  });
  beforeEach(() => mockFetch.mockClear());

  it.each([
    ["quickActions", 1],
    ["home", 0],
    ["history", 0],
  ] as const)(
    "shows weight history after a save from %s: %s time(s) (PER-266)",
    async (origin, moves) => {
      mockShowLoggedWeight.mockClear();
      useHomeSheets.setState({ measurementOrigin: origin });
      const { adapters, storage } = makeAdapters();
      const { getByTestId } = renderWithTheme(
        <AdapterProvider adapters={adapters}>
          <WeighInSheetContainer />
        </AdapterProvider>,
      );
      await act(async () => {
        fireEvent.press(getByTestId("weigh-in-save"));
      });
      await waitFor(() => expect(useHomeSheets.getState().sheet).toBeNull());
      expect(mockShowLoggedWeight).toHaveBeenCalledTimes(moves);
      // What weight history reads, before any network.
      expect(storage.getCachedBodyTrend(USER)?.length).toBe(1);
    },
  );

  it("moves nobody who closed the sheet before the save landed (PER-266)", async () => {
    mockShowLoggedWeight.mockClear();
    useHomeSheets.setState({ measurementOrigin: "quickActions" });
    const { adapters } = makeAdapters();
    const { getByTestId } = renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <WeighInSheetContainer />
      </AdapterProvider>,
    );
    await act(async () => {
      fireEvent.press(getByTestId("weigh-in-save"));
      useHomeSheets.getState().close();
    });
    expect(mockShowLoggedWeight).not.toHaveBeenCalled();
  });

  it("logs the weigh-in and closes on save", async () => {
    const { adapters } = makeAdapters();
    const { getByTestId } = renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <WeighInSheetContainer />
      </AdapterProvider>,
    );
    fireEvent.press(getByTestId("weigh-in-save"));
    // Save → useLogMeasurement (optimistic append + queue + drain) → close.
    // The optimistic body-trend write itself is unit-tested in
    // log-measurement.command.test (06.6); here we prove the container wiring.
    await waitFor(() => expect(useHomeSheets.getState().sheet).toBeNull());
  });

  it("prefills weight (lb→kg) + body fat from Apple Health and writes both back on save", async () => {
    const { adapters } = makeAdapters();
    const writeBodyWeight = jest.fn(async () => ok(undefined));
    const writeBodyFat = jest.fn(async () => ok(undefined));
    Object.assign(adapters.health, {
      getLatestBodyWeight: async () =>
        ok({ value: 176, unit: "lbs" as const, date: "2026-06-10T07:00:00Z" }),
      getLatestBodyFat: async () =>
        ok({ value: 18.5, date: "2026-06-10T07:00:00Z" }),
      writeBodyWeight,
      writeBodyFat,
    });
    const { getByTestId } = renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <WeighInSheetContainer />
      </AdapterProvider>,
    );
    // 176 lb → ~79.8 kg, displayed in kg.
    await waitFor(() =>
      expect(getByTestId("weigh-in-input").props.value).toBe("79.8"),
    );
    expect(getByTestId("weigh-in-bodyfat-input").props.value).toBe("18.5");

    fireEvent.press(getByTestId("weigh-in-save"));
    await waitFor(() => expect(useHomeSheets.getState().sheet).toBeNull());
    // Weight written in kg; body fat as the 0..100 percentage (adapter converts
    // to HealthKit's fraction).
    expect(writeBodyWeight).toHaveBeenCalledWith(
      expect.closeTo(79.8, 1),
      expect.any(Date),
    );
    expect(writeBodyFat).toHaveBeenCalledWith(18.5, expect.any(Date));
  });

  it("defaults the unit toggle to lb when the profile's weightUnit is lb", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage(
      USER,
      makeProfilePagePayload({ weightUnit: "lb" }),
    );
    const { getByTestId } = renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <WeighInSheetContainer />
      </AdapterProvider>,
    );
    // No prefill/history in this fixture, so the canonical weight is the
    // default 80kg — displayed in lb (176.4) once the profile's imperial
    // preference has seeded the toggle. Displayed in kg (80.0) would mean
    // the wiring never took effect.
    await waitFor(() =>
      expect(getByTestId("weigh-in-input").props.value).toBe("176.4"),
    );
  });

  it("defaults the unit toggle to kg when the profile's weightUnit is kg (unchanged)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheProfilePage(
      USER,
      makeProfilePagePayload({ weightUnit: "kg" }),
    );
    const { getByTestId } = renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <WeighInSheetContainer />
      </AdapterProvider>,
    );
    await waitFor(() =>
      expect(getByTestId("weigh-in-input").props.value).toBe("80.0"),
    );
  });

  it("does not write to Apple Health when the log is rejected", async () => {
    const { adapters } = makeAdapters();
    const writeBodyWeight = jest.fn(async () => ok(undefined));
    const writeBodyFat = jest.fn(async () => ok(undefined));
    Object.assign(adapters.health, { writeBodyWeight, writeBodyFat });
    const { getByTestId } = renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <WeighInSheetContainer />
      </AdapterProvider>,
    );
    // A negative weight is rejected by logMeasurementCommand (weightKg <= 0).
    fireEvent.changeText(getByTestId("weigh-in-input"), "-50");
    await act(async () => {
      fireEvent.press(getByTestId("weigh-in-save"));
      await new Promise((r) => setTimeout(r, 0));
    });
    // The bad value never reaches Apple Health, and the sheet stays open so the
    // user can correct it.
    expect(writeBodyWeight).not.toHaveBeenCalled();
    expect(writeBodyFat).not.toHaveBeenCalled();
    expect(useHomeSheets.getState().sheet).toBe("weighIn");
  });

  it("logs body fat from history without writing a fabricated weight", async () => {
    const { adapters } = makeAdapters();
    const writeBodyWeight = jest.fn(async () => ok(undefined));
    const writeBodyFat = jest.fn(async () => ok(undefined));
    const track = jest.spyOn(adapters.api, "trackAnalyticsEvent");
    Object.assign(adapters.health, { writeBodyWeight, writeBodyFat });
    useHomeSheets.setState({
      measurementContext: "bodyFat",
      measurementOrigin: "history",
    });
    const { getByTestId, queryByTestId } = renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <WeighInSheetContainer />
      </AdapterProvider>,
    );

    expect(queryByTestId("weigh-in-input")).toBeNull();
    fireEvent.changeText(getByTestId("weigh-in-bodyfat-input"), "19.2");
    fireEvent.press(getByTestId("weigh-in-save"));

    await waitFor(() => expect(useHomeSheets.getState().sheet).toBeNull());
    expect(writeBodyWeight).not.toHaveBeenCalled();
    expect(writeBodyFat).toHaveBeenCalledWith(19.2, expect.any(Date));
    expect(useHomeSheets.getState().measurementsRev).toBe(1);
    expect(track).toHaveBeenCalledWith({
      name: "measurement_logged_from_history",
      properties: { metric: "bodyFat" },
    });
  });

  // Launch fan-out reduction: this sheet is root-mounted always (feedback_
  // sheets_mount_at_root), so its body-trend and profile-page reads must wait
  // for `visible` rather than firing on every cold launch.
  describe("fetch gating on `visible`", () => {
    it("does not fetch body trend or the profile page while the sheet is closed", async () => {
      const { adapters } = makeAdapters();
      const api = adapters.api as InMemoryApiAdapter;
      const getBodyTrendSpy = jest.spyOn(api, "getBodyTrend");
      useHomeSheets.setState({ sheet: null, habitsRev: 0 });
      renderWithTheme(
        <AdapterProvider adapters={adapters}>
          <WeighInSheetContainer />
        </AdapterProvider>,
      );
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(getBodyTrendSpy).not.toHaveBeenCalled();
      expect(api.getProfilePageCalls).toBe(0);
    });

    it("fetches body trend and the profile page once the sheet becomes visible", async () => {
      const { adapters } = makeAdapters();
      const api = adapters.api as InMemoryApiAdapter;
      const getBodyTrendSpy = jest.spyOn(api, "getBodyTrend");
      useHomeSheets.setState({ sheet: null, habitsRev: 0 });
      const { rerender } = renderWithTheme(
        <AdapterProvider adapters={adapters}>
          <WeighInSheetContainer />
        </AdapterProvider>,
      );
      expect(getBodyTrendSpy).not.toHaveBeenCalled();

      act(() => {
        useHomeSheets.setState({ sheet: "weighIn", habitsRev: 0 });
      });
      rerender(
        <AdapterProvider adapters={adapters}>
          <WeighInSheetContainer />
        </AdapterProvider>,
      );
      await waitFor(() => expect(getBodyTrendSpy).toHaveBeenCalled());
      await waitFor(() => expect(api.getProfilePageCalls).toBeGreaterThan(0));
    });
  });
});

it("uses the same measurement and Health path when controlled by nutrition", async () => {
  const { adapters, storage } = makeAdapters();
  const onSaved = jest.fn(),
    onClose = jest.fn();
  const writeBodyWeight = jest.fn(async () => ok(undefined));
  Object.assign(adapters.health, { writeBodyWeight });
  useHomeSheets.setState({
    sheet: null,
    measurementContext: "bodyFat",
    measurementOrigin: "history",
  });
  const screen = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <WeighInSheetContainer visible onSaved={onSaved} onClose={onClose} />
    </AdapterProvider>,
  );
  await waitFor(() =>
    expect(screen.getByTestId("weigh-in-input")).toBeTruthy(),
  );
  fireEvent.changeText(screen.getByTestId("weigh-in-input"), "70");
  fireEvent.press(screen.getByTestId("weigh-in-save"));
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(writeBodyWeight).toHaveBeenCalledWith(70, expect.any(Date));
  expect(storage.getCachedBodyTrend(USER).at(-1)?.weightKg).toBe(70);
  expect(useHomeSheets.getState().sheet).toBeNull();
});
