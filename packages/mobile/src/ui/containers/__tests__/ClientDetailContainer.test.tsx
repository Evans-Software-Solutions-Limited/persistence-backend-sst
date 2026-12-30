import * as popUps from "@/ui/components/foundation/popUpQueue";
import { ClientPhotosContainer } from "@/ui/containers/coachPhotos/ClientPhotosContainer";
import { ClientMusclesContainer } from "@/ui/containers/coachTraining/ClientMusclesContainer";
import { ClientProgrammesContainer } from "@/ui/containers/coachClients/ClientProgrammesContainer";
import { ClientWeeklySummaryPresenter } from "@/ui/presenters/coach/ClientWeeklySummaryPresenter";
import { ClientTrainingContainer } from "@/ui/containers/coachClients/ClientSectionsContainers";
import { ClientResourcesContainer } from "@/ui/containers/coachResources/ClientResourcesContainer";
import { ClientSettingsContainer } from "@/ui/containers/coachClients/ClientSettingsContainer";
import { ClientNutritionContainer } from "@/ui/containers/coachMealPlans/ClientNutritionContainer";
import {
  ClientBodyContainer,
  ClientNotesContainer,
} from "@/ui/containers/coachClients/ClientBodyNotesContainers";
import { ClientNotesActions } from "@/ui/presenters/coach/ClientNotesTabPresenter";
import { ClientHabitsContainer } from "@/ui/containers/coachClients/ClientHabitsContainer";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import type { ReactElement, ReactNode } from "react";
import { renderWithTheme, settle } from "../../../../__tests__/test-utils";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { ClientDetailProps } from "@/ui/presenters/coach/ClientDetailPresenter";
import type { ClientDetail } from "@/domain/models/clientDetail";
import type { ActiveProgramme } from "@/domain/models/progress";
import { makeTrainerClients } from "@/ui/presenters/coach/__tests__/trainerClients.fixture";

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockParams: { id?: string; name?: string; tab?: string } = {
  id: "client-1",
  name: "Jordan",
};
// Capture the focus callback so a test can invoke it manually (wrapped in act)
// rather than firing it on every render — the container's first-focus guard is
// otherwise device-behavior.
const focusCallbacks: (() => void)[] = [];
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => {
    focusCallbacks.length = 0;
    focusCallbacks.push(cb);
  },
}));

// PER-129: the Check-ins tab body has its own suite.
jest.mock("@/ui/containers/ClientCheckInsContainer", () => ({
  ClientCheckInsContainer: () => null,
}));

const mockCaptured: { props: ClientDetailProps | null } = { props: null };
jest.mock("@/ui/presenters/coach/ClientDetailPresenter", () => ({
  ClientDetailPresenter: (props: ClientDetailProps) => {
    mockCaptured.props = props;
    return null;
  },
  // The container imports initialsOf for the Start-live client ref fallback.
  initialsOf: (name: string) => name.slice(0, 2).toUpperCase(),
}));

// PER-144: the C4c sheet has its own suite (CoachCalendarContainer).
const mockSchedule: { props: Record<string, unknown> | null } = { props: null };
jest.mock("@/ui/containers/coachCalendar/ScheduleSheetContainer", () => ({
  ScheduleSheetContainer: (p: Record<string, unknown>) => {
    mockSchedule.props = p;
    return null;
  },
}));

// These imports resolve the mocked modules above, so they must follow the
// jest.mock calls.
/* eslint-disable import/first */
import { ClientDetailContainer } from "@/ui/containers/ClientDetailContainer";
import { ScheduleSheetContainer } from "@/ui/containers/coachCalendar/ScheduleSheetContainer";
import { useAssignProgramSheet } from "@/state/assign-program-sheet";
import { useAssignWorkoutSheet } from "@/state/assign-workout-sheet";
import { useAssignGoalSheet } from "@/state/assign-goal-sheet";
import { useEditNutritionTargetsSheet } from "@/state/edit-nutrition-targets-sheet";
import { useSendBriefSheet } from "@/state/send-brief-sheet";
import { useCoachNoteSheet } from "@/state/coach-note-sheet";
import { useSwapWorkoutSheet } from "@/state/swap-workout-sheet";
import { settleDelay } from "../../../../__tests__/settle";
/* eslint-enable import/first */

function props(): ClientDetailProps {
  if (!mockCaptured.props) throw new Error("presenter not rendered");
  return mockCaptured.props;
}

const NULL_SUMMARY: ClientDetail["aiSummary"] = {
  summary: null,
  coversDate: null,
  generatedAt: null,
  canManualRefresh: false,
};

const ACTIVE: ActiveProgramme = {
  assignmentId: "pa1",
  programId: "p1",
  name: "Strength Foundations",
  week: 4,
  totalWeeks: 12,
  endDate: "2026-08-01",
  startDate: "2026-05-01",
};

function fullDetail(over: Partial<ClientDetail> = {}): ClientDetail {
  return {
    client: {
      id: "client-1",
      name: "Jordan Blake",
      initials: "JB",
      avatarUrl: null,
      status: "active",
      ageYears: 30,
      heightCm: 180,
      preferredUnits: null,
    },
    adherence: { overall: 82, band: "wobbling", categories: [] },
    prs: [],
    volume: { weekKg: 12000, daily: [] },
    calorieHit: {
      targetKcal: 2200,
      daysHit: 4,
      daysLogged: 6,
      todayKcal: 1500,
      todayRemainingKcal: 700,
    },
    goal: {
      id: "g-1",
      title: "Squat 1.5x BW",
      unit: "kg",
      targetDate: "2026-09-01",
      assignedByCoach: true,
      weight: { startKg: 60, nowKg: 62, targetKg: 65 },
      pct: 0.4,
    },
    habits: null,
    // Default to an already-cached summary so unrelated tests don't trip the
    // lazy auto-fire (which would race an async refresh). Summary-specific
    // tests override `aiSummary` with NULL_SUMMARY to exercise the auto-fire.
    aiSummary: {
      summary: "Cached summary.",
      coversDate: "2026-07-07",
      generatedAt: "2026-07-08T06:00:00.000Z",
      canManualRefresh: false,
    },
    thisWeek: {
      workoutsCompleted: 3,
      workoutsPlanned: 5,
      volumeKg: 12000,
      prs: 1,
      checkIns: 5,
    },
    recentSessions: [],
    notes: [],
    ...over,
  };
}

function makeAdapters(connected = true): {
  adapters: Adapters;
  api: InMemoryApiAdapter;
} {
  const api = new InMemoryApiAdapter();
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: "trainer-1",
    email: "coach@x.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const adapters: Adapters = {
    api,
    auth,
    storage: new InMemoryStorageAdapter(),
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(connected),
  };
  return { adapters, api };
}

function renderWith(adapters: Adapters) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
  return render(<ClientDetailContainer />, { wrapper });
}

describe("ClientDetailContainer — populated", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams.id = "client-1";
    mockParams.name = "Jordan";
  });

  it("composes the aggregate, trend + active programme into props", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    api.clientActiveProgrammes["client-1"] = ACTIVE;
    renderWith(adapters);

    await waitFor(() => expect(props().detail).not.toBeNull());
    expect(api.getClientDetailCalls).toContain("client-1");
    expect(props().detail?.goal?.title).toBe("Squat 1.5x BW");
    await waitFor(() => expect(props().activeProgramme).not.toBeNull());
    expect(props().activeProgramme?.programId).toBe("p1");
    expect(props().error).toBeNull();
  });

  it("navigates back", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    props().onBack();
    expect(mockBack).toHaveBeenCalled();
  });

  it("onEditTargets opens the macros sheet seeded from module d", async () => {
    useEditNutritionTargetsSheet.setState({
      open: false,
      clientId: null,
      initial: null,
      onSaved: null,
    });
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    props().onEditTargets();
    const s = useEditNutritionTargetsSheet.getState();
    expect(s.open).toBe(true);
    expect(s.clientId).toBe("client-1");
    expect(s.initial?.dailyKcal).toBe(2200);
  });

  it("onEditTargets defaults the water field's volume unit to litres for a metric/undefined client", async () => {
    useEditNutritionTargetsSheet.setState({
      open: false,
      clientId: null,
      initial: null,
      onSaved: null,
      volumeUnit: "cups", // pre-dirty the store so a stale value can't pass
    });
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail(); // client.preferredUnits: null
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    props().onEditTargets();
    expect(useEditNutritionTargetsSheet.getState().volumeUnit).toBe("l");
  });

  it("onEditTargets passes cups for an imperial client", async () => {
    useEditNutritionTargetsSheet.setState({
      open: false,
      clientId: null,
      initial: null,
      onSaved: null,
      volumeUnit: "l",
    });
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail({
      client: {
        id: "client-1",
        name: "Jordan Blake",
        initials: "JB",
        avatarUrl: null,
        status: "active",
        ageYears: 30,
        heightCm: 180,
        preferredUnits: "imperial",
      },
    });
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    props().onEditTargets();
    expect(useEditNutritionTargetsSheet.getState().volumeUnit).toBe("cups");
  });

  it("PER-190: a goal the client set themselves opens a new goal, not edit", async () => {
    useAssignGoalSheet.setState({
      open: false,
      clientId: null,
      editGoal: null,
      onSaved: null,
    });
    const { adapters, api } = makeAdapters();
    const own = fullDetail().goal!;
    api.clientDetails["client-1"] = fullDetail({
      goal: { ...own, assignedByCoach: false },
    });
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    props().onAssignGoal();
    const s = useAssignGoalSheet.getState();
    expect(s.open).toBe(true);
    expect(s.clientId).toBe("client-1");
    expect(s.editGoal).toBeNull();
  });

  it("PER-190: Goals opens the coach-set goal to edit", async () => {
    useAssignGoalSheet.setState({
      open: false,
      clientId: null,
      editGoal: null,
      onSaved: null,
    });
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    props().onAssignGoal();
    const s = useAssignGoalSheet.getState();
    expect(s.open).toBe(true);
    expect(s.clientId).toBe("client-1");
    expect(s.editGoal).toEqual({
      goalId: "g-1",
      title: "Squat 1.5x BW",
      targetDate: "2026-09-01",
    });
    // Saving re-reads the page.
    const before = api.getClientDetailCalls.length;
    act(() => s.onSaved?.());
    await waitFor(() =>
      expect(api.getClientDetailCalls.length).toBeGreaterThan(before),
    );
  });

  it("onAssignGoal opens the goal sheet in create mode when the client has no goal", async () => {
    useAssignGoalSheet.setState({
      open: false,
      clientId: null,
      editGoal: null,
      onSaved: null,
    });
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail({ goal: null });
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    props().onAssignGoal();
    const s = useAssignGoalSheet.getState();
    expect(s.open).toBe(true);
    expect(s.editGoal).toBeNull();
  });

  it("re-focus (after the first) refreshes the aggregate, trend + programme", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    api.clientActiveProgrammes["client-1"] = ACTIVE;
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    const before = api.getClientDetailCalls.length;
    // First focus is a no-op (guard); a second focus triggers the refresh.
    await act(async () => {
      focusCallbacks[0]?.();
    });
    await act(async () => {
      focusCallbacks[0]?.();
    });
    await waitFor(() =>
      expect(api.getClientDetailCalls.length).toBeGreaterThan(before),
    );
  });

  it("onRefresh re-fetches the aggregate, trend + programme", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    api.clientActiveProgrammes["client-1"] = ACTIVE;
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    const before = api.getClientDetailCalls.length;
    await act(async () => {
      props().onRefresh();
    });
    await waitFor(() =>
      expect(api.getClientDetailCalls.length).toBeGreaterThan(before),
    );
  });

  it("onSendBrief opens the Send-brief sheet with the client id + name", async () => {
    useSendBriefSheet.setState({
      open: false,
      clientId: null,
      clientName: null,
    });
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());

    props().onSendBrief();
    const s = useSendBriefSheet.getState();
    expect(s.open).toBe(true);
    expect(s.clientId).toBe("client-1");
    expect(s.clientName).toBe("Jordan");
  });

  it("onAssignProgramme + onAssignWorkout open their sheets", async () => {
    useAssignProgramSheet.setState({
      open: false,
      programId: null,
      clientId: null,
      onAssigned: null,
    });
    useAssignWorkoutSheet.setState({
      open: false,
      clientId: null,
      onAssigned: null,
    });
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    props().onAssignProgramme();
    props().onAssignWorkout();
    expect(useAssignProgramSheet.getState().clientId).toBe("client-1");
    expect(useAssignWorkoutSheet.getState().clientId).toBe("client-1");
  });
});

describe("ClientDetailContainer — AI summary (PER-128)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams.id = "client-1";
    mockParams.name = "Jordan";
  });

  const slot = () =>
    props().overviewSlots?.aiSummary as ReactElement<{
      place: string;
      clientFirst: string;
      view: { kind: string };
      onRetry: () => void;
      onAsk?: () => void;
    }>;

  const READY_SUMMARY = {
    state: "ready" as const,
    summary: null,
    coversDate: "2026-10-27",
    generatedAt: "2026-10-28T06:00:00.000Z",
    canManualRefresh: false,
    headline: "Great training week.",
    areas: [],
    ask: "ask about evening meals.",
    weekOfProgramme: null,
    refreshing: false,
  };

  it("fills the Overview's AI summary slot, read on the server's terms", async () => {
    const { adapters, api } = makeAdapters(true);
    // No summary in the aggregate: the old lazy POST would have fired here.
    api.clientDetails["client-1"] = fullDetail({ aiSummary: NULL_SUMMARY });
    api.weeklySummaries.set("client-1", READY_SUMMARY);
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    expect(slot().type).toBe(ClientWeeklySummaryPresenter);
    await waitFor(() => expect(slot().props.view.kind).toBe("ready"));
    expect(slot().props).toMatchObject({
      place: "overview",
      clientFirst: "Jordan",
    });
    expect(props().firstWeek).toBe(false);
    // The summary is generated on read (GET); nothing posts any more.
    expect(api.generateClientAiSummaryCalls).toHaveLength(0);
    expect(api.weeklySummaryCalls).toEqual(["client-1"]);
  });

  it("PER-190: 'Ask Sam' opens the message thread", async () => {
    const { adapters, api } = makeAdapters(true);
    api.clientDetails["client-1"] = fullDetail();
    api.weeklySummaries.set("client-1", READY_SUMMARY);
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    act(() => slot().props.onAsk?.());
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({ pathname: "/(app)/chat/[channelId]" }),
    );
    act(() => slot().props.onRetry());
    await settle();
  });

  it("PER-190: the client's first week (C10n) reaches the page", async () => {
    const { adapters, api } = makeAdapters(true);
    api.clientDetails["client-1"] = fullDetail();
    api.weeklySummaries.set("client-1", {
      ...READY_SUMMARY,
      state: "firstWeek" as const,
      firstSummaryOn: "2026-11-09",
      headline: null,
      ask: null,
    } as never);
    renderWith(adapters);
    await waitFor(() => expect(props().firstWeek).toBe(true));
    expect(props().overviewSlots?.soFar).toBeTruthy();
  });

  it("pull-to-refresh reads the summary again", async () => {
    const { adapters, api } = makeAdapters(true);
    api.clientDetails["client-1"] = fullDetail();
    api.weeklySummaries.set("client-1", READY_SUMMARY);
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    await waitFor(() => expect(api.weeklySummaryCalls).toHaveLength(1));
    await act(async () => {
      props().onRefresh();
    });
    await waitFor(() =>
      expect(api.weeklySummaryCalls.length).toBeGreaterThan(1),
    );
  });
});

describe("ClientDetailContainer — plan line and Weight row (PER-190)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams.id = "client-1";
    mockParams.name = "Jordan";
  });

  it("the plan line shows the live programme; the Weight row the trend against the goal", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    api.clientActiveProgrammes["client-1"] = ACTIVE;
    api.clientBodyTrends["client-1"] = [
      { date: "2026-06-13", weightKg: 61, bodyFat: null },
      { date: "2026-06-20", weightKg: 62, bodyFat: null },
    ];
    renderWith(adapters);
    await waitFor(() => expect(props().activeProgramme).not.toBeNull());
    expect(props().planLine).toMatchObject({
      name: "Strength Foundations",
      sub: "Week 4 of 12",
    });
    await waitFor(() =>
      expect(props().weight.heading).toBe("Weight · 62 kg, +1"),
    );
    expect(props().weight.spark?.targetLabel).toBe("Target 65");
  });

  it("no programme: the plan line offers Assign", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    expect(props().planLine).toEqual({
      name: null,
      sub: "No programme yet",
      count: 0,
    });
  });
});

describe("ClientDetailContainer — degraded", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams.id = "client-1";
    mockParams.name = "Jordan";
  });

  it("surfaces an aggregate fetch error when there's no cache", async () => {
    const { adapters } = makeAdapters();
    // No fixture configured → the in-memory adapter fails with not_found.
    renderWith(adapters);
    await waitFor(() => expect(props().error).not.toBeNull());
    expect(props().detail).toBeNull();
  });

  it("guards every action when the route has no client id", async () => {
    mockParams.id = undefined;
    const { adapters } = makeAdapters();
    renderWith(adapters);
    await waitFor(() => expect(mockCaptured.props).not.toBeNull());
    const p = props();
    // All id-dependent actions are safe no-ops (no navigation, no sheet open).
    useAssignGoalSheet.setState({
      open: false,
      clientId: null,
      editGoal: null,
      onSaved: null,
    });
    p.onAssignProgramme();
    p.onAssignWorkout();
    p.onEditTargets();
    p.onAssignGoal();
    p.onSendBrief();
    p.onMessage?.();
    p.onLogWeight?.();
    p.onAddNote?.();
    p.onEditNote?.({
      id: "n-1",
      noteType: "general",
      title: "",
      content: "x",
      createdAt: "2026-10-01T00:00:00Z",
    });
    p.onRemoveClient();
    expect(mockPush).not.toHaveBeenCalled();
    expect(useAssignGoalSheet.getState().open).toBe(false);
    expect(useCoachNoteSheet.getState().open).toBe(false);
    // No client: no schedule button, no tab body.
    expect(p.onSchedule).toBeUndefined();
    expect(p.tabBody).toBeNull();
    await settle();
  });

  it.each([
    ["pull", () => props().onRefresh()],
    [
      "re-focus",
      () => {
        focusCallbacks[0]?.(); // the first focus is the mount, and is skipped
        focusCallbacks[0]?.();
      },
    ],
  ])("asks for no client when the route has no id: %s", async (_, refresh) => {
    mockParams.id = undefined;
    const { adapters, api } = makeAdapters();
    const trend = jest.spyOn(api, "getClientBodyTrend");
    const programme = jest.spyOn(api, "getClientActiveProgramme");
    renderWith(adapters);
    await settle();
    await act(async () => refresh());
    await settle();
    expect(api.getClientDetailCalls).toEqual([]);
    expect(trend).not.toHaveBeenCalled();
    expect(programme).not.toHaveBeenCalled();
    expect(props().error).toBeNull();
    expect(props().isRefreshing).toBe(false);
    expect(props().isLoading).toBe(false);
  });

  it("a sheet that saves after the route loses its id asks for no empty client", async () => {
    mockParams.id = "client-1";
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    const view = renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    act(() => props().onAssignWorkout());
    mockParams.id = undefined;
    view.rerender(<ClientDetailContainer />);
    await act(async () => useAssignWorkoutSheet.getState().onAssigned?.());
    await settle();
    expect(api.getClientDetailCalls).not.toContain("");
    expect(props().error).toBeNull();
    expect(props().isRefreshing).toBe(false);
  });

  it("still passes a degraded (null-goal) aggregate through", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail({
      goal: null,
      calorieHit: null,
      adherence: { overall: null, band: null, categories: [] },
    });
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    expect(props().detail?.goal).toBeNull();
    // PER-190: no goal weight, so the Weight row draws no target.
    expect(props().weight).toEqual({ heading: "Weight", spark: null });
  });

  describe("onRemoveClient (spec 25 coach↔client offboarding AC-4.1)", () => {
    let alertSpy: jest.SpyInstance;

    beforeEach(() => {
      alertSpy = jest
        .spyOn(popUps, "showPopUp")
        .mockImplementation(() => ({ dismiss: () => {} }));
    });

    afterEach(() => {
      alertSpy.mockRestore();
    });

    function destructiveButton() {
      const [, , buttons] = alertSpy.mock.calls[0] as [
        string,
        string,
        {
          text: string;
          style?: string;
          onPress?: () => void | Promise<void>;
        }[],
      ];
      const button = buttons.find((b) => b.style === "destructive");
      expect(button).toBeDefined();
      return button;
    }

    it("confirms naming the client, then removes, invalidates caches, and navigates back", async () => {
      const { adapters, api } = makeAdapters();
      api.clientDetails["client-1"] = fullDetail();
      const storage = adapters.storage as InMemoryStorageAdapter;
      // Pre-seed both caches so we can prove the container invalidates them
      // (an empty cache would look identical whether or not invalidate ran).
      storage.cacheTrainerClients("trainer-1", makeTrainerClients());
      storage.cacheClientDetail("trainer-1", "client-1", fullDetail());

      renderWith(adapters);
      await waitFor(() => expect(props().detail).not.toBeNull());

      props().onRemoveClient();
      expect(alertSpy).toHaveBeenCalledTimes(1);
      const [title, message] = alertSpy.mock.calls[0];
      expect(title).toBe("Remove Jordan Blake?");
      expect(message).toMatch(/assigned workouts and programmes/);
      expect(message).toMatch(/habits and goals you set stay with them/);

      await act(async () => {
        await destructiveButton()?.onPress?.();
      });

      expect(api.removeClientCalls).toEqual(["client-1"]);
      expect(mockBack).toHaveBeenCalled();
      expect(storage.getCachedTrainerClients("trainer-1")).toBeNull();
      expect(storage.getCachedClientDetail("trainer-1", "client-1")).toBeNull();
    });

    it("left while saving: doesn't leave the page opened next", async () => {
      const { adapters, api } = makeAdapters();
      api.clientDetails["client-1"] = fullDetail();
      const view = renderWith(adapters);
      await waitFor(() => expect(props().detail).not.toBeNull());
      props().onRemoveClient();
      act(() => void destructiveButton()?.onPress?.());
      view.unmount();
      await settleDelay(50);
      expect(api.removeClientCalls).toEqual(["client-1"]);
      expect(mockBack).not.toHaveBeenCalled();
    });

    it("shows an error alert and does not navigate back when the API call fails", async () => {
      const { adapters, api } = makeAdapters();
      api.clientDetails["client-1"] = fullDetail();
      const storage = adapters.storage as InMemoryStorageAdapter;
      storage.cacheTrainerClients("trainer-1", makeTrainerClients());

      renderWith(adapters);
      await waitFor(() => expect(props().detail).not.toBeNull());

      // Flip the failure toggle only AFTER the initial load resolves —
      // `mayFail` is a single global switch on the fixture, so setting it
      // before render would also fail the client-detail GET itself.
      api.shouldFail = true;
      api.failError = {
        kind: "api",
        code: "not_found",
        message: "Client not found",
      };

      props().onRemoveClient();
      await act(async () => {
        await destructiveButton()?.onPress?.();
      });

      expect(api.removeClientCalls).toEqual(["client-1"]);
      expect(alertSpy).toHaveBeenCalledTimes(2);
      const [errorTitle, errorMessage] = alertSpy.mock.calls[1];
      expect(errorTitle).toBe("Couldn't remove client");
      expect(errorMessage).toBe("Client not found");
      expect(mockBack).not.toHaveBeenCalled();
      // A failed removal must NOT invalidate the roster cache.
      expect(storage.getCachedTrainerClients("trainer-1")).not.toBeNull();
    });

    it("ignores a second tap while the confirm Alert is already open (double-tap guard)", async () => {
      const { adapters, api } = makeAdapters();
      api.clientDetails["client-1"] = fullDetail();
      renderWith(adapters);
      await waitFor(() => expect(props().detail).not.toBeNull());

      props().onRemoveClient();
      props().onRemoveClient();
      expect(alertSpy).toHaveBeenCalledTimes(1);
    });

    it("re-arms the guard on Cancel so a later tap opens the confirm again", async () => {
      const { adapters, api } = makeAdapters();
      api.clientDetails["client-1"] = fullDetail();
      renderWith(adapters);
      await waitFor(() => expect(props().detail).not.toBeNull());

      props().onRemoveClient();
      const [, , buttons] = alertSpy.mock.calls[0] as [
        string,
        string,
        { text: string; style?: string; onPress?: () => void }[],
      ];
      const cancelButton = buttons.find((b) => b.style === "cancel");
      cancelButton?.onPress?.();

      props().onRemoveClient();
      expect(alertSpy).toHaveBeenCalledTimes(2);
      expect(api.removeClientCalls).toEqual([]);
    });

    it("re-arms the guard when the pop-up is dismissed (onDismiss) so the kebab isn't left dead", async () => {
      const { adapters, api } = makeAdapters();
      api.clientDetails["client-1"] = fullDetail();
      renderWith(adapters);
      await waitFor(() => expect(props().detail).not.toBeNull());

      props().onRemoveClient();
      // Tapping outside or Android back stands for Cancel, never Remove.
      const [, , buttons, options] = alertSpy.mock.calls[0] as [
        string,
        string,
        popUps.PopUpButton[],
        popUps.PopUpOptions,
      ];
      expect(popUps.safeAnswer(buttons, options)?.style).toBe("cancel");
      options.onDismiss?.();

      props().onRemoveClient();
      expect(alertSpy).toHaveBeenCalledTimes(2);
      expect(api.removeClientCalls).toEqual([]);
    });
  });
});

describe("ClientDetailContainer — C3 tab strip (PER-129)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams.id = "client-1";
    mockParams.name = "Jordan";
    delete mockParams.tab;
  });

  function strip() {
    return renderWithTheme(<>{props().tabStrip}</>);
  }

  it("opens on Overview: the single-scroll content, no tab body", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    expect(props().tabBody).toBeNull();
    const view = strip();
    for (const label of [
      "Overview",
      "Training",
      "Nutrition",
      "Check-ins",
      "Photos",
      "Body",
      "Habits",
      "Messages",
      "Resources",
      "Notes",
      "Settings",
    ]) {
      expect(view.getByText(label)).toBeTruthy();
    }
  });

  it("Check-ins renders the C3.3b tab for this client", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    fireEvent.press(strip().getByTestId("client-tab-check-ins"));
    const body = props().tabBody as ReactElement<{
      clientId: string;
      clientName: string;
      refreshKey: number;
    }>;
    expect(body.props).toMatchObject({
      clientId: "client-1",
      clientName: "Jordan Blake",
      refreshKey: 0,
    });
    act(() => props().onRefresh());
    expect(
      (props().tabBody as ReactElement<{ refreshKey: number }>).props
        .refreshKey,
    ).toBe(1);
    await settle();
  });

  it("PER-189: a Habits deep link opens the C3.5d tab inside the client", async () => {
    mockParams.tab = "habits";
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    const body = props().tabBody as ReactElement<{
      clientId: string;
      clientFirst: string;
      notShared: boolean;
    }>;
    expect(body.type).toBe(ClientHabitsContainer);
    expect(body.props).toMatchObject({
      clientId: "client-1",
      clientFirst: "Jordan",
      notShared: false,
    });
    expect(props().tabFooter).toBeUndefined();
  });

  it("Photos renders the C3.4b tab for this client (PER-138)", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    fireEvent.press(strip().getByTestId("client-tab-photos"));
    const body = props().tabBody as ReactElement<{
      clientId: string;
      clientName: string;
      refreshKey: number;
    }>;
    expect(body.type).toBe(ClientPhotosContainer);
    expect(body.props).toMatchObject({
      clientId: "client-1",
      clientName: "Jordan Blake",
      refreshKey: 0,
    });
  });

  it("PER-189: Habits is a tab; Edit habits opens the habit setup screen", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail({
      sharing: {
        workouts: true,
        food: true,
        body: true,
        habits: false,
        photos: true,
        sleep: false,
      },
    });
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    fireEvent.press(strip().getByTestId("client-tab-habits"));
    expect(mockPush).not.toHaveBeenCalled();
    const body = props().tabBody as ReactElement<{
      notShared: boolean;
      onManageHabits: () => void;
    }>;
    expect(body.type).toBe(ClientHabitsContainer);
    // PER-193: Habits and steps not shared reads "Not shared".
    expect(body.props.notShared).toBe(true);
    act(() => body.props.onManageHabits());
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/clients/[id]/habits",
      params: { id: "client-1", name: "Jordan" },
    });
  });

  it("PER-136: Messages and the header button open the client's thread", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    const thread = {
      pathname: "/(app)/chat/[channelId]",
      params: {
        channelId: "client-client-1",
        back: "Jordan Blake",
        from: "client",
      },
    };
    fireEvent.press(strip().getByTestId("client-tab-messages"));
    expect(mockPush).toHaveBeenLastCalledWith(thread);
    expect(props().tabBody).toBeNull();
    mockPush.mockClear();
    act(() => props().onMessage!());
    expect(mockPush).toHaveBeenLastCalledWith(thread);
  });

  it("?tab=messages opens on Overview (Messages is its own screen)", async () => {
    mockParams.tab = "messages";
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    expect(props().tabBody).toBeNull();
  });

  it("PER-151: Training renders the C3.1 frame with the live programme", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    fireEvent.press(strip().getByTestId("client-tab-training"));
    const body = props().tabBody as ReactElement<{
      activeProgramme: unknown;
      slots: { programmes: ReactElement };
    }>;
    // PER-159: the container fills Last 7 days, Records and Coach changes.
    expect(body.type).toBe(ClientTrainingContainer);
    const tab = renderWithTheme(
      <AdapterProvider adapters={adapters}>{props().tabBody}</AdapterProvider>,
    );
    expect(tab.getByTestId("client-training")).toBeTruthy();
    expect(
      await tab.findByTestId("section-training-last-7-days-empty"),
    ).toBeTruthy();
    // PER-142 fills the Muscles slot.
    const muscles = (
      body.props as { muscles?: ReactElement<{ place: string }> }
    ).muscles;
    expect(muscles?.type).toBe(ClientMusclesContainer);
    expect(muscles?.props.place).toBe("training");
  });

  it("PER-142: the Overview's Muscles slot, whose Training link opens the tab", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    const muscles = props().overviewSlots?.muscles as ReactElement<{
      place: string;
      onOpenTraining: () => void;
    }>;
    expect(muscles.type).toBe(ClientMusclesContainer);
    expect(muscles.props.place).toBe("overview");
    act(() => muscles.props.onOpenTraining());
    // The Training tab is PER-159's container around the C3.1 frame.
    expect((props().tabBody as ReactElement).type).toBe(
      ClientTrainingContainer,
    );
  });

  it("PER-159: pull-to-refresh, re-focus and a sheet's refresh re-read the sections", async () => {
    useEditNutritionTargetsSheet.setState({
      open: false,
      clientId: null,
      initial: null,
      onSaved: null,
    });
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    await waitFor(() => expect(api.coachTrainingWeekCalls).toHaveLength(1));
    const responses = () =>
      api.coachFormsCalls.filter((c) => c === "responses:client-1").length;
    await waitFor(() => expect(responses()).toBe(1));
    await waitFor(() => expect(api.coachClientPhotoCalls).toHaveLength(1));

    // Pull-to-refresh.
    act(() => props().onRefresh());
    await waitFor(() => expect(api.coachTrainingWeekCalls).toHaveLength(2));
    await waitFor(() => expect(responses()).toBe(2));
    await waitFor(() => expect(api.coachClientPhotoCalls).toHaveLength(2));

    // Re-focus (the first focus is the mount and is skipped).
    act(() => focusCallbacks[0]?.());
    act(() => focusCallbacks[0]?.());
    await waitFor(() => expect(api.coachTrainingWeekCalls).toHaveLength(3));

    // A sheet's save calls refreshAll.
    act(() => props().onEditTargets());
    act(() => useEditNutritionTargetsSheet.getState().onSaved?.());
    await waitFor(() => expect(api.coachTrainingWeekCalls).toHaveLength(4));

    // The Training tab's container gets the same key.
    fireEvent.press(strip().getByTestId("client-tab-training"));
    const before = (props().tabBody as ReactElement<{ refreshKey: number }>)
      .props.refreshKey;
    act(() => props().onRefresh());
    await waitFor(() =>
      expect(
        (props().tabBody as ReactElement<{ refreshKey: number }>).props
          .refreshKey,
      ).toBeGreaterThan(before),
    );
    await settle();
  });

  it("PER-159: the Overview gets its Last 7 days, check-in and photos slots", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    const slots = props().overviewSlots!;
    expect(slots.lastSevenDays).toBeTruthy();
    expect(slots.checkIn).toBeTruthy();
    expect(slots.photos).toBeTruthy();
    await waitFor(() =>
      expect(api.coachTrainingWeekCalls).toContain("client-1"),
    );
  });

  it("PER-140: Training's Programmes slot assigns and starts sessions for this client", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    fireEvent.press(strip().getByTestId("client-tab-training"));
    const slot = (
      props().tabBody as ReactElement<{
        programmes: ReactElement<{
          clientId: string;
          onAssignProgramme: () => void;
          onStartSession: (workoutId: string) => void;
        }>;
      }>
    ).props.programmes;
    expect(slot.type).toBe(ClientProgrammesContainer);
    expect(slot.props.clientId).toBe("client-1");

    act(() => slot.props.onAssignProgramme());
    expect(useAssignProgramSheet.getState().clientId).toBe("client-1");
    act(() => useAssignProgramSheet.getState().onAssigned?.());

    // Assigning a single workout here re-reads the slot (its own singles read).
    const before = (
      props().tabBody as ReactElement<{
        programmes: ReactElement<{ refreshKey: number }>;
      }>
    ).props.programmes.props.refreshKey;
    act(() =>
      (
        props().tabBody as ReactElement<{
          programmes: ReactElement<{ onAssignWorkout: () => void }>;
        }>
      ).props.programmes.props.onAssignWorkout(),
    );
    expect(useAssignWorkoutSheet.getState().clientId).toBe("client-1");
    act(() => useAssignWorkoutSheet.getState().onAssigned?.());
    expect(
      (
        props().tabBody as ReactElement<{
          programmes: ReactElement<{ refreshKey: number }>;
        }>
      ).props.programmes.props.refreshKey,
    ).toBe(before + 1);

    mockPush.mockClear();
    act(() => slot.props.onStartSession("w-next"));
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: "/(app)/session",
        params: expect.objectContaining({
          workoutId: "w-next",
          clientId: "client-1",
        }),
      }),
    );
    await settle();
  });

  it("PER-214: the Next hero's Quick edit opens that workout", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    fireEvent.press(strip().getByTestId("client-tab-training"));
    const quickEdit = () =>
      (
        props().tabBody as ReactElement<{
          programmes: ReactElement<{
            onQuickEdit: (next: {
              workoutId: string;
              workoutName: string;
            }) => void;
          }>;
        }>
      ).props.programmes.props.onQuickEdit;
    mockPush.mockClear();
    act(() => quickEdit()({ workoutId: "w-ub", workoutName: "Upper B" }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/clients/[id]/quick-edit",
      params: {
        id: "client-1",
        editKey: expect.any(String),
        name: "Jordan Blake",
        workoutName: "Upper B",
        workoutId: "w-ub",
      },
    });
  });

  it("PER-151: an Overview section link opens that tab", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    act(() => props().onOpenTab!("photos"));
    expect((props().tabBody as ReactElement).type).toBe(ClientPhotosContainer);
  });

  it("?tab=check-ins opens on Check-ins", async () => {
    mockParams.tab = "check-ins";
    const { adapters } = makeAdapters();
    renderWith(adapters);
    await waitFor(() => expect(props().tabBody).not.toBeNull());
    await settle();
  });

  it("PER-144: the header calendar button opens the C4c sheet for this client", async () => {
    delete mockParams.tab;
    const alert = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    const view = renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    mockSchedule.props = null;
    act(() => props().onSchedule!());
    expect(mockSchedule.props).toMatchObject({
      target: {
        mode: "create",
        client: { id: "client-1", name: "Jordan Blake" },
      },
    });
    // The sheet closes itself, then says it saved. If it was closed and opened
    // again meanwhile it only says so, and the new one stays open.
    const saved = (m: string) =>
      act(() => (mockSchedule.props!.onSaved as (m: string) => void)(m));
    saved("Done");
    expect(alert).toHaveBeenCalledWith("Done");
    const sheet = () => view.UNSAFE_queryByType(ScheduleSheetContainer);
    expect(sheet()).not.toBeNull();
    act(() => (mockSchedule.props!.onClose as () => void)());
    expect(sheet()).toBeNull();
    mockSchedule.props = null;
    act(() => props().onSchedule!());
    act(() => (mockSchedule.props!.onClose as () => void)());
    alert.mockRestore();
  });
});

describe("ClientDetailContainer — This week band (PER-127)", () => {
  const WEEK = {
    training: {
      from: "2026-11-24",
      to: "2026-11-30",
      target: 4,
      done: 3,
      label: "3 of 4 in the last 7 days",
      state: "behind" as const,
    },
    calories: null,
  };

  beforeEach(() => {
    mockCaptured.props = null;
    mockParams.tab = undefined;
  });

  type BandProps = {
    last7Days: unknown;
    offlineLine: string | null;
    onOpenSettings: () => void;
  };
  const band = () =>
    (props().overviewSlots?.thisWeek as ReactElement<BandProps>).props;

  it("fills the Overview slot from the detail's last7Days", async () => {
    const { adapters, api } = makeAdapters(true);
    api.clientDetails["client-1"] = fullDetail({ last7Days: WEEK });
    renderWith(adapters);
    await waitFor(() => expect(props().detail?.last7Days).toEqual(WEEK));
    expect(band().last7Days).toEqual(WEEK);
    expect(band().offlineLine).toBeNull();
    act(() => band().onOpenSettings());
    await waitFor(() => expect(props().tabBody).not.toBeNull());
  });

  it("offline, says when the cached figures were read", async () => {
    const { adapters } = makeAdapters(false);
    adapters.storage.cacheClientDetail(
      "trainer-1",
      "client-1",
      fullDetail({ last7Days: WEEK }),
    );
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    expect(band().offlineLine).toMatch(/^Offline · as of \d\d:\d\d$/);
  });
});

describe("ClientDetailContainer — actions that keep a way in (PER-190)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCaptured.props = null;
    mockParams.id = "client-1";
    mockParams.name = "Jordan";
    delete mockParams.tab;
    useCoachNoteSheet.setState({
      open: false,
      clientId: null,
      editNote: null,
      onSaved: null,
    });
    useSwapWorkoutSheet.setState({
      open: false,
      clientId: null,
      assignmentId: null,
      currentName: null,
      onSwapped: null,
    });
  });

  const NOTE = {
    id: "n-1",
    noteType: "general",
    title: "Knee",
    content: "Left knee sore on deep squats.",
    createdAt: "2026-10-01T09:00:00Z",
  };

  it("the Weight row's Log opens Log weight for this client", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    act(() => props().onLogWeight!());
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/clients/[id]/log-weight",
      params: { id: "client-1", name: "Jordan" },
    });
  });

  it("without a route name, Log weight and Habits carry the id only", async () => {
    delete mockParams.name;
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    act(() => props().onLogWeight!());
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]/log-weight",
      params: { id: "client-1" },
    });
    fireEvent.press(
      renderWithTheme(<>{props().tabStrip}</>).getByTestId("client-tab-habits"),
    );
    act(() =>
      (
        props().tabBody as ReactElement<{ onManageHabits: () => void }>
      ).props.onManageHabits(),
    );
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]/habits",
      params: { id: "client-1" },
    });
  });

  it("the Notes row adds a note and edits one, and a save re-reads the page", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail({ notes: [NOTE] });
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());

    act(() => props().onAddNote!());
    let s = useCoachNoteSheet.getState();
    expect(s.open).toBe(true);
    expect(s.clientId).toBe("client-1");
    expect(s.editNote).toBeNull();

    act(() => props().onEditNote!(NOTE));
    s = useCoachNoteSheet.getState();
    expect(s.editNote).toEqual({
      noteId: "n-1",
      content: "Left knee sore on deep squats.",
    });

    const before = api.getClientDetailCalls.length;
    act(() => s.onSaved?.());
    await waitFor(() =>
      expect(api.getClientDetailCalls.length).toBeGreaterThan(before),
    );
  });

  it("Swap on a Training single workout opens the swap sheet; a swap re-reads the tab", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    fireEvent.press(
      renderWithTheme(<>{props().tabStrip}</>).getByTestId(
        "client-tab-training",
      ),
    );
    type Slot = ReactElement<{
      refreshKey: number;
      onSwap: (a: { assignmentId: string; name: string | null }) => void;
    }>;
    const slot = () =>
      (props().tabBody as ReactElement<{ programmes: Slot }>).props.programmes;
    const before = slot().props.refreshKey;
    act(() => slot().props.onSwap({ assignmentId: "as-9", name: "Upper A" }));
    const s = useSwapWorkoutSheet.getState();
    expect(s).toMatchObject({
      open: true,
      clientId: "client-1",
      assignmentId: "as-9",
      currentName: "Upper A",
    });
    act(() => s.onSwapped?.());
    expect(slot().props.refreshKey).toBe(before + 1);
    await settle();
  });
});

describe("ClientDetailContainer — Body and Notes tabs (PER-213)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCaptured.props = null;
    mockParams.id = "client-1";
    mockParams.name = "Jordan";
    delete mockParams.tab;
  });

  const strip = () => renderWithTheme(<>{props().tabStrip}</>);
  type Body = ReactElement<Record<string, unknown>>;
  const body = () => props().tabBody as Body;

  it("Body gets the client, the coach's unit, the goal and Log weight", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    fireEvent.press(strip().getByTestId("client-tab-body"));
    expect(body().type).toBe(ClientBodyContainer);
    expect(body().props).toMatchObject({
      clientId: "client-1",
      clientFirst: "Jordan",
      weightUnit: "kg",
      goal: {
        targetKg: fullDetail().goal!.weight.targetKg,
        targetDate: "2026-09-01",
      },
      refreshKey: 0,
    });
    expect(props().tabFooter).toBeUndefined();

    // "Log weight for Jordan" opens the existing Log weight screen.
    act(() => (body().props.onLogWeight as () => void)());
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]/log-weight",
      params: { id: "client-1", name: "Jordan" },
    });

    // Pull to refresh and returning to the screen read the tab again.
    act(() => props().onRefresh());
    expect(body().props.refreshKey).toBe(2);
    act(() => focusCallbacks[0]?.());
    act(() => focusCallbacks[0]?.());
    expect(body().props.refreshKey).toBe(3);
    await settle();
  });

  it("Body is reachable in the client's first week (no Weight row there)", async () => {
    mockParams.tab = "body";
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail({ goal: null });
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    expect(body().type).toBe(ClientBodyContainer);
    expect(body().props.goal).toEqual({ targetKg: null, targetDate: null });
    expect(typeof body().props.onLogWeight).toBe("function");
  });

  it("Notes gets the private notes, and pins Add note and Send brief", async () => {
    const { adapters, api } = makeAdapters();
    const note = {
      id: "n-1",
      noteType: "general",
      title: "",
      content: "Left knee sore.",
      createdAt: "2026-10-14T09:00:00.000Z",
    };
    api.clientDetails["client-1"] = fullDetail({ notes: [note] });
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    fireEvent.press(strip().getByTestId("client-tab-notes"));
    expect(body().type).toBe(ClientNotesContainer);
    expect(body().props).toMatchObject({
      clientId: "client-1",
      clientFirst: "Jordan",
      privateNotes: [note],
      refreshKey: 0,
    });

    // A private entry opens the note sheet to edit; a save reads again.
    act(() =>
      (body().props.onEditPrivate as (e: unknown) => void)({
        id: "n-1",
        kind: "private",
        at: note.createdAt,
        text: "Left knee sore.",
      }),
    );
    const sheet = useCoachNoteSheet.getState();
    expect(sheet.editNote).toEqual({
      noteId: "n-1",
      content: "Left knee sore.",
    });
    act(() => sheet.onSaved?.());
    expect(body().props.refreshKey).toBe(1);

    const footer = props().tabFooter as ReactElement<{
      onAddNote: () => void;
      onSendBrief: () => void;
    }>;
    expect(footer.type).toBe(ClientNotesActions);
    act(() => footer.props.onAddNote());
    expect(useCoachNoteSheet.getState()).toMatchObject({
      open: true,
      clientId: "client-1",
      editNote: null,
    });
    act(() => footer.props.onSendBrief());
    const brief = useSendBriefSheet.getState();
    expect(brief).toMatchObject({
      open: true,
      clientId: "client-1",
      clientName: "Jordan",
    });
    // A sent brief reads the timeline again.
    act(() => brief.onSent?.());
    expect(body().props.refreshKey).toBe(2);
    await settle();
  });

  it("a refused notes read (coaching ended) hides Add note and Send brief", async () => {
    mockParams.tab = "notes";
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    expect((props().tabFooter as ReactElement).type).toBe(ClientNotesActions);
    const report = body().props.onRefusedChange as (r: boolean) => void;
    act(() => report(true));
    expect(props().tabFooter).toBeUndefined();
    // Any other failure keeps them (its Retry is on the tab).
    act(() => report(false));
    expect((props().tabFooter as ReactElement).type).toBe(ClientNotesActions);
  });
});

describe("ClientDetailContainer — tabs and fallbacks (PER-190)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCaptured.props = null;
    mockParams.id = "client-1";
    mockParams.name = "Jordan";
    delete mockParams.tab;
  });

  const strip = () => renderWithTheme(<>{props().tabStrip}</>);
  type Body = ReactElement<Record<string, unknown>>;
  const body = () => props().tabBody as Body;

  it("Resources, Settings and Nutrition render for this client", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());

    fireEvent.press(strip().getByTestId("client-tab-resources"));
    expect(body().type).toBe(ClientResourcesContainer);
    expect(body().props).toMatchObject({
      clientId: "client-1",
      clientName: "Jordan Blake",
      refreshKey: 0,
    });

    fireEvent.press(strip().getByTestId("client-tab-settings"));
    expect(body().type).toBe(ClientSettingsContainer);
    expect(body().props).toMatchObject({
      clientId: "client-1",
      clientFirst: "Jordan",
      ending: false,
    });
    // End coaching is the header's Remove client.
    const alert = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    act(() => (body().props.onEndCoaching as () => void)());
    expect(alert.mock.calls[0]?.[0]).toBe("Remove Jordan Blake?");
    alert.mockRestore();

    fireEvent.press(strip().getByTestId("client-tab-nutrition"));
    expect(body().type).toBe(ClientNutritionContainer);
    expect(body().key).toBe("client-1-0");
    // Pull-to-refresh remounts it with fresh reads.
    act(() => props().onRefresh());
    expect(body().key).toBe("client-1-1");

    // PER-213: Body is the C3.5b tab.
    fireEvent.press(strip().getByTestId("client-tab-body"));
    expect(body().type).toBe(ClientBodyContainer);

    // Back to Overview: the single scroll again.
    fireEvent.press(strip().getByTestId("client-tab-overview"));
    expect(props().tabBody).toBeNull();
    await settle();
  });

  it("before the aggregate lands, the route's name stands in", async () => {
    mockParams.tab = "settings";
    const { adapters } = makeAdapters();
    // No aggregate: the in-memory adapter fails, so detail stays null.
    renderWith(adapters);
    await waitFor(() => expect(props().error).not.toBeNull());
    expect(props().detail).toBeNull();
    expect(body().props.clientFirst).toBe("Jordan");
    expect(props().clientName).toBe("Jordan");

    const alert = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    act(() => props().onRemoveClient());
    expect(alert.mock.calls[0]?.[0]).toBe("Remove Jordan?");
    alert.mockRestore();

    act(() => props().onMessage!());
    expect(mockPush).toHaveBeenLastCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({ back: "Jordan" }),
      }),
    );

    // Start session takes the initials from the route's name.
    fireEvent.press(strip().getByTestId("client-tab-training"));
    const programmes = (
      body() as ReactElement<{
        programmes: ReactElement<{ onStartSession: (id: string) => void }>;
      }>
    ).props.programmes;
    act(() => programmes.props.onStartSession("w-1"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/session",
      params: {
        workoutId: "w-1",
        clientId: "client-1",
        clientName: "Jordan",
        clientInitials: "JO",
      },
    });
  });

  it("with no name at all, the copy says 'this client' and 'Client'", async () => {
    delete mockParams.name;
    mockParams.tab = "settings";
    const alert = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    const { adapters } = makeAdapters();
    renderWith(adapters);
    await waitFor(() => expect(props().error).not.toBeNull());
    expect(props().clientName).toBeNull();
    expect(body().props.clientFirst).toBe("your client");

    act(() => props().onRemoveClient());
    expect(alert.mock.calls[0]?.[0]).toBe("Remove this client?");

    act(() => props().onMessage!());
    expect(mockPush).toHaveBeenLastCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({ back: "Client" }),
      }),
    );

    mockSchedule.props = null;
    act(() => props().onSchedule!());
    expect(mockSchedule.props).toMatchObject({
      target: { client: { id: "client-1", name: "Client" } },
    });

    // Start session: no name, no initials.
    fireEvent.press(strip().getByTestId("client-tab-training"));
    const programmes = (
      body() as ReactElement<{
        programmes: ReactElement<{ onStartSession: (id: string) => void }>;
      }>
    ).props.programmes;
    act(() => programmes.props.onStartSession("w-1"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/session",
      params: {
        workoutId: "w-1",
        clientId: "client-1",
        clientName: "",
        clientInitials: "?",
      },
    });
    alert.mockRestore();
  });

  it("Start session takes the aggregate's initials once it lands", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    fireEvent.press(strip().getByTestId("client-tab-training"));
    const programmes = (
      body() as ReactElement<{
        programmes: ReactElement<{ onStartSession: (id: string) => void }>;
      }>
    ).props.programmes;
    act(() => programmes.props.onStartSession("w-1"));
    expect(mockPush).toHaveBeenLastCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({ clientInitials: "JB" }),
      }),
    );
  });

  it("no programme: Assign plan opens the sheet, and an assign reads the programme again", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    expect(props().activeProgramme).toBeNull();
    expect(props().planLine).toEqual({
      name: null,
      sub: "No programme yet",
      count: 0,
    });
    act(() => props().onAssignProgramme());
    expect(useAssignProgramSheet.getState().clientId).toBe("client-1");
    // The coach assigns one: the plan line follows.
    api.clientActiveProgrammes["client-1"] = ACTIVE;
    act(() => useAssignProgramSheet.getState().onAssigned?.());
    await waitFor(() =>
      expect(props().planLine.name).toBe("Strength Foundations"),
    );
  });

  it("a failed programme read keeps the plan line as it was", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    api.clientActiveProgrammes["client-1"] = ACTIVE;
    renderWith(adapters);
    await waitFor(() => expect(props().activeProgramme).not.toBeNull());
    api.shouldFail = true;
    act(() => props().onRefresh());
    await waitFor(() => expect(props().isRefreshing).toBe(false));
    expect(props().activeProgramme?.programId).toBe("p1");
    api.shouldFail = false;
  });
});

describe("ClientDetailContainer — what the client shares (PER-193)", () => {
  const SHARING = {
    workouts: false,
    food: false,
    body: false,
    habits: true,
    photos: true,
    sleep: false,
  };
  beforeEach(() => {
    jest.clearAllMocks();
    mockCaptured.props = null;
    mockParams.id = "client-1";
    mockParams.name = "Jordan";
    delete mockParams.tab;
  });

  const strip = () => renderWithTheme(<>{props().tabStrip}</>);
  type Body = ReactElement<Record<string, unknown>>;
  const body = () => props().tabBody as Body;

  it("hands the detail's sharing to Settings, the band and each tab", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail({ sharing: SHARING });
    renderWith(adapters);
    await waitFor(() => expect(props().detail?.sharing).toEqual(SHARING));

    const band = props().overviewSlots?.thisWeek as Body;
    expect(band.props.sharing).toEqual(SHARING);

    fireEvent.press(strip().getByTestId("client-tab-settings"));
    expect(body().type).toBe(ClientSettingsContainer);
    expect(body().props.sharing).toEqual(SHARING);

    fireEvent.press(strip().getByTestId("client-tab-body"));
    expect(body().type).toBe(ClientBodyContainer);
    expect(body().props.notShared).toBe(true);

    fireEvent.press(strip().getByTestId("client-tab-nutrition"));
    expect(body().type).toBe(ClientNutritionContainer);
    expect(body().props.foodNotShared).toBe(true);

    fireEvent.press(strip().getByTestId("client-tab-training"));
    expect(body().type).toBe(ClientTrainingContainer);
    expect(body().props.sharing).toEqual(SHARING);
  });

  it("an older server without sharing: nothing reads Not shared", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    fireEvent.press(strip().getByTestId("client-tab-settings"));
    expect(body().props.sharing).toBeNull();
    fireEvent.press(strip().getByTestId("client-tab-body"));
    expect(body().props.notShared).toBe(false);
    fireEvent.press(strip().getByTestId("client-tab-nutrition"));
    expect(body().props.foodNotShared).toBe(false);
  });
});

describe("ClientDetailContainer — header and tab strip (PER-189)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams.id = "client-1";
    mockParams.name = "Jordan";
    delete mockParams.tab;
  });

  function strip() {
    return renderWithTheme(<>{props().tabStrip}</>);
  }

  it("C3b: meta, Training pill, WK and In person from the page, trend and roster", async () => {
    jest.useFakeTimers({
      now: new Date("2026-12-07T12:00:00.000Z"),
      doNotFake: ["setTimeout", "setInterval", "setImmediate", "nextTick"],
    });
    try {
      const { adapters, api } = makeAdapters();
      api.clientDetails["client-1"] = fullDetail({
        thisWeek: {
          workoutsCompleted: 4,
          workoutsPlanned: 4,
          volumeKg: 12000,
          prs: 1,
          checkIns: 1,
        },
      });
      api.clientActiveProgrammes["client-1"] = ACTIVE;
      api.clientBodyTrends["client-1"] = [
        { date: "2026-12-01", weightKg: 82.0, bodyFat: null },
        { date: "2026-12-06", weightKg: 82.4, bodyFat: null },
      ];
      api.trainerClients = makeTrainerClients([
        {
          id: "client-1",
          lastSeenAt: "2026-12-07T10:00:00.000Z",
          delivery: "in_person",
        },
      ]);
      renderWith(adapters);
      await waitFor(() =>
        expect(props().header?.meta).toBe(
          "30 · 180 cm · 82.4 kg · active 2h ago",
        ),
      );
      await waitFor(() =>
        expect(props().header?.pills.map((p) => p.text)).toEqual([
          "4 of 4",
          "WK 4/12",
          "In person",
        ]),
      );
      expect(props().header?.pills[0]?.tone).toBe("success");
      expect(props().header?.compact).toBe(
        "Strength Foundations · wk 4/12 · 82.4 kg",
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it("C3.xb: the strip is the compact one on every tab but Overview", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    const on = () =>
      (props().tabStrip as ReactElement<{ compact: boolean }>).props.compact;
    expect(on()).toBe(false);
    fireEvent.press(strip().getByTestId("client-tab-body"));
    expect(on()).toBe(true);
    fireEvent.press(strip().getByTestId("client-tab-overview"));
    expect(on()).toBe(false);
  });

  it("C3b: 'Check-ins 1' counts the check-ins not reviewed yet", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    const base = {
      requestId: "rq",
      formId: "f1",
      title: "Weekly check-in",
      trigger: "weekly",
      periodKey: "2026-W49",
      sentAt: "2026-12-06T08:00:00.000Z",
      submittedAt: "2026-12-06T09:00:00.000Z",
      late: false,
      answers: {},
      replyText: null,
      version: { id: "v1", version: 1, questions: [] },
    };
    const storage = adapters.storage as InMemoryStorageAdapter;
    // The Overview's check-in read has filled the cache.
    storage.cacheCoachFormResponses("trainer-1", "client-1", [
      { ...base, id: "r1", reviewedAt: null },
      { ...base, id: "r2", reviewedAt: "2026-11-30T10:00:00.000Z" },
    ] as never);
    api.coachFormResponses["client-1"] = storage.getCachedCoachFormResponses(
      "trainer-1",
      "client-1",
    )!;
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    expect(
      strip().getByTestId("client-tab-check-ins-count").props.children,
    ).toBe("1");
    expect(strip().getByLabelText("Check-ins, 1 to review")).toBeTruthy();

    // A review written to the cache clears the count.
    storage.cacheCoachFormResponses("trainer-1", "client-1", [
      { ...base, id: "r1", reviewedAt: "2026-12-07T10:00:00.000Z" },
      { ...base, id: "r2", reviewedAt: "2026-11-30T10:00:00.000Z" },
    ] as never);
    act(() => storage.emitChange("cached_coach_form_responses"));
    await waitFor(() =>
      expect(strip().queryByTestId("client-tab-check-ins-count")).toBeNull(),
    );
  });

  it("C3b: no Check-ins badge once Check-ins are switched off, cached check-ins or not", async () => {
    const { adapters, api } = makeAdapters();
    api.clientDetails["client-1"] = fullDetail();
    const storage = adapters.storage as InMemoryStorageAdapter;
    storage.cacheCoachFormResponses("trainer-1", "client-1", [
      {
        id: "r1",
        requestId: "rq",
        formId: "f1",
        title: "Weekly check-in",
        trigger: "weekly",
        periodKey: "2026-W49",
        sentAt: "2026-12-06T08:00:00.000Z",
        submittedAt: "2026-12-06T09:00:00.000Z",
        late: false,
        answers: {},
        replyText: null,
        reviewedAt: null,
        version: { id: "v1", version: 1, questions: [] },
      },
    ] as never);
    const settings = (checkIns: boolean) => ({
      relationshipId: "rel-1",
      clientId: "client-1",
      trackTraining: true,
      trackCalories: true,
      sessionsPerWeek: null,
      features: {
        messages: true,
        checkIns,
        photos: true,
        habits: true,
        nutrition: true,
        resources: true,
      },
      alertMode: "default" as const,
      revision: 1,
      updatedAt: null,
    });
    // The Overview's check-in read returns the same check-in.
    api.coachFormResponses["client-1"] = storage.getCachedCoachFormResponses(
      "trainer-1",
      "client-1",
    )!;
    storage.cacheCoachClientSettings("trainer-1", "client-1", settings(true));
    api.clientSettings["client-1"] = settings(true);
    renderWith(adapters);
    await waitFor(() => expect(props().detail).not.toBeNull());
    expect(
      strip().getByTestId("client-tab-check-ins-count").props.children,
    ).toBe("1");

    // The coach switches Check-ins off: the cached check-in stays, the badge goes.
    api.clientSettings["client-1"] = settings(false);
    // Writing the settings cache tells its readers.
    act(() =>
      storage.cacheCoachClientSettings(
        "trainer-1",
        "client-1",
        settings(false),
      ),
    );
    await waitFor(() =>
      expect(strip().queryByTestId("client-tab-check-ins-count")).toBeNull(),
    );
    expect(
      storage.getCachedCoachFormResponses("trainer-1", "client-1"),
    ).toHaveLength(1);
  });
});
