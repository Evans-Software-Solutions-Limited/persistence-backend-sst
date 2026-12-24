import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { TrainOverviewPresenterProps } from "@/ui/presenters/TrainOverviewPresenter";
import type {
  ActiveProgramme,
  HomePayload,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import type { HabitConfig } from "@/domain/models/habit-config";
import type { HabitCompletion } from "@/domain/models/habit-completion";
import type { WorkoutSession } from "@/domain/models/session";
import { noteSessionSynced } from "@/domain/services/programmeOrder.service";

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

const mockPush = jest.fn();
let mockFocusCallback: (() => void | (() => void)) | null = null;
jest.mock("expo-router", () => {
  const React = jest.requireActual("react") as typeof import("react");
  return {
    useRouter: () => ({ push: mockPush }),
    // Run the focus callback once on mount (= first focus, which
    // useRefreshOnFocus skips) so the container's focus-refresh wiring doesn't
    // throw and existing assertions are unaffected.
    useFocusEffect: (cb: () => void | (() => void)) => {
      mockFocusCallback = cb;
      React.useEffect(cb, [cb]);
    },
  };
});

const captured: { props: TrainOverviewPresenterProps | null } = { props: null };
jest.mock("@/ui/presenters/TrainOverviewPresenter", () => ({
  TrainOverviewPresenter: (props: TrainOverviewPresenterProps) => {
    captured.props = props;
    return null;
  },
}));

const mockCapGate = { isOverLimit: false, onLocked: jest.fn() };
jest.mock("@/ui/hooks/useWorkoutTotalCapGate", () => ({
  useWorkoutTotalCapGate: () => mockCapGate,
}));

/* eslint-disable import/first */
import { TrainOverviewContainer } from "@/ui/containers/TrainOverviewContainer";
import { agreedOn, consentOf } from "./translationConsentKit";
import { settle } from "../../../../__tests__/settle";
/* eslint-enable import/first */

const USER = "u-1";

function homePayload(): HomePayload {
  return {
    rings: {
      move: { current: 0, target: 100, pct: 0, unit: "" },
      train: { current: 0, target: 100, pct: 0, unit: "" },
      fuel: "gated",
      todayPct: 0,
    },
    micro: { streak: 0, water: null, strain: null, sleep: null },
    weeklyVolume: {
      days: [],
      totalKg: 0,
      deltaPct: null,
      workouts: { completed: 0, target: 0 },
    },
    recentPRs: [],
    habits: [],
    todayWorkout: [],
    activeProgramme: {
      assignmentId: "pa-1",
      programId: "p-1",
      name: "Strength Foundations",
      week: 2,
      totalWeeks: 8,
      endDate: null,
      startDate: "2026-06-01",
      assignedByName: "Coach Jane",
    },
    todaysTraining: [],
  };
}

function makeAdapters(): {
  adapters: Adapters;
  storage: InMemoryStorageAdapter;
} {
  const api = new InMemoryApiAdapter();
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: USER,
    email: "athlete@x.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const storage = new InMemoryStorageAdapter();
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(true),
  };
  return { adapters, storage };
}

function renderContainer(adapters: Adapters) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
  return render(<TrainOverviewContainer />, { wrapper });
}

function props(): TrainOverviewPresenterProps {
  if (!captured.props) throw new Error("presenter not rendered");
  return captured.props;
}

describe("<TrainOverviewContainer>", () => {
  beforeEach(() => {
    captured.props = null;
    mockPush.mockReset();
    mockCapGate.isOverLimit = false;
    mockCapGate.onLocked.mockReset();
    jest.restoreAllMocks();
  });

  it("passes the cached active programme + today's training to the presenter", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());

    renderContainer(adapters);

    await waitFor(() =>
      expect(props().activeProgramme?.name).toBe("Strength Foundations"),
    );
    expect(props().activeProgramme?.week).toBe(2);
    expect(props().todaysTraining).toEqual([]);
  });

  it("onOpenWorkout routes to the workout detail screen", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());

    renderContainer(adapters);
    await waitFor(() => expect(captured.props).not.toBeNull());

    props().onOpenWorkout("w-9");
    expect(mockPush).toHaveBeenCalledWith("/(app)/workouts/w-9");
    await settle();
  });

  it("onOpenProgramme routes to the athlete programme view (not the coach editor)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());

    renderContainer(adapters);
    await waitFor(() => expect(props().activeProgramme?.programId).toBe("p-1"));

    props().onOpenProgramme?.();
    expect(mockPush).toHaveBeenCalledWith("/(app)/programs/view/p-1");
  });

  it("does not fall back to another coach's programme when the relationship assignment explicitly has none", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    (adapters.api as InMemoryApiAdapter).clientRelationships = [
      {
        relationshipId: "rel-1",
        trainerId: "coach-a",
        trainerName: "Coach A",
        trainerRole: "personal_trainer",
        trainerAvatarUrl: null,
        status: "active",
        relationshipReason: null,
        since: "2026-06-01T00:00:00.000Z",
        initiatedBy: "trainer",
        assignment: {
          activeProgramme: null,
          upcomingWorkouts: [],
          habits: [],
          nutritionTarget: null,
          activeGoal: null,
          visibleBriefs: [],
        },
      },
    ];

    renderContainer(adapters);

    await waitFor(() => expect(props().coaching?.assignmentLoaded).toBe(true));
    expect(props().activeProgramme).toBeNull();
    props().onOpenProgramme?.();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("a coach's notes are translated only while that is agreed (PER-246)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    const api = adapters.api as InMemoryApiAdapter;
    const [withCoach] = sequenceRelationship([]);
    const content = { id: "t1", text: "Rest well.", sourceLanguage: "de" };
    withCoach!.assignment.visibleBriefs = [
      {
        id: "n1",
        content: "Gut ausruhen.",
        createdAt: "2026-11-01T00:00:00.000Z",
        translations: { content },
      },
    ] as never[];
    api.clientRelationships = [withCoach!];
    api.translationConsents = [consentOf({ other: { id: "coach-a" } })];
    renderContainer(adapters);
    const note = () => props().coaching?.visibleBriefs[0];
    await waitFor(() => expect(note()?.content).toBe("Gut ausruhen."));
    await waitFor(() => expect(api.translationConsentsCalls).toBe(1));
    expect(note()?.translations).toBeUndefined();

    // Agreed in the chat: shown on coming back.
    api.translationConsents = [agreedOn({ other: { id: "coach-a" } })];
    await act(async () => void mockFocusCallback?.());
    await waitFor(() => expect(note()?.translations).toEqual({ content }));
  });

  it("onRefresh refetches the home payload from the network", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    const getHome = jest.spyOn(adapters.api, "getHome");

    renderContainer(adapters);
    await waitFor(() =>
      expect(props().activeProgramme?.name).toBe("Strength Foundations"),
    );

    const before = getHome.mock.calls.length;
    await act(async () => {
      props().onRefresh();
    });
    await waitFor(() =>
      expect(getHome.mock.calls.length).toBeGreaterThan(before),
    );
  });

  it("refetches active relationships when the kept-alive tab regains focus", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    const getRelationships = jest.spyOn(adapters.api, "getClientRelationships");

    renderContainer(adapters);
    await waitFor(() => expect(mockFocusCallback).not.toBeNull());
    const before = getRelationships.mock.calls.length;
    await act(async () => {
      mockFocusCallback?.();
    });
    await waitFor(() =>
      expect(getRelationships.mock.calls.length).toBeGreaterThan(before),
    );
    expect((adapters.api as InMemoryApiAdapter).analyticsEvents).toContainEqual(
      { name: "coaching_overview_opened" },
    );
  });
});

// ── PER-140: programmes in order with Next ─────────────────────────────────

const seqRow = (
  i: number,
  workoutId: string,
  name: string,
): TodaysTrainingItem => ({
  assignmentId: `wa-${i}`,
  workoutId,
  name,
  estimatedDurationMinutes: 50,
  dueDate: null,
  assignedByType: "personal_trainer",
  assignedByName: "Ellie Hart",
  sequenceIndex: i,
});

const DATED: TodaysTrainingItem = {
  assignmentId: "wa-dated",
  workoutId: "w-old",
  name: "Old plan day",
  estimatedDurationMinutes: 40,
  dueDate: "2026-11-30",
  assignedByType: "personal_trainer",
  assignedByName: "Ellie Hart",
};

function sequenceRelationship(rows: TodaysTrainingItem[]) {
  return [
    {
      relationshipId: "rel-1",
      trainerId: "coach-a",
      trainerName: "Ellie Hart",
      trainerRole: "personal_trainer",
      trainerAvatarUrl: null,
      status: "active" as const,
      relationshipReason: null,
      since: "2026-06-01T00:00:00.000Z",
      initiatedBy: "trainer" as const,
      assignment: {
        activeProgramme: {
          assignmentId: "pa-1",
          programId: "p-1",
          name: "Lean bulk",
          week: 1,
          totalWeeks: 12,
          endDate: null,
          startDate: "2026-11-01",
          assignedByName: "Ellie Hart",
          scheduleMode: "sequence" as const,
          nextAssignmentId: "wa-0",
          weekOfProgramme: { week: 6, of: 12 },
        },
        upcomingWorkouts: rows,
        habits: [],
        nutritionTarget: null,
        activeGoal: null,
        visibleBriefs: [],
      },
    },
  ];
}

function finished(id: string, workoutId: string): WorkoutSession {
  const now = new Date().toISOString();
  return {
    id,
    userId: USER,
    workoutId,
    name: "Done",
    status: "completed",
    startedAt: now,
    completedAt: now,
    exercises: [],
    notes: null,
  };
}

/**
 * The #598 race tests wait on the cache read, a server read and a sync
 * re-read. RTL's own 1s `asyncUtilTimeout` (not jest's testTimeout) governs
 * `waitFor`, and on a busy two-core CI runner those reads can miss it: "keeps
 * Next moved on when a refresh lands before the session sync" failed exactly
 * that way on #614's CI run (Upper A still listed when the 1s ran out). Widened
 * per call, not globally (as in #603 / #607); the poll still exits as soon as
 * the assertion passes.
 */
const SETTLE = { timeout: 5000 };

describe("<TrainOverviewContainer> PER-140 programme order", () => {
  beforeEach(() => {
    captured.props = null;
    mockPush.mockReset();
    mockCapGate.isOverLimit = false;
    mockCapGate.onLocked.mockReset();
  });

  it("puts the programme's workouts in order with Next first and keeps dated rows as today", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    (adapters.api as InMemoryApiAdapter).clientRelationships =
      sequenceRelationship([
        DATED,
        seqRow(2, "w-c", "Upper B"),
        seqRow(0, "w-a", "Upper A"),
        seqRow(1, "w-b", "Lower A"),
      ]);

    renderContainer(adapters);

    await waitFor(() => expect(props().inOrder).toHaveLength(3));
    expect(props().inOrder!.map((r) => r.name)).toEqual([
      "Upper A",
      "Lower A",
      "Upper B",
    ]);
    expect(props().todaysTraining).toEqual([DATED]);
  });

  it("moves Next on immediately when this phone finishes it offline", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    (adapters.api as InMemoryApiAdapter).clientRelationships =
      sequenceRelationship([
        seqRow(0, "w-a", "Upper A"),
        seqRow(1, "w-b", "Lower A"),
        seqRow(2, "w-c", "Upper B"),
      ]);
    // Finished on this phone, not yet on the server.
    storage.saveTrainingLogEntry(USER, finished("local-s1", "w-a"));

    renderContainer(adapters);

    await waitFor(() => expect(props().inOrder?.[0]?.name).toBe("Lower A"));
    expect(props().inOrder).toHaveLength(2);
  });

  it("an out-of-order workout done offline leaves Next where it is", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    (adapters.api as InMemoryApiAdapter).clientRelationships =
      sequenceRelationship([
        seqRow(0, "w-a", "Upper A"),
        seqRow(1, "w-b", "Lower A"),
        seqRow(2, "w-c", "Upper B"),
      ]);
    storage.saveTrainingLogEntry(USER, finished("local-s2", "w-c"));

    renderContainer(adapters);

    await waitFor(() =>
      expect(props().inOrder?.map((r) => r.name)).toEqual([
        "Upper A",
        "Lower A",
      ]),
    );
  });

  it("keeps Next moved on when a refresh lands before the session sync (Inspector Brad, #598)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    const api = adapters.api as InMemoryApiAdapter;
    api.clientRelationships = sequenceRelationship([
      seqRow(0, "w-race", "Upper A"),
      seqRow(1, "w-race-b", "Lower A"),
    ]);
    // Finished offline a minute ago; not on the server yet.
    const done = finished("local-race", "w-race");
    const earlier = new Date(Date.now() - 60_000).toISOString();
    storage.saveTrainingLogEntry(USER, {
      ...done,
      startedAt: earlier,
      completedAt: earlier,
    });

    renderContainer(adapters);
    await waitFor(
      () => expect(props().inOrder?.[0]?.name).toBe("Lower A"),
      SETTLE,
    );

    // Back online: the refresh returns before the queued session lands, so
    // the server still has Upper A open.
    await act(async () => {
      props().onRefresh();
    });
    await waitFor(() => expect(props().isRefreshing).toBe(false), SETTLE);
    expect(props().inOrder?.[0]?.name).toBe("Lower A");

    // Then the session syncs and the log row takes its server id.
    act(() => {
      noteSessionSynced("srv-race");
      storage.linkTrainingLogSessionId("local-race", "srv-race");
      storage.emitChange("training_log");
    });
    await waitFor(
      () => expect(props().inOrder?.map((r) => r.name)).toEqual(["Lower A"]),
      SETTLE,
    );
  });

  it("Start opens the session for Next, behind the free-tier lock", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    renderContainer(adapters);
    await waitFor(() => expect(captured.props).not.toBeNull(), SETTLE);

    props().onStartWorkout?.("w-a");
    expect(mockPush).toHaveBeenCalledWith("/(app)/session?workoutId=w-a");

    mockCapGate.isOverLimit = true;
    mockPush.mockReset();
    props().onStartWorkout?.("w-a");
    expect(mockCapGate.onLocked).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
    await settle();
  });

  it("keeps Next moved on when a refresh sent before the sync is answered after it (Inspector Brad, #598)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    const api = adapters.api as InMemoryApiAdapter;
    api.clientRelationships = sequenceRelationship([
      seqRow(0, "w-slow", "Upper A"),
      seqRow(1, "w-slow-b", "Lower A"),
    ]);
    const earlier = new Date(Date.now() - 60_000).toISOString();
    storage.saveTrainingLogEntry(USER, {
      ...finished("local-slow", "w-slow"),
      startedAt: earlier,
      completedAt: earlier,
    });
    renderContainer(adapters);
    await waitFor(
      () => expect(props().inOrder?.[0]?.name).toBe("Lower A"),
      SETTLE,
    );

    // Back online: a refresh is sent while the session is still queued, so
    // the server's answer still has Upper A open (fresh objects, as JSON).
    const stale = JSON.parse(JSON.stringify(api.clientRelationships));
    let answer!: () => void;
    jest.spyOn(api, "getClientRelationships").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve({ ok: true, value: stale });
        }),
    );
    act(() => props().onRefresh());

    // The session reaches the server and is renamed before the answer lands.
    act(() => {
      noteSessionSynced("srv-slow", {
        at: new Date(Date.now() + 1_000).toISOString(),
      });
      storage.linkTrainingLogSessionId("local-slow", "srv-slow");
      storage.emitChange("training_log");
    });
    await act(async () => answer());
    await waitFor(() => expect(props().isRefreshing).toBe(false), SETTLE);
    expect(props().inOrder?.map((r) => r.name)).toEqual(["Lower A"]);
  });

  it("a session that synced while Train wasn't watching still moves Next (Inspector Brad, #598)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    (adapters.api as InMemoryApiAdapter).clientRelationships =
      sequenceRelationship([
        seqRow(0, "w-miss", "Upper A"),
        seqRow(1, "w-miss-b", "Lower A"),
      ]);
    renderContainer(adapters);
    await waitFor(
      () => expect(props().inOrder?.[0]?.name).toBe("Upper A"),
      SETTLE,
    );

    // Finished before that read was sent, synced after it. The sync layer
    // notes it; the training log first holds it under its server id, so
    // Train never saw it as local.
    const earlier = new Date(Date.now() - 60_000).toISOString();
    act(() => {
      noteSessionSynced("srv-miss", {
        at: new Date(Date.now() + 1_000).toISOString(),
      });
      storage.saveTrainingLogEntry(USER, {
        ...finished("srv-miss", "w-miss"),
        startedAt: earlier,
        completedAt: earlier,
      });
      storage.emitChange("training_log");
    });
    await waitFor(
      () => expect(props().inOrder?.map((r) => r.name)).toEqual(["Lower A"]),
      SETTLE,
    );
  });

  it("reads again when its read was sent while the session POST was in flight (Inspector Brad, #598)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    const api = adapters.api as InMemoryApiAdapter;
    api.clientRelationships = sequenceRelationship([
      seqRow(0, "w-fly", "Upper A"),
      seqRow(1, "w-fly-b", "Lower A"),
      seqRow(2, "w-fly", "Upper A again"),
    ]);
    const earlier = new Date(Date.now() - 60_000).toISOString();
    storage.saveTrainingLogEntry(USER, {
      ...finished("local-fly", "w-fly"),
      startedAt: earlier,
      completedAt: earlier,
    });
    const getRelationships = jest.spyOn(api, "getClientRelationships");
    renderContainer(adapters);
    await waitFor(
      () => expect(props().inOrder?.[0]?.name).toBe("Lower A"),
      SETTLE,
    );
    const reads = getRelationships.mock.calls.length;

    // The shown read went out after the POST left and before it landed: the
    // server may already have moved Next. The sync is noted around it.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
      noteSessionSynced("srv-fly", {
        sentAt: new Date(Date.now() - 60_000).toISOString(),
        // 1 ms back: the shown read (sent at least 5 ms ago) is still inside
        // the POST's window, and the follow-up read can't share the sync's
        // millisecond, which by design counts as unsettled and reads again.
        at: new Date(Date.now() - 1).toISOString(),
      });
      storage.linkTrainingLogSessionId("local-fly", "srv-fly");
      storage.emitChange("training_log");
    });

    // One more read, sent after the sync, settles it; and only one.
    await waitFor(
      () => expect(getRelationships.mock.calls.length).toBe(reads + 1),
      SETTLE,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(getRelationships.mock.calls.length).toBe(reads + 1);
  });

  it("reads Next's exercise count for C2f's day line, and only for Next (PER-184)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    const api = adapters.api as InMemoryApiAdapter;
    const workout = (id: string, exercises: number) => ({
      id,
      name: id,
      description: null,
      createdBy: "coach-a",
      visibility: "private" as const,
      estimatedDurationMinutes: 55,
      showInOwnerLibrary: true,
      exercises: Array.from({ length: exercises }, (_, i) => ({
        id: `${id}-we-${i}`,
        exerciseId: `ex-${i}`,
        sortOrder: i,
        supersetGroup: null,
        targetSets: 3,
        targetRepsMin: 8,
        targetRepsMax: 8,
        targetDurationSeconds: null,
        restSeconds: 90,
        notes: null,
        exercise: null,
      })),
      createdAt: "",
      updatedAt: "",
    });
    api.workouts = [workout("w-cnt-a", 7), workout("w-cnt-b", 4)];
    api.clientRelationships = sequenceRelationship([
      seqRow(0, "w-cnt-a", "Upper A"),
      seqRow(1, "w-cnt-b", "Lower A"),
    ]);
    const getWorkout = jest.spyOn(api, "getWorkout");

    renderContainer(adapters);
    await waitFor(() => expect(props().nextExerciseCount).toBe(7), SETTLE);
    expect(getWorkout).toHaveBeenCalledWith("w-cnt-a");
    expect(getWorkout).not.toHaveBeenCalledWith("w-cnt-b");

    // Next moves on (finished on this phone): the new Next's count is read.
    act(() => {
      storage.saveTrainingLogEntry(USER, finished("local-cnt", "w-cnt-a"));
      storage.emitChange("training_log");
    });
    await waitFor(
      () => expect(props().inOrder?.[0]?.name).toBe("Lower A"),
      SETTLE,
    );
    await waitFor(() => expect(props().nextExerciseCount).toBe(4), SETTLE);
  });

  it("reads Next's count again when a refresh re-reads the rows and the coach edited it in place (PER-184)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    const api = adapters.api as InMemoryApiAdapter;
    const workout = (exercises: number) => ({
      id: "w-edit",
      name: "Upper A",
      description: null,
      createdBy: "coach-a",
      visibility: "private" as const,
      estimatedDurationMinutes: 55,
      showInOwnerLibrary: true,
      exercises: Array.from({ length: exercises }, (_, i) => ({
        id: `w-edit-we-${i}`,
        exerciseId: `ex-${i}`,
        sortOrder: i,
        supersetGroup: null,
        targetSets: 3,
        targetRepsMin: 8,
        targetRepsMax: 8,
        targetDurationSeconds: null,
        restSeconds: 90,
        notes: null,
        exercise: null,
      })),
      createdAt: "",
      updatedAt: "",
    });
    api.workouts = [workout(7)];
    api.clientRelationships = sequenceRelationship([
      seqRow(0, "w-edit", "Upper A"),
    ]);

    renderContainer(adapters);
    await waitFor(() => expect(props().nextExerciseCount).toBe(7), SETTLE);

    // Quick edit adds an exercise to the same workout (same id); the server's
    // next read of the rows is a fresh response.
    api.workouts = [workout(8)];
    api.clientRelationships = sequenceRelationship([
      seqRow(0, "w-edit", "Upper A"),
    ]);
    await act(async () => {
      props().onRefresh();
    });
    await waitFor(() => expect(props().nextExerciseCount).toBe(8), SETTLE);

    // Refresh on focus re-reads it too.
    api.workouts = [workout(6)];
    api.clientRelationships = sequenceRelationship([
      seqRow(0, "w-edit", "Upper A"),
    ]);
    await act(async () => {
      mockFocusCallback?.();
    });
    await waitFor(() => expect(props().nextExerciseCount).toBe(6), SETTLE);
  });

  it("leaves the count out when Next's workout can't be read", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheHome(USER, homePayload());
    const api = adapters.api as InMemoryApiAdapter;
    api.clientRelationships = sequenceRelationship([
      seqRow(0, "w-missing", "Upper A"),
    ]);
    const getWorkout = jest.spyOn(api, "getWorkout");
    renderContainer(adapters);
    await waitFor(
      () => expect(getWorkout).toHaveBeenCalledWith("w-missing"),
      SETTLE,
    );
    await act(async () => {});
    expect(props().nextExerciseCount).toBeNull();
  });
});

describe("<TrainOverviewContainer> every workout done (PER-170)", () => {
  beforeEach(() => {
    captured.props = null;
  });

  const dated = (n: number): TodaysTrainingItem[] =>
    Array.from({ length: n }, (_, i) => ({
      ...DATED,
      assignmentId: `wd-${i}`,
      workoutId: `w-d${i}`,
    }));
  const sequence = (n: number) =>
    Array.from({ length: n }, (_, i) => seqRow(i, `w-s${i}`, `Seq ${i}`));

  async function allDone(
    rows: TodaysTrainingItem[],
    opts: { finishedHere?: number; next?: string | null } = {},
  ) {
    const { adapters, storage } = makeAdapters();
    const [ellies] = sequenceRelationship(rows);
    const { assignment } = ellies!;
    (adapters.api as InMemoryApiAdapter).clientRelationships = [
      {
        ...ellies!,
        assignment: {
          ...assignment,
          activeProgramme: {
            ...assignment.activeProgramme,
            nextAssignmentId: opts.next === undefined ? "wa-0" : opts.next,
          },
        },
      },
    ];
    for (let i = 0; i < (opts.finishedHere ?? 0); i++)
      storage.saveTrainingLogEntry(USER, finished(`local-${i}`, `w-s${i}`));
    renderContainer(adapters);
    await waitFor(() =>
      expect(props().activeProgramme?.name).toBe("Lean bulk"),
    );
    return props().allDone;
  }

  it("the server has no Next left", async () => {
    expect(await allDone([], { next: null })).toBe(true);
  });

  it("not while one is open", async () => {
    expect(await allDone(sequence(2), { finishedHere: 1 })).toBe(false);
  });

  it("every one finished on this phone, though the read still names a Next", async () => {
    expect(await allDone(sequence(3), { finishedHere: 3 })).toBe(true);
    captured.props = null;
    expect(
      await allDone([...dated(14), ...sequence(5)], { finishedHere: 5 }),
    ).toBe(true);
  });

  it("not when the read is cut off at the server's cap (20 per coach, dated first)", async () => {
    expect(await allDone(dated(20))).toBe(false);
    captured.props = null;
    expect(
      await allDone([...dated(15), ...sequence(5)], { finishedHere: 5 }),
    ).toBe(false);
  });
});

describe("<TrainOverviewContainer> habits this week (PER-247)", () => {
  beforeEach(() => {
    captured.props = null;
    mockPush.mockReset();
  });

  const habit = (
    category: HabitConfig["category"],
    goalId: string | null,
  ): HabitConfig => ({
    category,
    enabled: true,
    goalId,
    assignedByCoach: true,
    assignedByName: "Ellie Hart",
    locked: false,
    targetValue: 4,
    unit: "",
    period: "weekly",
    completionRule: "count",
    daysPerWeek: null,
    tolerancePct: null,
    pending: null,
  });
  const today = () => {
    const d = new Date();
    const two = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  };
  const done = (
    id: string,
    goalId: string,
    value: number | null = null,
  ): HabitCompletion => ({
    id,
    userId: USER,
    goalId,
    completedAt: `${today()}T09:00:00.000Z`,
    localCompletedDate: today(),
    value,
  });

  it("counts the days hit from the same grid as Home", async () => {
    const { adapters } = makeAdapters();
    (adapters.api as InMemoryApiAdapter).habitCompletions = [
      done("c1", "g-water"),
      done("derived-g-gym-x", "g-gym", 2),
    ];
    renderContainer(adapters);
    const hits = (h: HabitConfig) => props().habitHits!(h);
    await waitFor(() => expect(hits(habit("water", "g-water"))).toBe(1));
    // Two sessions in one day are two.
    expect(hits(habit("gym", "g-gym"))).toBe(2);
    expect(hits(habit("calories", "g-cal"))).toBe(0);
    expect(hits(habit("steps", null))).toBeNull();
  });

  it("an older server that only says which days: the gym bar stays out", async () => {
    const { adapters } = makeAdapters();
    (adapters.api as InMemoryApiAdapter).habitCompletions = [
      done("c1", "g-water"),
      done("derived-g-gym-x", "g-gym"),
    ];
    renderContainer(adapters);
    await waitFor(() =>
      expect(props().habitHits!(habit("water", "g-water"))).toBe(1),
    );
    expect(props().habitHits!(habit("gym", "g-gym"))).toBeNull();
    // Nothing trained is 0 whichever server says so.
    expect(props().habitHits!(habit("gym", "g-other"))).toBe(0);
  });

  it("offline, gym and calories aren't known, so they're never a false 0", async () => {
    const { adapters, storage } = makeAdapters();
    const api = adapters.api as InMemoryApiAdapter;
    // An account of its own: reads are remembered per user.
    const auth = adapters.auth as InMemoryAuthAdapter;
    auth.currentSession = { ...auth.currentSession!, userId: "u-habits" };
    storage.cacheHabitCompletions("u-habits", [
      { ...done("c1", "g-water"), userId: "u-habits" },
    ]);
    api.shouldFail = true;
    api.failError = { kind: "api", code: "network", message: "offline" };
    renderContainer(adapters);
    await waitFor(() =>
      expect(props().habitHits!(habit("water", "g-water"))).toBe(1),
    );
    expect(props().habitHits!(habit("gym", "g-gym"))).toBeNull();
    expect(props().habitHits!(habit("calories", "g-cal"))).toBeNull();
  });

  it("Manage opens habit setup and the nutrition target opens Fuel", async () => {
    renderContainer(makeAdapters().adapters);
    // Let the first reads land inside act.
    await act(async () => {});
    props().onManageHabits?.();
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/habits-setup");
    props().onOpenNutrition?.();
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/(tabs)/fuel");
  });
});

describe("<TrainOverviewContainer> inside a coach's page (PER-242)", () => {
  const ELLIE = { trainerId: "coach-a", name: "Ellie Hart" };
  const JANE = { trainerId: "coach-b", name: "Coach Jane" };
  const page = (adapters: Adapters, ui: ReactNode) => (
    <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>
  );
  beforeEach(() => {
    captured.props = null;
  });

  it("shows the coach it's given, not the first relationship", async () => {
    const { adapters } = makeAdapters();
    const [ellies] = sequenceRelationship([]);
    (adapters.api as InMemoryApiAdapter).clientRelationships = [
      {
        ...ellies!,
        relationshipId: "rel-2",
        trainerId: "coach-b",
        trainerName: "Coach Jane",
        assignment: { ...ellies!.assignment, activeProgramme: null },
      },
      ellies!,
    ];
    render(
      page(
        adapters,
        <TrainOverviewContainer coach={ELLIE} otherCoaches={[JANE]} />,
      ),
    );
    await waitFor(() => expect(props().coaching?.coachName).toBe("Ellie Hart"));
    expect(props().activeProgramme?.name).toBe("Lean bulk");
    expect(props().embedded).toBe(true);
  });

  describe("offline, with no relationship read", () => {
    // Reads never come back, so only the cached Home payload can show.
    async function offline(
      user: string,
      home: Partial<HomePayload>,
      ui: ReactNode,
    ) {
      const { adapters, storage } = makeAdapters();
      // An account of its own: relationship reads are remembered per user.
      const auth = adapters.auth as InMemoryAuthAdapter;
      auth.currentSession = { ...auth.currentSession!, userId: user };
      storage.cacheHome(user, { ...homePayload(), ...home });
      jest
        .spyOn(adapters.api, "getClientRelationships")
        .mockReturnValue(new Promise(() => {}));
      jest
        .spyOn(adapters.api, "getHome")
        .mockReturnValue(new Promise(() => {}));
      const view = render(page(adapters, ui));
      await act(async () => {});
      return {
        show: async (next: ReactNode) => {
          view.rerender(page(adapters, next));
          await act(async () => {});
        },
      };
    }
    const programme = (over: Partial<ActiveProgramme>): ActiveProgramme => ({
      ...homePayload().activeProgramme!,
      scheduleMode: "sequence",
      nextAssignmentId: "wa-0",
      ...over,
    });
    const next = (assignedByName: string | null) => ({
      ...seqRow(0, "w-1", "Upper A"),
      assignedByName,
    });
    const names = () => props().inOrder?.map((r) => r.name);

    it("another coach's programme and workouts aren't shown as this one's", async () => {
      const view = await offline(
        "u-other",
        {
          activeProgramme: programme({ assignedByName: "Coach Jane" }),
          todaysTraining: [next("Coach Jane")],
        },
        <TrainOverviewContainer coach={ELLIE} otherCoaches={[JANE]} />,
      );
      expect(props().activeProgramme).toBeNull();
      expect(names()).toEqual([]);
      // Coach Jane's own page does show it.
      await view.show(
        <TrainOverviewContainer coach={JANE} otherCoaches={[ELLIE]} />,
      );
      expect(props().activeProgramme?.name).toBe("Strength Foundations");
      expect(names()).toEqual(["Upper A"]);
    });

    it("the athlete's own programme isn't shown as the coach's", async () => {
      await offline(
        "u-own",
        {
          activeProgramme: programme({
            assignedById: "u-own",
            assignedByName: "Sam Patel",
          }),
          todaysTraining: [next("Sam Patel")],
        },
        <TrainOverviewContainer coach={ELLIE} />,
      );
      expect(props().activeProgramme).toBeNull();
      expect(names()).toEqual([]);
    });

    it("a programme from another coach with no name isn't shown as this one's", async () => {
      const NAMELESS = { trainerId: "coach-c", name: "Your coach" };
      const view = await offline(
        "u-nameless",
        {
          activeProgramme: programme({
            assignedById: "coach-c",
            assignedByName: null,
          }),
          todaysTraining: [next(null)],
        },
        <TrainOverviewContainer coach={ELLIE} otherCoaches={[NAMELESS]} />,
      );
      expect(props().activeProgramme).toBeNull();
      expect(names()).toEqual([]);
      // Their own page still has it, with Next.
      await view.show(
        <TrainOverviewContainer coach={NAMELESS} otherCoaches={[ELLIE]} />,
      );
      expect(props().activeProgramme?.name).toBe("Strength Foundations");
      expect(names()).toEqual(["Upper A"]);
    });

    it("the coach's own programme still shows, without anyone else's workouts", async () => {
      await offline(
        "u-ellie",
        {
          activeProgramme: programme({
            assignedById: "coach-a",
            assignedByName: "Ellie Hart",
          }),
          todaysTraining: [
            next("Ellie Hart"),
            { ...DATED, assignedByName: "Ellie Hart" },
            { ...DATED, assignmentId: "wa-j", assignedByName: "Coach Jane" },
          ],
        },
        <TrainOverviewContainer coach={ELLIE} otherCoaches={[JANE]} />,
      );
      expect(props().activeProgramme?.name).toBe("Strength Foundations");
      expect(names()).toEqual(["Upper A"]);
      expect(props().todaysTraining.map((r) => r.assignmentId)).toEqual([
        "wa-dated",
      ]);
    });

    it("a workout this coach set shows beside the athlete's own programme", async () => {
      await offline(
        "u-single",
        {
          activeProgramme: programme({
            assignedById: "u-single",
            assignedByName: "Sam Patel",
          }),
          todaysTraining: [next("Sam Patel"), DATED],
        },
        <TrainOverviewContainer coach={ELLIE} />,
      );
      expect(props().activeProgramme).toBeNull();
      expect(names()).toEqual([]);
      expect(props().todaysTraining).toEqual([DATED]);
    });

    it("tells two coaches with the same name apart", async () => {
      const OTHER_ELLIE = { trainerId: "coach-d", name: "Ellie Hart" };
      const view = await offline(
        "u-same",
        {
          activeProgramme: programme({
            assignedById: "coach-d",
            assignedByName: "Ellie Hart",
          }),
          todaysTraining: [next("Ellie Hart")],
        },
        <TrainOverviewContainer coach={ELLIE} otherCoaches={[OTHER_ELLIE]} />,
      );
      expect(props().activeProgramme).toBeNull();
      expect(names()).toEqual([]);
      await view.show(
        <TrainOverviewContainer coach={OTHER_ELLIE} otherCoaches={[ELLIE]} />,
      );
      expect(props().activeProgramme?.name).toBe("Strength Foundations");
      expect(names()).toEqual(["Upper A"]);
    });

    it.each([
      ["with no name", "Your coach", null],
      ["with the same name", "Ellie Hart", "Ellie Hart"],
    ])(
      "shows today's dated workouts under the right coach, two %s",
      async (_, name, setBy) => {
        const A = { trainerId: "coach-a", name };
        const D = { trainerId: "coach-d", name };
        const dated = (assignmentId: string, assignedById: string) => ({
          ...DATED,
          assignmentId,
          assignedById,
          assignedByName: setBy,
        });
        const view = await offline(
          `u-dated-${setBy}`,
          {
            activeProgramme: programme({
              scheduleMode: "dated",
              nextAssignmentId: null,
              assignedById: "coach-a",
              assignedByName: setBy,
            }),
            todaysTraining: [
              dated("wa-a", "coach-a"),
              dated("wa-d", "coach-d"),
            ],
          },
          <TrainOverviewContainer coach={A} otherCoaches={[D]} />,
        );
        const ids = () => props().todaysTraining.map((r) => r.assignmentId);
        expect(props().activeProgramme?.name).toBe("Strength Foundations");
        expect(ids()).toEqual(["wa-a"]);
        await view.show(
          <TrainOverviewContainer coach={D} otherCoaches={[A]} />,
        );
        expect(props().activeProgramme).toBeNull();
        expect(ids()).toEqual(["wa-d"]);
      },
    );
  });

  it("reads again when the page around it is pulled, once per pull", async () => {
    const { adapters } = makeAdapters();
    const getHome = jest.spyOn(adapters.api, "getHome");
    const view = render(
      page(adapters, <TrainOverviewContainer coach={ELLIE} pulls={0} />),
    );
    await act(async () => {});
    const before = getHome.mock.calls.length;
    view.rerender(
      page(adapters, <TrainOverviewContainer coach={ELLIE} pulls={1} />),
    );
    await waitFor(() => expect(getHome.mock.calls.length).toBe(before + 1));
    view.rerender(
      page(adapters, <TrainOverviewContainer coach={ELLIE} pulls={1} />),
    );
    await act(async () => {});
    expect(getHome.mock.calls.length).toBe(before + 1);
  });
});
