import { act, render, waitFor } from "@testing-library/react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import {
  addItemToMeal,
  emptyPlanMeal,
  newDraftPlan,
  planItemCustom,
} from "@/domain/services/nutritionPlans.service";
import { makePractice } from "@/domain/services/__tests__/coachPractice.fixture";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { useDrawer } from "@/state/drawer";
import { useCoachLibraryTab } from "@/state/coach-library-tab";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useCoachLibrarySegment } from "@/ui/hooks/useCoachLibrarySegment";
import type { CoachYouPresenterProps } from "@/ui/presenters/CoachYouPresenter";
import { CoachYouContainer } from "../CoachYouContainer";

const mockSwitchMode = jest.fn();
const mockProbe: { all: CoachYouPresenterProps[] } = { all: [] };
const last = () => mockProbe.all[mockProbe.all.length - 1]!;
const mockRouterPush = jest.fn();
const mockProfile: { fullName: string | null; weightUnit: "kg" | "lb" } = {
  fullName: null,
  weightUnit: "kg",
};
const mockCapGate = { isOverLimit: false, onLocked: jest.fn() };

jest.mock("expo-router", () => {
  const React = jest.requireActual("react") as typeof import("react");
  return {
    useRouter: () => ({ push: mockRouterPush }),
    router: { push: (...args: unknown[]) => mockRouterPush(...args) },
    useFocusEffect: (cb: () => void | (() => void)) =>
      React.useEffect(cb, [cb]),
  };
});
jest.mock("@/ui/hooks/useModeSwitch", () => ({
  useModeSwitch: () => ({ switchMode: mockSwitchMode }),
}));
jest.mock("@/ui/hooks/useProfilePage", () => ({
  useProfilePage: () => ({
    payload: {
      profile: {
        fullName: mockProfile.fullName,
        weightUnit: mockProfile.weightUnit,
      },
    },
  }),
}));
const mockFocus: { current: (() => void) | null } = { current: null };
jest.mock("@/ui/hooks/useRefreshOnFocus", () => ({
  useRefreshOnFocus: (cb: () => void) => {
    mockFocus.current = cb;
  },
}));
jest.mock("@/ui/hooks/useWorkoutTotalCapGate", () => ({
  useWorkoutTotalCapGate: () => mockCapGate,
}));
jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
jest.mock("@/ui/presenters/CoachYouPresenter", () => ({
  CoachYouPresenter: (props: CoachYouPresenterProps) => {
    mockProbe.all.push(props);
    return null;
  },
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

const USER = "coach-1";
const NOW = new Date("2026-12-06T12:00:00");

function makeAdapters() {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "coach@example.com",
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
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  };
  return { api, storage, adapters };
}

function seedFull(api: InMemoryApiAdapter) {
  api.coachPractice = makePractice();
  api.coachToday = {
    queue: [],
    counts: { total: 0, byKind: {} },
    schedule: [
      {
        id: "own",
        kind: "own_training",
        startsAt: "2026-12-06T18:00:00",
        endsAt: "2026-12-06T19:00:00",
        durationMin: 60,
        location: null,
        workout: { id: "w-upper", name: "Upper A" },
        cancelledAt: null,
        attendees: [],
      },
    ],
    strip: {
      training: { done: 10, target: 14, clients: 5 },
      calories: {
        daysOnTarget: 20,
        daysCounted: 28,
        daysNotLogged: 0,
        clients: 4,
      },
    },
  };
  api.nextActiveProgramme = {
    assignmentId: "pa1",
    programId: "p1",
    name: "Strength block",
    week: 3,
    totalWeeks: 8,
    endDate: null,
    startDate: "2026-11-16",
    assignedByName: "Ellie Hart",
    assignedById: USER,
  };
  const plan = newDraftPlan({
    id: "plan-1",
    ownerId: USER,
    name: "Training day plan",
    now: "2026-11-20T00:00:00.000Z",
    meals: [emptyPlanMeal("m1", "Lunch", "lunch", 0)],
  });
  api.nutritionPlans = {
    mine: [
      {
        ...addItemToMeal(
          plan,
          "m1",
          planItemCustom("i1", "Wrap", {
            kcal: 2500,
            proteinG: 180,
            carbsG: 250,
            fatG: 80,
          }),
        ),
        revision: 1,
      },
    ],
    fromCoaches: [],
    deletedIds: [],
    asOf: "2026-11-23T10:00:00.000Z",
  };
}

/** Render, then let the mount reads settle. */
async function renderYou(adapters: Adapters) {
  const view = render(
    <AdapterProvider adapters={adapters}>
      <CoachYouContainer now={() => NOW} />
    </AdapterProvider>,
  );
  await act(async () => {});
  return view;
}

beforeEach(() => {
  mockProbe.all = [];
  mockSwitchMode.mockClear();
  mockRouterPush.mockClear();
  mockCapGate.isOverLimit = false;
  mockCapGate.onLocked.mockClear();
  mockProfile.fullName = null;
  mockProfile.weightUnit = "kg";
  useDrawer.setState({ open: false });
});

describe("CoachYouContainer (C2c)", () => {
  it("builds the page from the practice read, Today, Home, and plans", async () => {
    const { adapters, api } = makeAdapters();
    seedFull(api);
    await renderYou(adapters);
    await waitFor(() => expect(last().practice.state).toBe("ok"));
    await waitFor(() => expect(last().mealPlan).not.toBeNull());
    await waitFor(() => expect(last().programme).not.toBeNull());
    await waitFor(() =>
      expect(last().practice).toMatchObject({
        cells: expect.arrayContaining([
          expect.objectContaining({ key: "training" }),
        ]),
      }),
    );

    const p = last();
    expect(p.name).toBe("Ellie Hart");
    expect(p.initials).toBe("EH");
    expect(p.line).toBe("Coach Pro · 14 of 20 clients");
    expect(p.practice).toMatchObject({
      state: "ok",
      month: "December",
      delta: { text: "+2 clients vs Nov", tone: "up" },
    });
    if (p.practice.state !== "ok") throw new Error("practice");
    expect(p.practice.cells.map((c) => `${c.value}${c.unit ?? ""}`)).toEqual([
      "14",
      "10/14",
      "20/28",
      "92%",
      "9",
    ]);
    expect(p.session).toEqual({
      when: "Today · 18:00",
      name: "Upper A",
      workoutId: "w-upper",
    });
    expect(p.programme).toBe("Strength block week 3 of 8");
    expect(p.mealPlan).toBe("Training day plan");
  });

  it("keeps the practice read for offline use", async () => {
    const { adapters, api, storage } = makeAdapters();
    api.coachPractice = makePractice();
    await renderYou(adapters);
    await waitFor(() => expect(last().practice.state).toBe("ok"));
    expect(storage.getCachedCoachPractice(USER)?.seats.limit).toBe(20);
  });

  it("opens from the kept practice read when the network fails", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheCoachPractice(
      USER,
      makePractice({ activeClients: { count: 3, previous: 3 } }),
    );
    await renderYou(adapters);
    await waitFor(() =>
      expect(last().practice).toMatchObject({
        state: "ok",
        delta: { tone: "same" },
      }),
    );
  });

  it("says loading first, then offers a retry when the read fails", async () => {
    const { adapters, api } = makeAdapters();
    // A 4xx isn't retried on a cold start, so the failure shows at once.
    api.coachPracticeError = {
      kind: "api",
      code: "not_found",
      message: "no route",
    };
    await renderYou(adapters);
    expect(mockProbe.all[0]?.practice.state).toBe("loading");
    await waitFor(() => expect(last().practice.state).toBe("error"));
    const before = api.coachPracticeCalls;
    api.coachPractice = makePractice();
    const view = last().practice;
    if (view.state !== "error") throw new Error("expected error");
    await act(async () => view.onRetry());
    expect(api.coachPracticeCalls).toBeGreaterThan(before);
    await waitFor(() => expect(last().practice.state).toBe("ok"));
  });

  it("falls back to the profile name, then the email", async () => {
    mockProfile.fullName = "Ellie Hart";
    const a = makeAdapters();
    await renderYou(a.adapters);
    expect(last().name).toBe("Ellie Hart");
    expect(last().initials).toBe("EH");
    expect(last().line).toBeNull();

    mockProbe.all = [];
    mockProfile.fullName = null;
    const b = makeAdapters();
    await renderYou(b.adapters);
    await waitFor(() => expect(last().initials).toBe("C"));
    expect(last().name).toBe("Coach");
  });

  it("starts the booked workout, behind the free-tier lock", async () => {
    const { adapters } = makeAdapters();
    await renderYou(adapters);
    act(() => last().onStart("w-upper"));
    expect(mockRouterPush).toHaveBeenCalledWith(
      "/(app)/session?workoutId=w-upper",
    );
    mockRouterPush.mockClear();
    mockCapGate.isOverLimit = true;
    act(() => last().onStart("w-upper"));
    expect(mockCapGate.onLocked).toHaveBeenCalled();
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it("opens Library → Programmes and Meals to plan", async () => {
    const { adapters } = makeAdapters();
    useCoachLibrarySegment.setState({ segment: "Workouts" });
    useCoachLibraryTab.setState({ segment: "forms" });
    await renderYou(adapters);
    act(() => last().onPlanTraining());
    expect(useCoachLibrarySegment.getState().segment).toBe("Programmes");
    expect(useCoachLibraryTab.getState().segment).toBe("programmes");
    expect(mockRouterPush).toHaveBeenLastCalledWith(
      "/(app)/(tabs)/library?segment=programmes",
    );
    act(() => last().onPlanMeals());
    expect(useCoachLibraryTab.getState().segment).toBe("meals");
    expect(mockRouterPush).toHaveBeenLastCalledWith(
      "/(app)/(tabs)/library?segment=meals",
    );
  });

  it("wires athlete mode and notification settings", async () => {
    const { adapters } = makeAdapters();
    await renderYou(adapters);
    act(() => last().onOpenAthleteMode());
    expect(mockSwitchMode).toHaveBeenCalledWith("athlete", "index");
    act(() => last().onOpenNotifications());
    expect(mockRouterPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/coach-notifications/settings",
      params: { from: "you" },
    });
  });

  it("pull to refresh reads the practice again", async () => {
    const { adapters, api } = makeAdapters();
    api.coachPractice = makePractice();
    await renderYou(adapters);
    await waitFor(() => expect(last().practice.state).toBe("ok"));
    const before = api.coachPracticeCalls;
    await act(async () => {
      last().onRefresh();
    });
    await waitFor(() => expect(api.coachPracticeCalls).toBeGreaterThan(before));
  });

  it("reads the practice again when the tab comes back into focus", async () => {
    const { adapters, api } = makeAdapters();
    api.coachPractice = makePractice();
    await renderYou(adapters);
    await waitFor(() => expect(last().practice.state).toBe("ok"));
    const before = api.coachPracticeCalls;
    await act(async () => {
      mockFocus.current?.();
    });
    await waitFor(() => expect(api.coachPracticeCalls).toBeGreaterThan(before));
  });

  it("runs on the real clock by default", async () => {
    const { adapters, api } = makeAdapters();
    api.coachPractice = makePractice();
    render(
      <AdapterProvider adapters={adapters}>
        <CoachYouContainer />
      </AdapterProvider>,
    );
    await waitFor(() => expect(last().practice.state).toBe("ok"));
    // No booking today in the default Today read, so no session.
    expect(last().session).toBeNull();
  });
});
