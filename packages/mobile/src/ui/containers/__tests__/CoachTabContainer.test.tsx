import "../../../../__tests__/clockIn2026";
import { setCurrentLanguage } from "@persistence/i18n";
import { Alert } from "react-native";
import { act, fireEvent, within } from "@testing-library/react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { FakeChatTransport } from "@/adapters/chat/__tests__/fake-chat.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { MyCoach } from "@/domain/models/myCoaching";
import { fail, ok } from "@/shared/errors";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type {
  AthleteFormHistory,
  AthleteFormRequest,
  LocalFormState,
} from "@/domain/models/athleteForms";
import type { Adapters } from "@/shared/types";
import type { ChatMessage, ChatThread } from "@/domain/models/chat";
import type { MyCoachSession } from "@/domain/models/coachCalendar";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { saveErrorCopy } from "@/ui/containers/CoachSharingContainer";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  CoachTabContainer,
  latestFromCoach,
  withProgramme,
} from "@/ui/containers/CoachTabContainer";
import {
  coachingSince,
  toCoachTabCoach,
  usePlanCoach,
} from "@/ui/containers/coachTab/usePlanCoach";
import {
  markChatReadCommand,
  notifyChatChanged,
} from "@/application/commands/chat.command";
import type { ClientTrainerRelationship } from "@/domain/models/clientRelationship";
import {
  emptyPlansCache,
  type PlanFromCoach,
} from "@/domain/models/nutritionPlans";
import type {
  ActiveProgramme,
  HomePayload,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import { usePlanSheets } from "@/state/plan-sheets";
import { backToEnglish } from "../../../../__tests__/coachLeftInEnglish";

const mockParams: { coachId?: string; nav?: string; sessionId?: string } = {};
const mockFocus: { cb: (() => void | (() => void)) | null } = { cb: null };
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const React = jest.requireActual("react") as typeof import("react");
    mockFocus.cb = cb;
    React.useEffect(() => cb(), [cb]);
  },
}));

// The training section has its own suite; here, what the page gives it.
const mockTraining: { props: Record<string, unknown> | null } = { props: null };
jest.mock("@/ui/containers/TrainOverviewContainer", () => ({
  TrainOverviewContainer: (props: Record<string, unknown>) => {
    mockTraining.props = props;
    return props.mealPlan ?? null;
  },
}));

const FEATURES = {
  nutrition: true,
  checkIns: true,
  photos: true,
  habits: true,
  messages: true,
  resources: true,
};

function coach(id: string, name: string, since: string | null): MyCoach {
  return {
    relationshipId: id,
    trainerId: `t-${id}`,
    name,
    avatarUrl: null,
    since,
    features: FEATURES,
    due: { forms: 0 },
    newPlans: 0,
    resources: 0,
  };
}

const ELLIE = coach("rel-ellie", "Ellie Hart", "2026-08-04T09:00:00Z");
/** Messages off: the header says how long, and the programme, instead. */
const quiet = (c: MyCoach): MyCoach => ({
  ...c,
  features: { ...c.features, messages: false },
});
const MARCUS = coach("rel-marcus", "Marcus Lee", "2026-09-12T09:00:00Z");

/** As the Train hub mounts it. */
function Plan() {
  return <CoachTabContainer planCoach={usePlanCoach()} />;
}

function setup(opts: {
  server: MyCoach[];
  cached?: MyCoach[] | null;
  requests?: AthleteFormRequest[];
  locals?: LocalFormState[];
  online?: boolean;
  /** PER-154: the server's form history, and a cached copy. */
  history?: AthleteFormHistory;
  cachedHistory?: AthleteFormHistory;
  /** PER-170: the athlete's relationships (programme per coach). */
  relationships?: ClientTrainerRelationship[];
  /** PER-170: the server's meal plans, and a cached copy. */
  plans?: PlanFromCoach[];
  cachedPlans?: PlanFromCoach[];
  /** PER-170: the cached Home payload (the offline programme fallback). */
  cachedHome?: HomePayload;
  /**
   * Every API call fails, from the first render: as a lost connection, or
   * (`"server"`) as a 500 while online.
   */
  failApi?: boolean | "server";
}) {
  const api = new InMemoryApiAdapter();
  api.myCoaching = { coaches: opts.server, asOf: "2026-11-23T09:00:00Z" };
  api.formRequests = { requests: opts.requests ?? [], asOf: "a" };
  if (opts.history) api.formHistory = opts.history;
  api.clientRelationships = opts.relationships ?? [];
  api.nutritionPlans = {
    ...api.nutritionPlans,
    fromCoaches: opts.plans ?? [],
  };
  if (opts.failApi) {
    api.shouldFail = true;
    api.failError =
      opts.failApi === "server"
        ? { kind: "api", code: "server", status: 500, message: "boom" }
        : { kind: "api", code: "network", message: "offline" };
  }
  const storage = new InMemoryStorageAdapter();
  if (opts.cachedPlans) {
    storage.cacheNutritionPlans("athlete-1", {
      ...emptyPlansCache(),
      fromCoaches: opts.cachedPlans,
      asOf: "2026-11-22T09:00:00Z",
    });
  }
  if (opts.cachedHome) storage.cacheHome("athlete-1", opts.cachedHome);
  if (opts.cachedHistory) {
    storage.cacheFormHistory("athlete-1", opts.cachedHistory);
  }
  for (const l of opts.locals ?? []) {
    storage.saveLocalFormState("athlete-1", l);
    // A form waiting to send has a live queue row (its response).
    if (l.submittedAt && !l.sentAt) {
      storage.enqueueMutation({
        entityType: "form_response",
        entityId: `athlete-1:${l.requestId}`,
        operation: "create",
        payload: { answers: {} },
        endpoint: `/users/me/form-requests/${l.requestId}/response`,
        method: "POST",
      });
    }
  }
  const netInfo = new InMemoryNetInfoAdapter(opts.online ?? true);
  if (opts.cached) {
    storage.cacheMyCoaches("athlete-1", {
      coaches: opts.cached,
      asOf: "2026-11-22T09:00:00Z",
    });
  }
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: "athlete-1",
    email: "a@example.com",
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
    netInfo,
  };
  const tree = (visit = 0) => (
    <AdapterProvider adapters={adapters}>
      <Plan key={visit} />
    </AdapterProvider>
  );
  const utils = renderWithTheme(tree());
  /** Re-render as a new navigation to the (still mounted) tab would. */
  const renavigate = () => utils.rerender(tree());
  /** Leave the page and come back: everything mounts again. */
  const reopen = () => utils.rerender(tree(1));
  return { api, storage, netInfo, renavigate, reopen, ...utils };
}

/** PER-136: a cached thread with a coach (by their user id). */
function seedThread(
  storage: InMemoryStorageAdapter,
  trainerId: string,
  over: Partial<ChatThread> = {},
): ChatThread {
  const t: ChatThread = {
    relationshipId: "r",
    channelId: `coach-${trainerId}`,
    otherParty: { id: trainerId, name: "Ellie Hart", avatarUrl: null },
    state: "active",
    lastMessage: null,
    unread: 0,
    otherLastReadAt: null,
    ...over,
  };
  storage.cacheChatThreads("athlete-1", [
    ...storage.getCachedChatThreads("athlete-1"),
    t,
  ]);
  return t;
}

describe("CoachTabContainer", () => {
  beforeEach(() => {
    delete mockParams.coachId;
    delete mockParams.nav;
  });

  it("one coach: their header, no chips", async () => {
    const utils = setup({ server: [quiet(ELLIE)] });
    await act(async () => {});
    expect(utils.getByText("Coaching with Ellie")).toBeTruthy();
    expect(utils.getByText("Coaching you since August")).toBeTruthy();
    expect(utils.queryByTestId("coach-tab-chips")).toBeNull();
    expect(utils.api.getMyCoachingCalls).toBeGreaterThan(0);
  });

  it("the training section follows the coach shown, and a pull refreshes it (PER-242)", async () => {
    const utils = setup({ server: [ELLIE, MARCUS] });
    await act(async () => {});
    const names = () => ({
      coach: (mockTraining.props?.coach as { name: string }).name,
      others: (mockTraining.props?.otherCoaches as { name: string }[]).map(
        (c) => c.name,
      ),
    });
    expect(names()).toEqual({ coach: ELLIE.name, others: [MARCUS.name] });
    fireEvent.press(utils.getByTestId("coach-tab-chip-rel-marcus"));
    expect(names()).toEqual({ coach: MARCUS.name, others: [ELLIE.name] });
    const before = mockTraining.props?.pulls as number;
    await act(async () => {
      utils.getByTestId("coach-tab").props.refreshControl.props.onRefresh();
    });
    expect(mockTraining.props?.pulls).toBe(before + 1);
  });

  it("two coaches: one chip each, the first selected, a tap switches coach", async () => {
    const utils = setup({ server: [ELLIE, quiet(MARCUS)] });
    await act(async () => {});
    expect(utils.getByTestId("coach-tab-chips")).toBeTruthy();
    const ellieChip = utils.getByTestId("coach-tab-chip-rel-ellie");
    const marcusChip = utils.getByTestId("coach-tab-chip-rel-marcus");
    expect(ellieChip.props.accessibilityState?.selected).toBe(true);
    expect(marcusChip.props.accessibilityState?.selected).toBe(false);

    fireEvent.press(marcusChip);
    expect(utils.getByTestId("coach-tab-header").props.children).toBeTruthy();
    expect(utils.getByText("Coaching you since September")).toBeTruthy();
    expect(
      utils.getByTestId("coach-tab-chip-rel-marcus").props.accessibilityState
        ?.selected,
    ).toBe(true);
  });

  it("opens on the coach named by ?coachId= (You → Coaching)", async () => {
    mockParams.coachId = "rel-marcus";
    const utils = setup({ server: [ELLIE, MARCUS] });
    await act(async () => {});
    expect(
      utils.getByTestId("coach-tab-chip-rel-marcus").props.accessibilityState
        ?.selected,
    ).toBe(true);
  });

  it("tapping the same coach again on You overrides an earlier chip choice (Inspector Brad, #547)", async () => {
    mockParams.coachId = "rel-ellie";
    mockParams.nav = "1";
    const utils = setup({ server: [ELLIE, MARCUS] });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("coach-tab-chip-rel-marcus"));
    expect(
      utils.getByTestId("coach-tab-chip-rel-marcus").props.accessibilityState
        ?.selected,
    ).toBe(true);

    // Back to You, tap Ellie again: same coachId, new navigation.
    mockParams.nav = "2";
    utils.renavigate();
    await act(async () => {});
    expect(
      utils.getByTestId("coach-tab-chip-rel-ellie").props.accessibilityState
        ?.selected,
    ).toBe(true);

    // A chip tap still wins within that navigation.
    fireEvent.press(utils.getByTestId("coach-tab-chip-rel-marcus"));
    expect(
      utils.getByTestId("coach-tab-chip-rel-marcus").props.accessibilityState
        ?.selected,
    ).toBe(true);
  });

  it("ending coaching with one coach removes their chip and shows the other", async () => {
    const utils = setup({ server: [ELLIE, MARCUS] });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("coach-tab-chip-rel-marcus"));

    // Leaving Marcus (ProfileContainer) ends it on the server and drops him
    // from the cache; the tab re-reads the table straight away.
    await utils.api.leaveCoach("rel-marcus");
    await act(async () => {
      utils.storage.removeCachedMyCoach("athlete-1", "rel-marcus");
      utils.storage.emitChange("cached_my_coaches");
    });
    await act(async () => {});

    expect(utils.queryByTestId("coach-tab-chip-rel-marcus")).toBeNull();
    expect(utils.queryByTestId("coach-tab-chips")).toBeNull();
    expect(utils.getByText(/^Messages with Ellie open here/)).toBeTruthy();
  });

  it("a coach who ended coaching from their side goes on the next focus refresh", async () => {
    const utils = setup({ server: [ELLIE, MARCUS] });
    await act(async () => {});
    utils.api.myCoaching = { coaches: [ELLIE], asOf: "2026-11-23T10:00:00Z" };
    await act(async () => {
      mockFocus.cb?.();
    });
    expect(utils.queryByTestId("coach-tab-chip-rel-marcus")).toBeNull();
    expect(utils.storage.getCachedMyCoaches("athlete-1")?.coaches).toEqual([
      ELLIE,
    ]);
  });

  it("offline: shows the cached coaches", async () => {
    const utils = setup({ server: [], cached: [ELLIE, MARCUS] });
    utils.api.shouldFail = true;
    utils.api.failError = { kind: "api", code: "network", message: "offline" };
    await act(async () => {});
    expect(utils.getByTestId("coach-tab-chip-rel-ellie")).toBeTruthy();
    expect(utils.getByTestId("coach-tab-chip-rel-marcus")).toBeTruthy();
  });

  it("no C2e section is a placeholder any more (PER-170)", async () => {
    const utils = setup({ server: [ELLIE] });
    await act(async () => {});
    expect(utils.queryByText(/In development/)).toBeNull();
    expect(utils.queryByText(/Not in this build yet/)).toBeNull();
    expect(utils.queryByTestId("coach-tab-dev-plan")).toBeNull();
    // PER-143: Resources is live.
    expect(utils.getByTestId("coach-tab-resources")).toBeTruthy();
  });

  it("pull to refresh re-reads the coaches", async () => {
    const utils = setup({ server: [ELLIE] });
    await act(async () => {});
    const before = utils.api.getMyCoachingCalls;
    await act(async () => {
      utils.getByTestId("coach-tab").props.refreshControl.props.onRefresh();
    });
    expect(utils.api.getMyCoachingCalls).toBe(before + 1);
  });
});

function formRequest(
  id: string,
  extra: Partial<AthleteFormRequest> = {},
): AthleteFormRequest {
  return {
    id,
    formId: `f-${id}`,
    title: `Form ${id}`,
    description: null,
    coach: { id: "t-rel-ellie", name: "Ellie Hart" },
    trigger: "weekly",
    periodKey: "p",
    sentAt: "2026-11-23T09:00:00Z",
    dueAt: null,
    closesAt: null,
    status: "pending",
    late: false,
    version: {
      id: "v",
      version: 1,
      questions: [{ id: "e", type: "scale", prompt: "Energy", required: true }],
    },
    ...extra,
  };
}

function waiting(id: string): LocalFormState {
  return {
    requestId: id,
    title: `Form ${id}`,
    coachId: "t-rel-ellie",
    trigger: "daily",
    answers: { q0: 3 },
    step: 0,
    updatedAt: new Date().toISOString(),
    submittedAt: new Date().toISOString(),
    sentAt: null,
    closed: false,
    rejected: null,
    submitKey: null,
    uploadKeys: {},
    introSeen: true,
  };
}

describe("CoachTabContainer — forms (PER-130, C10p/q/r)", () => {
  beforeEach(() => {
    delete mockParams.coachId;
    delete mockParams.nav;
    mockPush.mockClear();
  });

  it("due forms lead the tab for the selected coach; Fill in opens the form", async () => {
    const utils = setup({
      server: [ELLIE, MARCUS],
      requests: [
        formRequest("a"),
        formRequest("m", { coach: { id: "t-rel-marcus", name: "Marcus" } }),
      ],
    });
    await act(async () => {});
    expect(utils.getByText("1 to fill in")).toBeTruthy();
    expect(utils.getByText("Form a")).toBeTruthy();
    expect(utils.queryByText("Form m")).toBeNull();
    expect(utils.getByText("No due date · 1 question")).toBeTruthy();

    fireEvent.press(utils.getByTestId("coach-form-fill-a"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/forms/[id]",
      params: { id: "a" },
    });

    fireEvent.press(utils.getByTestId("coach-tab-chip-rel-marcus"));
    expect(utils.getByText("Form m")).toBeTruthy();
    expect(utils.queryByText("Form a")).toBeNull();
  });

  it("offline: a form sent from this phone waits, with the C10r note", async () => {
    const utils = setup({
      server: [ELLIE],
      online: false,
      requests: [formRequest("a"), formRequest("d")],
      locals: [waiting("d")],
    });
    await act(async () => {});
    expect(utils.getByTestId("coach-forms-offline")).toBeTruthy();
    expect(
      utils.getByText(
        "You’re offline. Form d is saved on this phone and sends when you’re back.",
      ),
    ).toBeTruthy();
    expect(utils.getByText("Waiting")).toBeTruthy();
    expect(utils.getByText(/^Waiting to send · saved/)).toBeTruthy();
    expect(utils.queryByTestId("coach-form-card-d")).toBeNull();
  });

  it("form cards follow a language change while Plan is open (PER-246)", async () => {
    const utils = setup({ server: [ELLIE], requests: [formRequest("a")] });
    await act(async () => {});
    expect(utils.getAllByText(/No due date/).length).toBeGreaterThan(0);
    try {
      await act(async () => setCurrentLanguage("de"));
      expect(utils.queryByText(/No due date/)).toBeNull();
      expect(
        utils.getAllByText(/Kein Fälligkeitsdatum/).length,
      ).toBeGreaterThan(0);
    } finally {
      await act(async () => setCurrentLanguage("en"));
    }
  });

  it("offline: dismissing an overdue form takes it away and queues it (PER-247)", async () => {
    const hour = 3_600_000;
    const utils = setup({
      server: [ELLIE],
      requests: [
        formRequest("late", {
          status: "missed",
          dueAt: new Date(Date.now() - hour).toISOString(),
          closesAt: new Date(Date.now() + 24 * hour).toISOString(),
        }),
        formRequest("b"),
      ],
    });
    await act(async () => {});
    expect(utils.getByText("2 to fill in")).toBeTruthy();
    await act(async () => utils.netInfo.setConnected(false));
    await act(async () => {
      fireEvent(
        utils.getByLabelText(/^Form late\. Late/),
        "accessibilityAction",
        {
          nativeEvent: { actionName: "remove" },
        },
      );
    });
    expect(utils.queryByText("Form late")).toBeNull();
    expect(utils.getByText("1 to fill in")).toBeTruthy();
    expect(
      utils.storage.getUncompletedMutations().map((e) => e.endpoint),
    ).toEqual(["/users/me/form-requests/late/dismiss"]);
  });

  it("online with nothing waiting: no offline note", async () => {
    const utils = setup({ server: [ELLIE], requests: [formRequest("a")] });
    await act(async () => {});
    expect(utils.queryByTestId("coach-forms-offline")).toBeNull();
  });

  it("opens the joining forms page once, while they're untouched (C10q)", async () => {
    const utils = setup({
      server: [ELLIE],
      requests: [formRequest("j", { trigger: "on_join" })],
    });
    await act(async () => {});
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/forms/joining",
      params: { coachId: "t-rel-ellie" },
    });
    expect(mockPush).toHaveBeenCalledTimes(1);
    await act(async () => {
      mockFocus.cb?.();
    });
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it("doesn't open it once seen", async () => {
    setup({
      server: [ELLIE],
      requests: [formRequest("j", { trigger: "on_join" })],
      locals: [{ ...waiting("j"), submittedAt: null, answers: {} }],
    });
    await act(async () => {});
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("pull to refresh also re-reads the forms", async () => {
    const utils = setup({ server: [ELLIE] });
    await act(async () => {});
    const before = utils.api.getMyFormRequestsCalls;
    await act(async () => {
      utils.getByTestId("coach-tab").props.refreshControl.props.onRefresh();
    });
    expect(utils.api.getMyFormRequestsCalls).toBe(before + 1);
  });
});

describe("coachingSince", () => {
  const now = new Date("2026-11-23T12:00:00");

  it("today, this year, an earlier year, and no date", () => {
    expect(
      coachingSince(new Date("2026-11-23T08:00:00").toISOString(), now),
    ).toBe("Your coach from today");
    expect(coachingSince("2026-03-02T09:00:00", now)).toBe(
      "Coaching you since March",
    );
    expect(coachingSince("2025-10-02T09:00:00", now)).toBe(
      "Coaching you since October 2025",
    );
    expect(coachingSince(null, now)).toBe("Your coach");
    expect(coachingSince("not a date", now)).toBe("Your coach");
  });
});

/** A message in the thread with that coach. */
const from = (userId: string, text: string): ChatMessage => ({
  id: `m-${userId}`,
  channelId: `coach-${userId}`,
  userId,
  text,
  createdAt: new Date().toISOString(),
  attachments: [],
});
/** What the unread badge says; null when there is none. */
const unreadIn = (v: ReturnType<typeof setup>): string | null => {
  const badge = v.queryByTestId("coach-tab-messages-unread");
  return badge ? (within(badge).getByText(/./).props.children as string) : null;
};

describe("Coach tab messages (PER-136, C2e)", () => {
  beforeEach(() => {
    mockPush.mockReset();
    delete mockParams.coachId;
    delete mockParams.nav;
  });

  it("shows the latest message, unread, and opens the thread", async () => {
    const utils = setup({ server: [ELLIE] });
    seedThread(utils.storage, "t-rel-ellie", {
      unread: 4,
      lastMessage: {
        id: "m",
        channelId: "coach-t-rel-ellie",
        userId: "t-rel-ellie",
        text: "Great week. Add 2.5 kg on Lower A.",
        createdAt: new Date().toISOString(),
        attachments: [],
      },
    });
    await act(async () => notifyChatChanged());
    expect(utils.getByText("Great week. Add 2.5 kg on Lower A.")).toBeTruthy();
    expect(utils.getByText("Reply to Ellie")).toBeTruthy();
    expect(unreadIn(utils)).toBe("4");
    fireEvent.press(utils.getByTestId("coach-tab-messages"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/chat/coach-t-rel-ellie");
  });

  it("back from reading the thread, it is one quiet line (PER-262)", async () => {
    const utils = setup({ server: [ELLIE] });
    seedThread(utils.storage, "t-rel-ellie", {
      unread: 2,
      lastMessage: from("t-rel-ellie", "Great week."),
    });
    await act(async () => notifyChatChanged());
    expect(unreadIn(utils)).toBe("2");
    // What the open thread runs.
    const { api, storage } = utils;
    await act(async () => {
      await markChatReadCommand(
        { api, storage, chat: new FakeChatTransport() },
        "athlete-1",
        "coach-t-rel-ellie",
      );
    });
    expect(unreadIn(utils)).toBeNull();
    expect(utils.queryByText("Reply to Ellie")).toBeNull();
    expect(utils.getByText("Ellie")).toBeTruthy();
    expect(utils.getByText("Great week.")).toBeTruthy();
  });

  it("the bubble holds the coach's words, not the athlete's own (PER-262)", async () => {
    const utils = setup({ server: [ELLIE] });
    const theirs = from("t-rel-ellie", "Can you train at six?");
    utils.storage.saveChatOutboxItem("athlete-1", {
      id: "o",
      channelId: theirs.channelId,
      userId: "athlete-1",
      text: "Running late",
      link: null,
      localImageUri: null,
      uploadedImageUrl: null,
      createdAt: new Date(Date.now() + 60_000).toISOString(),
      status: "pending",
      error: null,
      attempts: 0,
    });
    seedThread(utils.storage, "t-rel-ellie", {
      unread: 1,
      lastMessage: theirs,
    });
    await act(async () => notifyChatChanged());
    expect(utils.getByText("Can you train at six?")).toBeTruthy();
    expect(utils.queryByText("You: Running late")).toBeNull();
    expect(unreadIn(utils)).toBe("1");

    // Sent, with the read count still to catch up.
    utils.storage.cacheChatThreads("athlete-1", []);
    seedThread(utils.storage, "t-rel-ellie", {
      unread: 1,
      lastMessage: { ...theirs, userId: "athlete-1", text: "Running late" },
    });
    await act(async () => notifyChatChanged());
    expect(utils.getByText("You: Running late")).toBeTruthy();
    expect(utils.queryByTestId("coach-tab-messages-bubble")).toBeNull();
    expect(unreadIn(utils)).toBeNull();
  });

  it("two coaches: each shows their own number (PER-262)", async () => {
    const utils = setup({ server: [ELLIE, MARCUS] });
    seedThread(utils.storage, "t-rel-ellie", {
      unread: 2,
      lastMessage: from("t-rel-ellie", "Hi from Ellie"),
    });
    seedThread(utils.storage, "t-rel-marcus", {
      unread: 5,
      lastMessage: from("t-rel-marcus", "Hi from Marcus"),
    });
    await act(async () => notifyChatChanged());
    expect(unreadIn(utils)).toBe("2");
    expect(utils.getByText("Hi from Ellie")).toBeTruthy();
    fireEvent.press(utils.getByTestId("coach-tab-chip-rel-marcus"));
    expect(unreadIn(utils)).toBe("5");
    expect(utils.getByText("Hi from Marcus")).toBeTruthy();
    expect(utils.getByText("Reply to Marcus")).toBeTruthy();
  });

  it("a shared workout keeps the inbox's words", async () => {
    const utils = setup({ server: [ELLIE] });
    seedThread(utils.storage, "t-rel-ellie", {
      lastMessage: {
        ...from("t-rel-ellie", ""),
        attachments: [
          {
            type: "link",
            link: { kind: "workout", id: "w", title: "Upper B" },
          },
        ],
      },
    });
    await act(async () => notifyChatChanged());
    expect(utils.getByText("Workout · Upper B")).toBeTruthy();
  });

  it("before any message it invites one; with no thread it says it's coming", async () => {
    const utils = setup({ server: [ELLIE] });
    await act(async () => {});
    expect(
      utils.getByText(
        "Messages with Ellie open here once your conversation is ready.",
      ),
    ).toBeTruthy();
    expect(utils.queryByTestId("coach-tab-messages")).toBeNull();
    seedThread(utils.storage, "t-rel-ellie");
    await act(async () => notifyChatChanged());
    expect(utils.getByText("No messages yet. Say hello.")).toBeTruthy();
  });

  it("hidden when the coach switched Messages off", async () => {
    const utils = setup({ server: [quiet(ELLIE)] });
    seedThread(utils.storage, "t-rel-ellie");
    await act(async () => notifyChatChanged());
    expect(utils.queryByTestId("coach-tab-messages")).toBeNull();
  });

  it("latestFromCoach counts this phone's unsent message", () => {
    const thread: ChatThread = {
      relationshipId: "r",
      channelId: "c",
      otherParty: { id: "t", name: null, avatarUrl: null },
      state: "active",
      lastMessage: null,
      unread: 0,
      otherLastReadAt: null,
    };
    const item = {
      id: "o",
      channelId: "c",
      userId: "me",
      text: "hi",
      link: null,
      localImageUri: null,
      uploadedImageUrl: null,
      createdAt: "2026-11-29T10:00:00.000Z",
      status: "pending" as const,
      error: null,
      attempts: 0,
    };
    expect(latestFromCoach(thread, [item], "me")!.id).toBe("o");
    expect(latestFromCoach(thread, [], "me")).toBeNull();
    const newer = {
      ...thread,
      lastMessage: {
        id: "s",
        channelId: "c",
        userId: "t",
        text: "x",
        createdAt: "2026-11-29T11:00:00.000Z",
        attachments: [],
      },
    };
    expect(latestFromCoach(newer, [item], "me")!.id).toBe("s");
  });
});

describe("Coach tab upcoming sessions (PER-144)", () => {
  const future = (d: number, h: number) =>
    new Date(2030, 0, d, h).toISOString();
  const booking = (over: Partial<MyCoachSession> = {}): MyCoachSession => ({
    id: "m1",
    kind: "in_person",
    startsAt: future(10, 7),
    endsAt: future(10, 8),
    durationMin: 60,
    location: "Studio A",
    videoUrl: null,
    workout: null,
    seriesId: null,
    reminderMinutes: 120,
    cancelledAt: null,
    revision: 1,
    updatedAt: future(1, 9),
    status: "invited",
    coach: { id: ELLIE.trainerId, name: "Ellie Hart", avatarUrl: null },
    ...over,
  });

  it("lists the selected coach's sessions; answers show at once and are queued", async () => {
    const utils = setup({ server: [ELLIE, MARCUS] });
    utils.api.mySessions = [
      booking(),
      booking({
        id: "m2",
        status: "accepted",
        startsAt: future(11, 7),
        endsAt: future(11, 8),
      }),
      booking({
        id: "m3",
        cancelledAt: future(1, 1),
        startsAt: future(12, 7),
        endsAt: future(12, 8),
      }),
      booking({
        id: "m4",
        coach: { id: MARCUS.trainerId, name: "Marcus Lee", avatarUrl: null },
      }),
    ];
    await act(async () => {});
    expect(utils.getByTestId("coach-tab-sessions")).toBeTruthy();
    expect(utils.getByText("Thu 10 Jan 07:00 · in person")).toBeTruthy();
    expect(utils.getAllByText("Studio A · 1 hour")).toHaveLength(3);
    expect(utils.queryByTestId("coach-tab-sessions-row-m4")).toBeNull();
    expect(utils.getByText("Going")).toBeTruthy();
    expect(utils.getByText("Cancelled")).toBeTruthy();
    expect(utils.queryByTestId("coach-tab-sessions-accept-m3")).toBeNull();
    await act(async () => {
      fireEvent.press(utils.getByTestId("coach-tab-sessions-accept-m1"));
    });
    expect(utils.getAllByText("Going")).toHaveLength(2);
    expect(
      utils.storage
        .getUncompletedMutations()
        .filter((e) => e.entityType === "my_coach_session_answer"),
    ).toHaveLength(1);
    await act(async () => {
      fireEvent.press(utils.getByTestId("coach-tab-sessions-decline-m2"));
    });
    expect(utils.getAllByText("Declined").length).toBeGreaterThan(0);
    // The other coach's chip shows theirs.
    fireEvent.press(
      utils.getByTestId(`coach-tab-chip-${MARCUS.relationshipId}`),
    );
    expect(utils.getByTestId("coach-tab-sessions-row-m4")).toBeTruthy();
    fireEvent(utils.getByTestId("coach-tab"), "refresh");
    await act(async () => {});
  });

  it("says answers send later when offline, and folds the rest into +N more", async () => {
    const utils = setup({ server: [ELLIE], online: false });
    utils.api.mySessions = Array.from({ length: 7 }, (_, i) =>
      booking({
        id: `b${i}`,
        startsAt: future(10 + i, 7),
        endsAt: future(10 + i, 8),
      }),
    );
    await act(async () => {});
    expect(
      utils.getByText("You're offline. Answers send when you're back."),
    ).toBeTruthy();
    expect(utils.getByText("+2 more")).toBeTruthy();
  });

  it("hides the section with nothing upcoming", async () => {
    const utils = setup({ server: [ELLIE] });
    await act(async () => {});
    expect(utils.queryByTestId("coach-tab-sessions")).toBeNull();
  });

  describe("opened from a session push (?sessionId=)", () => {
    afterEach(() => {
      delete mockParams.sessionId;
    });

    it("selects that session's coach and picks the session out, even past five", async () => {
      mockParams.sessionId = "far";
      const utils = setup({ server: [ELLIE, MARCUS] });
      utils.api.mySessions = [
        booking(),
        ...Array.from({ length: 6 }, (_, i) =>
          booking({
            id: `m-${i}`,
            startsAt: future(11 + i, 7),
            endsAt: future(11 + i, 8),
            coach: {
              id: MARCUS.trainerId,
              name: "Marcus Lee",
              avatarUrl: null,
            },
          }),
        ),
        booking({
          id: "far",
          startsAt: future(25, 7),
          endsAt: future(25, 8),
          coach: { id: MARCUS.trainerId, name: "Marcus Lee", avatarUrl: null },
        }),
      ];
      await act(async () => {});
      expect(utils.getByText(/^Messages with Marcus open here/)).toBeTruthy();
      const row = utils.getByTestId("coach-tab-sessions-row-far");
      expect(row.props.accessibilityState).toEqual({ selected: true });
      expect(utils.queryByTestId("coach-tab-sessions-row-m1")).toBeNull();
      // A chip tap still wins until the next navigation.
      fireEvent.press(
        utils.getByTestId(`coach-tab-chip-${ELLIE.relationshipId}`),
      );
      expect(utils.getByTestId("coach-tab-sessions-row-m1")).toBeTruthy();
    });

    it("a session that's gone just opens the Coach tab", async () => {
      mockParams.sessionId = "gone";
      const utils = setup({ server: [ELLIE, MARCUS] });
      utils.api.mySessions = [booking()];
      await act(async () => {});
      expect(utils.getByText(/^Messages with Ellie open here/)).toBeTruthy();
      expect(
        utils.getByTestId("coach-tab-sessions-row-m1").props.accessibilityState,
      ).toBeUndefined();
    });
  });
});

describe("CoachTabContainer — done and missed (PER-154, C10p/C10r)", () => {
  beforeEach(() => {
    delete mockParams.coachId;
    delete mockParams.nav;
    mockPush.mockClear();
  });

  const day = (n: number) =>
    new Date(Date.now() - n * 86_400_000).toISOString();
  const HISTORY: AthleteFormHistory = {
    items: [
      {
        requestId: "done-1",
        formId: "f1",
        title: "Weekly check-in",
        coach: { id: "t-rel-ellie", name: "Ellie Hart" },
        trigger: "weekly",
        periodKey: "2026-W47",
        sentAt: day(0),
        dueAt: day(0),
        status: "completed",
        replaced: false,
        response: {
          id: "resp-1",
          submittedAt: day(0),
          late: false,
          answers: {},
          reviewedAt: day(0),
          replyText: "Great week.",
          version: { id: "v", version: 1, questions: [] },
        },
      },
      {
        requestId: "missed-1",
        formId: "f1",
        title: "Weekly check-in",
        coach: { id: "t-rel-ellie", name: "Ellie Hart" },
        trigger: "weekly",
        periodKey: "2026-W45",
        sentAt: day(1),
        dueAt: day(0),
        status: "missed",
        replaced: true,
        response: null,
      },
    ],
    paused: [
      {
        formId: "daily",
        title: "Daily check-in",
        coach: { id: "t-rel-ellie", name: "Ellie Hart" },
        trigger: "daily",
        pausedAt: day(5),
      },
    ],
    nextCursor: null,
    asOf: day(0),
  };

  it("shows the reply, missed and paused rows; the chevron opens the past response", async () => {
    const utils = setup({ server: [ELLIE], history: HISTORY });
    await act(async () => {});
    expect(utils.getByText(/· Ellie replied$/)).toBeTruthy();
    expect(utils.getByText("Missed. The next one replaced it.")).toBeTruthy();
    expect(utils.getByText("Paused by Ellie")).toBeTruthy();
    fireEvent.press(utils.getByTestId("coach-form-open-done-1"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/forms/past/[id]",
      params: { id: "done-1" },
    });
    expect(utils.storage.getCachedFormHistory("athlete-1")).toEqual(HISTORY);
  });

  it("Past check-ins opens this coach's older answers (PER-247)", async () => {
    const old = {
      ...HISTORY.items[0]!,
      requestId: "old-1",
      response: { ...HISTORY.items[0]!.response!, submittedAt: day(20) },
    };
    const utils = setup({
      server: [ELLIE],
      history: { ...HISTORY, items: [...HISTORY.items, old] },
    });
    await act(async () => {});
    expect(utils.queryByTestId("coach-form-open-old-1")).toBeNull();
    fireEvent.press(utils.getByText("Past check-ins"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/forms/past",
      params: { coachId: "t-rel-ellie" },
    });
  });

  it("offline: shows the cached history", async () => {
    const utils = setup({
      server: [ELLIE],
      cached: [ELLIE],
      online: false,
      cachedHistory: HISTORY,
      // The server has nothing now: only the cache can show these rows.
      history: { ...HISTORY, items: [], paused: [] },
    });
    utils.api.shouldFail = true;
    await act(async () => {});
    expect(utils.getByText("Missed. The next one replaced it.")).toBeTruthy();
  });

  it("pull to refresh re-reads the history", async () => {
    const utils = setup({ server: [ELLIE] });
    await act(async () => {});
    const before = utils.api.getMyFormHistoryCalls;
    await act(async () => {
      utils.getByTestId("coach-tab").props.refreshControl.props.onRefresh();
    });
    expect(utils.api.getMyFormHistoryCalls).toBe(before + 1);
  });
});

// -- PER-170: "Your plan from <coach>" (C2e / C11k) ---------------------------

const LEAN_BULK: ActiveProgramme = {
  assignmentId: "pa-1",
  programId: "p-1",
  name: "Lean bulk · Upper / Lower",
  week: 1,
  totalWeeks: 12,
  endDate: null,
  startDate: "2026-11-01",
  assignedByName: "Ellie Hart",
  scheduleMode: "sequence",
  nextAssignmentId: "wa-0",
  weekOfProgramme: { week: 6, of: 12 },
};

function seq(i: number, workoutId: string, name: string): TodaysTrainingItem {
  return {
    assignmentId: `wa-${i}`,
    workoutId,
    name,
    estimatedDurationMinutes: 55,
    dueDate: null,
    assignedByType: "personal_trainer",
    assignedByName: "Ellie Hart",
    sequenceIndex: i,
  };
}

const ROWS = [
  seq(0, "w-ub", "Upper B"),
  seq(1, "w-lb", "Lower B"),
  seq(2, "w-ua", "Upper A"),
];

function relationship(
  c: MyCoach,
  programme: ActiveProgramme | null,
  rows: TodaysTrainingItem[] = ROWS,
): ClientTrainerRelationship {
  return {
    relationshipId: c.relationshipId,
    trainerId: c.trainerId,
    trainerName: c.name,
    trainerRole: "personal_trainer",
    trainerAvatarUrl: null,
    status: "active",
    relationshipReason: null,
    since: c.since,
    initiatedBy: "trainer",
    assignment: {
      activeProgramme: programme,
      upcomingWorkouts: programme ? rows : [],
      habits: [],
      nutritionTarget: null,
      activeGoal: null,
      visibleBriefs: [],
    },
  };
}

function coachPlan(
  id: string,
  c: MyCoach,
  over: Partial<PlanFromCoach> & { name?: string; kcal?: number } = {},
): PlanFromCoach {
  const { name = "Training day meals", kcal = 2500, ...rest } = over;
  return {
    plan: {
      id,
      ownerId: c.trainerId,
      name,
      notes: null,
      source: "coach",
      sourcePlanId: null,
      revision: 1,
      archivedAt: null,
      createdAt: "2026-11-01T09:00:00Z",
      updatedAt: "2026-11-01T09:00:00Z",
      totals: { kcal, proteinG: 180.4, carbsG: 280, fatG: 70 },
      meals: [],
    },
    coach: { id: c.trainerId, name: c.name, avatarUrl: null },
    assignmentId: `as-${id}`,
    note: null,
    status: "added",
    sentAt: "2026-11-01T09:00:00Z",
    addedAt: "2026-11-02T09:00:00Z",
    updatedSinceSeen: false,
    ...rest,
  };
}

function homeWith(programme: ActiveProgramme | null): HomePayload {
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
    activeProgramme: programme,
    todaysTraining: programme ? ROWS : [],
  } as HomePayload;
}

/**
 * The relationship read is network-only with an app-lifetime cache (per
 * user), so an offline test first leaves that cache empty, as on a cold
 * start with no read yet.
 */
async function withNoRelationshipRead() {
  const prime = setup({ server: [ELLIE], relationships: [] });
  await act(async () => {});
  prime.unmount();
}

describe("Plan: the coach's programme name and meal plan (PER-170)", () => {
  const NAMED = "Coaching you since August · Lean bulk · Upper / Lower";
  beforeEach(() => {
    delete mockParams.coachId;
    delete mockParams.nav;
    mockPush.mockReset();
    usePlanSheets.setState({ selectedPlanId: null, fuelSection: null });
  });

  it("the header names the programme, and the meal plan is a row", async () => {
    const utils = setup({
      server: [quiet(ELLIE)],
      relationships: [relationship(ELLIE, LEAN_BULK)],
      plans: [coachPlan("plan-1", ELLIE)],
    });
    await act(async () => {});
    expect(utils.getByText(NAMED)).toBeTruthy();
    expect(utils.getByText("Training day meals")).toBeTruthy();
    expect(
      utils.getByText("2,500 kcal · 180 g protein · opens Fuel"),
    ).toBeTruthy();
    expect(utils.queryByTestId("coach-tab-plan-note")).toBeNull();
  });

  it("the meal-plan row opens Fuel's Plan on that plan", async () => {
    const utils = setup({
      server: [ELLIE],
      plans: [coachPlan("plan-1", ELLIE)],
    });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("coach-tab-plan-mealPlan"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/(tabs)/fuel");
    expect(usePlanSheets.getState().selectedPlanId).toBe("plan-1");
    expect(usePlanSheets.getState().fuelSection).toBe("plan");
  });

  it("shows the selected coach's own plan: added before waiting, never dismissed", async () => {
    const utils = setup({
      server: [ELLIE, MARCUS],
      relationships: [
        relationship(ELLIE, LEAN_BULK),
        relationship(MARCUS, null),
      ],
      plans: [
        coachPlan("e-dismissed", ELLIE, {
          name: "Old plan",
          status: "dismissed",
          sentAt: "2026-11-20T09:00:00Z",
        }),
        coachPlan("e-sent", ELLIE, {
          name: "Rest day meals",
          status: "sent",
          addedAt: null,
          sentAt: "2026-11-10T09:00:00Z",
        }),
        coachPlan("e-added", ELLIE),
        coachPlan("m-sent", MARCUS, {
          name: "Cut meals",
          kcal: 1800,
          status: "sent",
          addedAt: null,
        }),
      ],
    });
    await act(async () => {});
    expect(utils.getByText("Training day meals")).toBeTruthy();
    expect(utils.queryByText("Old plan")).toBeNull();
    expect(utils.queryByText("Rest day meals")).toBeNull();

    // Marcus: no programme, and his waiting plan (it opens C6 in Fuel).
    fireEvent.press(utils.getByTestId("coach-tab-chip-rel-marcus"));
    expect(utils.queryByText(/Lean bulk/)).toBeNull();
    expect(utils.getByText("Cut meals")).toBeTruthy();
    expect(
      utils.getByText("1,800 kcal · 180 g protein · opens Fuel"),
    ).toBeTruthy();
    fireEvent.press(utils.getByTestId("coach-tab-plan-mealPlan"));
    expect(usePlanSheets.getState().selectedPlanId).toBe("m-sent");
  });

  it("a programme and no meal plan: no meal plan section, and no line", async () => {
    const utils = setup({
      server: [ELLIE],
      relationships: [relationship(ELLIE, LEAN_BULK)],
    });
    await act(async () => {});
    expect(utils.queryByTestId("coach-tab-plan")).toBeNull();
    expect(utils.queryByTestId("coach-tab-plan-note")).toBeNull();
  });

  it("nothing assigned yet: one quiet line", async () => {
    const utils = setup({
      server: [ELLIE],
      relationships: [relationship(ELLIE, null)],
    });
    await act(async () => {});
    expect(utils.queryByTestId("coach-tab-plan-mealPlan")).toBeNull();
    expect(utils.getByTestId("coach-tab-plan-note").props.children).toBe(
      "No programme or meal plan from Ellie yet.",
    );
  });

  it("online and the reads fail: says it couldn't load, not an empty heading", async () => {
    await withNoRelationshipRead();
    const utils = setup({
      server: [],
      cached: [ELLIE],
      failApi: "server",
    });
    await act(async () => {});
    // The plans' first read is still retrying (cold start), so only the
    // programme is named; once its retries fail too, both are.
    expect(utils.getByTestId("coach-tab-plan-note").props.children).toBe(
      "Couldn't load your programme. Pull to try again.",
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 6000));
    });
    expect(utils.getByTestId("coach-tab-plan-note").props.children).toBe(
      "Couldn't load your programme and meal plan. Pull to try again.",
    );
  }, 15_000);

  it("offline with nothing read yet: says the plan shows once back online", async () => {
    await withNoRelationshipRead();
    const utils = setup({
      server: [],
      cached: [ELLIE],
      online: false,
      failApi: true,
    });
    await act(async () => {});
    expect(utils.queryByTestId("coach-tab-plan-mealPlan")).toBeNull();
    expect(utils.getByTestId("coach-tab-plan-note").props.children).toBe(
      "Your programme and meal plan show here when you're back online.",
    );
  });

  it("offline: the cached meal plan and this coach's cached programme still show", async () => {
    await withNoRelationshipRead();
    const utils = setup({
      server: [],
      cached: [quiet(ELLIE)],
      online: false,
      failApi: true,
      cachedPlans: [coachPlan("plan-1", ELLIE)],
      cachedHome: homeWith(LEAN_BULK),
    });
    await act(async () => {});
    expect(utils.getByText(NAMED)).toBeTruthy();
    expect(utils.getByText("Training day meals")).toBeTruthy();
    expect(utils.queryByTestId("coach-tab-plan-note")).toBeNull();
  });

  it("offline: another coach's cached programme isn't shown as this one's", async () => {
    await withNoRelationshipRead();
    const utils = setup({
      server: [],
      cached: [quiet(ELLIE)],
      online: false,
      failApi: true,
      cachedPlans: [coachPlan("plan-1", ELLIE)],
      cachedHome: homeWith({ ...LEAN_BULK, assignedByName: "Marcus Lee" }),
    });
    await act(async () => {});
    expect(utils.getByText("Coaching you since August")).toBeTruthy();
    expect(utils.getByText("Training day meals")).toBeTruthy();
    expect(utils.getByTestId("coach-tab-plan-note").props.children).toBe(
      "Your programme shows here when you're back online.",
    );
  });

  it("offline: a namesake coach's cached programme isn't shown as this one's", async () => {
    await withNoRelationshipRead();
    const utils = setup({
      server: [],
      cached: [
        quiet(ELLIE),
        { ...ELLIE, relationshipId: "rel-9", trainerId: "coach-9" },
      ],
      online: false,
      failApi: true,
      cachedHome: homeWith({ ...LEAN_BULK, assignedById: "coach-9" }),
    });
    await act(async () => {});
    expect(utils.getByText("Coaching you since August")).toBeTruthy();
  });

  it("focus and pull to refresh re-read the programme and the plans", async () => {
    const utils = setup({
      server: [quiet(ELLIE)],
      relationships: [relationship(ELLIE, null)],
    });
    await act(async () => {});
    expect(utils.getByTestId("coach-tab-plan-note")).toBeTruthy();

    // Ellie assigns a programme and a plan; the next focus shows them.
    utils.api.clientRelationships = [relationship(ELLIE, LEAN_BULK)];
    utils.api.nutritionPlans = {
      ...utils.api.nutritionPlans,
      fromCoaches: [coachPlan("plan-1", ELLIE)],
    };
    await act(async () => {
      mockFocus.cb?.();
    });
    await act(async () => {});
    expect(utils.getByText(NAMED)).toBeTruthy();
    expect(utils.getByText("Training day meals")).toBeTruthy();

    const calls = utils.api.nutritionPlansCalls.length;
    await act(async () => {
      utils.getByTestId("coach-tab").props.refreshControl.props.onRefresh();
    });
    expect(utils.api.nutritionPlansCalls.length).toBe(calls + 1);
  });
});

describe("CoachTabContainer — what the coach can see (PER-212)", () => {
  const SHARES = {
    workouts: true,
    food: true,
    body: false,
    habits: true,
    photos: false,
    sleep: false,
  };
  const ellie = { ...ELLIE, sharing: SHARES };
  const marcus = {
    ...MARCUS,
    sharing: { ...SHARES, food: false, photos: true },
  };
  const checked = (
    utils: ReturnType<typeof setup>,
    area: string,
  ): boolean | undefined =>
    utils.getByTestId(`coach-tab-sharing-area-${area}`).props.accessibilityState
      ?.checked;

  beforeEach(() => {
    delete mockParams.coachId;
    delete mockParams.nav;
  });

  const open = (utils: ReturnType<typeof setup>) =>
    fireEvent.press(utils.getByTestId("coach-tab-sharing-open"));

  it("one row says what they can see; a tap opens and closes the choices (PER-247)", async () => {
    const utils = setup({ server: [ellie] });
    await act(async () => {});
    expect(utils.getByText("Ellie can see")).toBeTruthy();
    expect(utils.getByText("Workouts, food, habits")).toBeTruthy();
    expect(utils.queryByTestId("coach-tab-sharing-area-food")).toBeNull();
    open(utils);
    expect(utils.getByTestId("coach-tab-sharing-area-food")).toBeTruthy();
    // An unsaved change keeps them open, and the row still says what's saved.
    fireEvent.press(utils.getByTestId("coach-tab-sharing-area-food"));
    open(utils);
    expect(utils.getByTestId("coach-tab-sharing-save")).toBeTruthy();
    expect(utils.getByText("Workouts, food, habits")).toBeTruthy();
    // Put back, they close.
    fireEvent.press(utils.getByTestId("coach-tab-sharing-area-food"));
    expect(utils.queryByTestId("coach-tab-sharing-area-food")).toBeNull();
  });

  it("no section when the server sends no sharing (an older backend)", async () => {
    const utils = setup({ server: [ELLIE] });
    await act(async () => {});
    expect(utils.queryByTestId("coach-tab-sharing")).toBeNull();
  });

  it("shows the selected coach's areas as the C11j rows, with no Save until a change", async () => {
    const utils = setup({ server: [ellie] });
    await act(async () => {});
    open(utils);
    expect(utils.getByText("Ellie can see")).toBeTruthy();
    expect(checked(utils, "workouts")).toBe(true);
    expect(checked(utils, "body")).toBe(false);
    // PER-239 PR 2: Sleep and heart data is shown, unticked here, with no
    // help line until it is ticked.
    expect(checked(utils, "sleep")).toBe(false);
    expect(utils.queryByTestId("coach-tab-sharing-sleep-help")).toBeNull();
    expect(utils.getByTestId("coach-tab-sharing-note").props.children).toBe(
      "Ellie sees only what's ticked. Sleep, heart and body data is health data: we share it only with your consent, and you can change this any time in Train › Plan.",
    );
    expect(utils.queryByTestId("coach-tab-sharing-save")).toBeNull();
  });

  it("ticking Sleep shows its help line and saves sleep on (PER-239 PR 2)", async () => {
    const utils = setup({ server: [ellie] });
    await act(async () => {});
    open(utils);
    fireEvent.press(utils.getByTestId("coach-tab-sharing-area-sleep"));
    expect(checked(utils, "sleep")).toBe(true);
    expect(
      utils.getByTestId("coach-tab-sharing-sleep-help").props.children,
    ).toBe(
      "Ellie sees how long you slept each night, and your resting heart rate, for the last four weeks.",
    );
    await act(async () => {
      fireEvent.press(utils.getByTestId("coach-tab-sharing-save"));
    });
    expect(utils.api.coachSharingCalls).toEqual([
      {
        relationshipId: "rel-ellie",
        areas: { ...SHARES, sleep: true },
        consentVersion: "v2-2026-12",
      },
    ]);
  });

  it("a change shows Save; saving sends all six areas and refreshes the coach list", async () => {
    const utils = setup({ server: [ellie] });
    await act(async () => {});
    open(utils);
    fireEvent.press(utils.getByTestId("coach-tab-sharing-area-body"));
    fireEvent.press(utils.getByTestId("coach-tab-sharing-area-food"));
    expect(checked(utils, "body")).toBe(true);
    expect(checked(utils, "food")).toBe(false);
    const before = utils.api.getMyCoachingCalls;
    await act(async () => {
      fireEvent.press(utils.getByTestId("coach-tab-sharing-save"));
    });
    expect(utils.api.coachSharingCalls).toEqual([
      {
        relationshipId: "rel-ellie",
        areas: { ...SHARES, body: true, food: false },
        // PER-239: the save carries the v2 consent copy's version.
        consentVersion: "v2-2026-12",
      },
    ]);
    expect(utils.api.getMyCoachingCalls).toBeGreaterThan(before);
    expect(utils.queryByTestId("coach-tab-sharing-save")).toBeNull();
    expect(checked(utils, "body")).toBe(true);
    expect(checked(utils, "food")).toBe(false);
  });

  it("Share everything ticks every area and saves them all; again clears them", async () => {
    const utils = setup({ server: [ellie] });
    await act(async () => {});
    open(utils);
    const all = () =>
      utils.getByTestId("coach-tab-sharing-area-all").props.accessibilityState
        ?.checked;
    expect(all()).toBe(false);
    fireEvent.press(utils.getByTestId("coach-tab-sharing-area-all"));
    expect(all()).toBe(true);
    for (const area of [
      "workouts",
      "food",
      "body",
      "habits",
      "photos",
      "sleep",
    ])
      expect(checked(utils, area)).toBe(true);
    await act(async () => {
      fireEvent.press(utils.getByTestId("coach-tab-sharing-save"));
    });
    expect(utils.api.coachSharingCalls).toEqual([
      {
        relationshipId: "rel-ellie",
        areas: {
          workouts: true,
          food: true,
          body: true,
          habits: true,
          photos: true,
          sleep: true,
        },
        consentVersion: "v2-2026-12",
      },
    ]);
    fireEvent.press(utils.getByTestId("coach-tab-sharing-area-all"));
    expect(all()).toBe(false);
    for (const area of [
      "workouts",
      "food",
      "body",
      "habits",
      "photos",
      "sleep",
    ])
      expect(checked(utils, area)).toBe(false);
  });

  it("switching coach drops an unsaved change and shows that coach's areas", async () => {
    const utils = setup({ server: [ellie, marcus] });
    await act(async () => {});
    open(utils);
    fireEvent.press(utils.getByTestId("coach-tab-sharing-area-body"));
    expect(utils.getByTestId("coach-tab-sharing-save")).toBeTruthy();
    await act(async () => {
      fireEvent.press(utils.getByTestId("coach-tab-chip-rel-marcus"));
    });
    expect(utils.getByText("Marcus can see")).toBeTruthy();
    expect(utils.getByText("Workouts, habits, photos")).toBeTruthy();
    open(utils);
    expect(checked(utils, "body")).toBe(false);
    expect(checked(utils, "food")).toBe(false);
    expect(checked(utils, "photos")).toBe(true);
    expect(utils.queryByTestId("coach-tab-sharing-save")).toBeNull();
  });

  it("a failed save says why and keeps the change to try again", async () => {
    const utils = setup({ server: [ellie] });
    await act(async () => {});
    open(utils);
    utils.api.coachSharingFailures = [
      { kind: "api", code: "not_found", status: 404, message: "gone" },
    ];
    fireEvent.press(utils.getByTestId("coach-tab-sharing-area-photos"));
    await act(async () => {
      fireEvent.press(utils.getByTestId("coach-tab-sharing-save"));
    });
    expect(utils.getByText("Ellie isn't coaching you any more.")).toBeTruthy();
    expect(checked(utils, "photos")).toBe(true);
    expect(utils.getByTestId("coach-tab-sharing-save")).toBeTruthy();
    // The row, and the coach list, still say what's really shared.
    expect(utils.getByText("Workouts, food, habits")).toBeTruthy();
    expect(cachedSharing(utils)).toEqual(SHARES);
  });

  // The row used to wait for the coach list to be read again (#718).
  const cachedSharing = (utils: ReturnType<typeof setup>, coachAt = 0) =>
    utils.storage.getCachedMyCoaches("athlete-1")!.coaches[coachAt]!.sharing;
  const pressSave = (utils: ReturnType<typeof setup>) =>
    act(async () => {
      fireEvent.press(utils.getByTestId("coach-tab-sharing-save"));
    });
  /** Food off, not saved yet. */
  const foodOff = async (utils: ReturnType<typeof setup>) => {
    await act(async () => {});
    open(utils);
    fireEvent.press(utils.getByTestId("coach-tab-sharing-area-food"));
  };
  const SAVED = { ...SHARES, food: false };
  /** The next coach-list read waits; call the result to answer it. */
  const holdNextRead = (utils: ReturnType<typeof setup>) => {
    let answer!: (coaches: MyCoach[]) => void;
    jest.spyOn(utils.api, "getMyCoaching").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = (coaches) => resolve(ok({ coaches, asOf: "held" }));
        }),
    );
    return (coaches: MyCoach[]) => act(async () => answer(coaches));
  };

  it("a save shows at once, while the coach list is still being read", async () => {
    const utils = setup({ server: [ellie] });
    await foodOff(utils);
    const answer = holdNextRead(utils);
    await pressSave(utils);
    expect(utils.getByText("Workouts, habits")).toBeTruthy();
    expect(checked(utils, "food")).toBe(false);
    expect(utils.queryByTestId("coach-tab-sharing-save")).toBeNull();
    await answer([{ ...ellie, sharing: SAVED }]);
    expect(utils.getByText("Workouts, habits")).toBeTruthy();
  });

  it("shows the areas the server kept, not the ones sent", async () => {
    const utils = setup({ server: [ellie] });
    await foodOff(utils);
    const kept = { ...SAVED, habits: false };
    jest
      .spyOn(utils.api, "updateCoachSharing")
      .mockResolvedValue(ok({ relationshipId: "rel-ellie", areas: kept }));
    holdNextRead(utils);
    await pressSave(utils);
    expect(utils.getByText("Workouts")).toBeTruthy();
    expect(checked(utils, "habits")).toBe(false);
  });

  it("a save stays when the read after it fails, and after reopening the page", async () => {
    const utils = setup({ server: [ellie, marcus] });
    await foodOff(utils);
    const real = utils.api.updateCoachSharing.bind(utils.api);
    jest
      .spyOn(utils.api, "updateCoachSharing")
      .mockImplementation(async (...args) => {
        const result = await real(...args);
        utils.api.shouldFail = true;
        return result;
      });
    await pressSave(utils);
    expect(utils.getByText("Workouts, habits")).toBeTruthy();
    expect(checked(utils, "food")).toBe(false);
    expect(cachedSharing(utils)).toEqual(SAVED);
    // Only that coach's.
    expect(cachedSharing(utils, 1)).toEqual(marcus.sharing);

    utils.reopen();
    await act(async () => {});
    expect(utils.getByText("Workouts, habits")).toBeTruthy();
    open(utils);
    expect(checked(utils, "food")).toBe(false);
  });

  it("changed back on another device: the next read wins over the save", async () => {
    const utils = setup({ server: [ellie] });
    await foodOff(utils);
    await pressSave(utils);
    expect(utils.getByText("Workouts, habits")).toBeTruthy();
    // Exactly what was shared before the save.
    utils.api.myCoaching = { coaches: [ellie], asOf: "later" };
    await act(async () => {
      mockFocus.cb?.();
    });
    expect(utils.getByText("Workouts, food, habits")).toBeTruthy();
    expect(checked(utils, "food")).toBe(true);
    expect(utils.queryByTestId("coach-tab-sharing-save")).toBeNull();
  });

  it("a read sent before the save doesn't bring the old areas back", async () => {
    const utils = setup({ server: [ellie] });
    await foodOff(utils);
    const answer = holdNextRead(utils);
    await act(async () => {
      mockFocus.cb?.();
    });
    // Held before the save; the one after it fails.
    await act(async () => {});
    await pressSave(utils);
    utils.api.shouldFail = true;
    await answer([ellie]);
    expect(utils.getByText("Workouts, habits")).toBeTruthy();
    expect(checked(utils, "food")).toBe(false);
    expect(cachedSharing(utils)).toEqual(SAVED);
  });

  it("a save doesn't follow the athlete to another coach", async () => {
    const utils = setup({ server: [ellie, marcus] });
    await foodOff(utils);
    holdNextRead(utils);
    await pressSave(utils);
    // Each coach's form resets once it's shown, so let that land too.
    const show = (coach: string) =>
      act(async () => {
        fireEvent.press(utils.getByTestId(`coach-tab-chip-rel-${coach}`));
      });
    await show("marcus");
    expect(utils.getByText("Workouts, habits, photos")).toBeTruthy();
    await show("ellie");
    expect(utils.getByText("Workouts, habits")).toBeTruthy();
  });

  it("offline: says saving needs a connection and Save does nothing", async () => {
    const utils = setup({ server: [ellie], cached: [ellie], online: false });
    await act(async () => {});
    open(utils);
    expect(utils.getByTestId("coach-tab-sharing-offline")).toBeTruthy();
    fireEvent.press(utils.getByTestId("coach-tab-sharing-area-photos"));
    await act(async () => {
      fireEvent.press(utils.getByTestId("coach-tab-sharing-save"));
    });
    expect(utils.api.coachSharingCalls).toEqual([]);
  });

  it("saveErrorCopy: offline, gone, anything else", () => {
    expect(
      saveErrorCopy({ kind: "api", code: "network", message: "x" }, "Ellie"),
    ).toBe("You're offline. Saving needs a connection.");
    expect(
      saveErrorCopy({ kind: "api", code: "timeout", message: "x" }, "Ellie"),
    ).toBe("You're offline. Saving needs a connection.");
    expect(
      saveErrorCopy(
        { kind: "api", code: "server", status: 500, message: "x" },
        "Ellie",
      ),
    ).toBe("Couldn't save. Please try again.");
  });
});

// -- PER-180: the Coach tab matches C2e / C10p ---------------------------------

describe("withProgramme", () => {
  it("adds the programme after a dot; nothing to add leaves it as it is", () => {
    expect(withProgramme("Coaching you since August", "Lean bulk")).toBe(
      "Coaching you since August · Lean bulk",
    );
    expect(withProgramme("Your coach from today", "  Lean bulk ")).toBe(
      "Your coach from today · Lean bulk",
    );
    expect(withProgramme("Coaching you since August", null)).toBe(
      "Coaching you since August",
    );
    expect(withProgramme("Coaching you since August", undefined)).toBe(
      "Coaching you since August",
    );
    expect(withProgramme("Coaching you since August", "   ")).toBe(
      "Coaching you since August",
    );
  });
});

describe("Plan order and header (PER-247, T1)", () => {
  beforeEach(() => {
    delete mockParams.coachId;
    delete mockParams.nav;
    mockPush.mockReset();
  });

  const day = (n: number) =>
    new Date(Date.now() - n * 86_400_000).toISOString();
  // Answered today, so it is always one of "this week's" and stays on Plan.
  // Dated a few days back it dropped into Past check-ins on Mondays to
  // Wednesdays, and this test failed on those days (28 Dec 2026).
  const SENT_ONLY: AthleteFormHistory = {
    items: [
      {
        requestId: "done-1",
        formId: "f1",
        title: "Weekly check-in",
        coach: { id: "t-rel-ellie", name: "Ellie Hart" },
        trigger: "weekly",
        periodKey: "2026-W47",
        sentAt: day(0),
        dueAt: day(0),
        status: "completed",
        replaced: false,
        response: {
          id: "resp-1",
          submittedAt: day(0),
          late: false,
          answers: {},
          reviewedAt: day(0),
          replyText: "Great week.",
          version: { id: "v", version: 1, questions: [] },
        },
      },
    ],
    paused: [],
    nextCursor: null,
    asOf: day(0),
  };

  function withLatestMessage(storage: InMemoryStorageAdapter) {
    seedThread(storage, "t-rel-ellie", {
      unread: 1,
      lastMessage: {
        id: "m",
        channelId: "coach-t-rel-ellie",
        userId: "t-rel-ellie",
        text: "Great week. Squat looked strong.",
        createdAt: new Date().toISOString(),
        attachments: [],
      },
    });
  }

  /** Every testID in render order (depth first). */
  function testIdsInOrder(node: unknown): string[] {
    const out: string[] = [];
    const walk = (n: unknown): void => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) {
        n.forEach(walk);
        return;
      }
      const el = n as { props?: { testID?: string }; children?: unknown };
      if (el.props?.testID) out.push(el.props.testID);
      walk(el.children);
    };
    walk(node);
    return out;
  }

  it("the header names the coach's programme with Messages off", async () => {
    const utils = setup({
      server: [quiet(ELLIE)],
      relationships: [relationship(ELLIE, LEAN_BULK)],
    });
    await act(async () => {});
    expect(
      utils.getByText("Coaching you since August · Lean bulk · Upper / Lower"),
    ).toBeTruthy();
  });

  it("the coach's message leads, then check-ins, to fill in before done", async () => {
    const utils = setup({
      server: [ELLIE],
      requests: [formRequest("a")],
      history: SENT_ONLY,
      plans: [coachPlan("plan-1", ELLIE)],
    });
    withLatestMessage(utils.storage);
    await act(async () => notifyChatChanged());
    const ORDER = [
      "coach-tab-messages",
      "coach-forms",
      "coach-form-card-a",
      "coach-form-open-done-1",
      "coach-tab-plan",
      "coach-tab-resources",
    ];
    expect(
      testIdsInOrder(utils.toJSON()).filter((id) => ORDER.includes(id)),
    ).toEqual(ORDER);
    // The chevron still opens the past response.
    fireEvent.press(utils.getByTestId("coach-form-open-done-1"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/forms/past/[id]",
      params: { id: "done-1" },
    });
  });

  it("the athlete's own last message reads as theirs", async () => {
    const utils = setup({ server: [ELLIE] });
    seedThread(utils.storage, "t-rel-ellie", {
      lastMessage: {
        id: "m",
        channelId: "coach-t-rel-ellie",
        userId: "athlete-1",
        text: "Thanks!",
        createdAt: new Date().toISOString(),
        attachments: [],
      },
    });
    await act(async () => notifyChatChanged());
    expect(utils.getByText("You: Thanks!")).toBeTruthy();
  });
});

describe("toCoachTabCoach with a blank coach name", () => {
  const base: MyCoach = {
    relationshipId: "rel-1",
    trainerId: "t-1",
    name: "",
    avatarUrl: null,
    since: null,
    features: {} as MyCoach["features"],
    due: { forms: 0 },
    newPlans: 0,
    resources: 0,
  };

  it("headers 'Your coach' and leaves the first name empty for the copy helpers", () => {
    const c = toCoachTabCoach({ ...base, name: "   " }, new Date());
    expect(c.name).toBe("Your coach");
    expect(c.firstName).toBe("");
  });

  it("keeps a real name", () => {
    const c = toCoachTabCoach({ ...base, name: "Ellie Hart" }, new Date());
    expect(c.name).toBe("Ellie Hart");
    expect(c.firstName).toBe("Ellie");
  });
});

describe("CoachTabContainer — Leave coach (spec 25, AC-4.2)", () => {
  type Button = { text: string; style?: string; onPress?: () => unknown };
  let alertSpy: jest.SpyInstance;
  beforeEach(() => {
    delete mockParams.coachId;
    delete mockParams.nav;
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });
  afterEach(() => alertSpy.mockRestore());

  const choose = (text: string, call = 0) =>
    act(async () => {
      const buttons = alertSpy.mock.calls[call]![2] as Button[];
      await buttons.find((b) => b.text === text)!.onPress?.();
    });

  it("asks first, naming the coach shown and what goes", async () => {
    const utils = setup({ server: [ELLIE, MARCUS] });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("coach-tab-chip-rel-marcus"));
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    const [title, body, buttons] = alertSpy.mock.calls[0]!;
    expect(title).toBe("Leave Marcus Lee?");
    expect(body).toBe(
      "Their assigned workouts, programmes, meal plans, resources and check-ins will be removed from your plan. Your upcoming sessions with them will be cancelled, and you'll no longer see your messages with them. You'll keep everything you've logged, and any habits and goals they set. They'll no longer see your data, except past messages and any exit form you answer.",
    );
    expect((buttons as Button[]).map((b) => [b.text, b.style])).toEqual([
      ["Cancel", "cancel"],
      ["Leave", "destructive"],
    ]);
    expect(utils.api.leaveCoachCalls).toEqual([]);
  });

  it("leaving one of two shows the other and drops the first one's things", async () => {
    const utils = setup({
      server: [ELLIE, MARCUS],
      requests: [
        formRequest("a"),
        formRequest("m", { coach: { id: "t-rel-marcus", name: "Marcus" } }),
      ],
    });
    seedThread(utils.storage, ELLIE.trainerId, {
      relationshipId: "rel-ellie",
      unread: 3,
    });
    await act(async () => {});
    // The server no longer has their form either.
    utils.api.formRequests = {
      requests: [
        formRequest("m", { coach: { id: "t-rel-marcus", name: "Marcus" } }),
      ],
      asOf: "b",
    };
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    await choose("Leave");

    expect(utils.api.leaveCoachCalls).toEqual(["rel-ellie"]);
    expect(utils.queryByTestId("coach-tab-chips")).toBeNull();
    expect(utils.getByText("Form m")).toBeTruthy();
    expect(
      utils.storage
        .getCachedMyCoaches("athlete-1")!
        .coaches.map((c) => c.relationshipId),
    ).toEqual(["rel-marcus"]);
    expect(utils.storage.getCachedChatThreads("athlete-1")).toEqual([]);
    expect(utils.storage.getUncompletedMutations()).toEqual([]);
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  it("leaving the only coach closes their page", async () => {
    const utils = setup({ server: [ELLIE] });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    await choose("Leave");
    expect(utils.queryByTestId("coach-tab-leave")).toBeNull();
    expect(utils.storage.getCachedMyCoaches("athlete-1")!.coaches).toEqual([]);
  });

  it("unlocks the habits they set, straight away", async () => {
    const utils = setup({ server: [ELLIE] });
    const water = {
      category: "water",
      enabled: true,
      goalId: "g-1",
      assignedByCoach: true,
      assignedByName: "Ellie Hart",
      locked: true,
      targetValue: 8,
      unit: "cups",
      period: "day",
      completionRule: "at_least",
      daysPerWeek: null,
      tolerancePct: null,
      pending: null,
    };
    utils.api.habitConfigs = [water];
    await act(async () => {});
    // The server's lock follows the relationship, so it's off once ended.
    utils.api.habitConfigs = [
      { ...water, locked: false },
      { ...water, category: "from a newer server" },
    ];
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    await choose("Leave");
    expect(
      utils.storage
        .getHabitConfigs("athlete-1")
        .map((h) => [h.category, h.locked, h.assignedByName]),
    ).toEqual([["water", false, "Ellie Hart"]]);
  });

  it("the connection drops right after leaving: the coach is still gone", async () => {
    const utils = setup({ server: [ELLIE, MARCUS] });
    await act(async () => {});
    const cache = jest.spyOn(utils.storage, "cacheHabitConfigs");
    const real = utils.api.leaveCoach.bind(utils.api);
    jest.spyOn(utils.api, "leaveCoach").mockImplementation(async (id) => {
      const result = await real(id);
      utils.api.shouldFail = true;
      return result;
    });
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    await choose("Leave");
    expect(utils.queryByTestId("coach-tab-chips")).toBeNull();
    expect(utils.getByTestId("coach-tab-leave")).toBeTruthy();
    expect(alertSpy).toHaveBeenCalledTimes(1);
    // A failed read never wipes the habits on the phone.
    expect(cache).not.toHaveBeenCalled();
  });

  it("a double tap asks once and leaves once; the button waits for the server", async () => {
    const utils = setup({ server: [ELLIE, MARCUS] });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    expect(alertSpy).toHaveBeenCalledTimes(1);

    let answer!: () => void;
    const real = utils.api.leaveCoach.bind(utils.api);
    jest.spyOn(utils.api, "leaveCoach").mockImplementation(async (id) => {
      await new Promise<void>((r) => (answer = r));
      return real(id);
    });
    const buttons = alertSpy.mock.calls[0]![2] as Button[];
    let done: unknown;
    act(() => {
      done = buttons[1]!.onPress!();
    });
    expect(
      utils.getByTestId("coach-tab-leave").props.accessibilityState,
    ).toEqual({ disabled: true, busy: true });
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    expect(alertSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer();
      await done;
    });
    expect(utils.api.leaveCoachCalls).toEqual(["rel-ellie"]);
    // Marcus's page: its button works again.
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    expect(alertSpy.mock.calls[1]![0]).toBe("Leave Marcus Lee?");
  });

  it("Cancel, or Android's back, changes nothing and can be asked again", async () => {
    const utils = setup({ server: [ELLIE] });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    await choose("Cancel");
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    expect(alertSpy).toHaveBeenCalledTimes(2);
    (alertSpy.mock.calls[1]![3] as { onDismiss(): void }).onDismiss();
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    expect(alertSpy).toHaveBeenCalledTimes(3);
    expect(utils.api.leaveCoachCalls).toEqual([]);
  });

  it("offline: says so, keeps the coach and queues nothing", async () => {
    const utils = setup({ server: [ELLIE], cached: [ELLIE] });
    await act(async () => {});
    utils.api.shouldFail = true;
    utils.api.failError = {
      kind: "api",
      code: "network",
      message: "Network request failed",
    };
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    await choose("Leave");
    expect(alertSpy.mock.calls[1]!.slice(0, 2)).toEqual([
      "Couldn't leave coach",
      "Network request failed",
    ]);
    expect(utils.getByTestId("coach-tab-leave")).toBeTruthy();
    expect(utils.storage.getCachedMyCoaches("athlete-1")!.coaches).toHaveLength(
      1,
    );
    expect(utils.storage.getUncompletedMutations()).toEqual([]);
  });

  it("a coach who has just ended it: they go, with no error", async () => {
    const utils = setup({ server: [ELLIE, MARCUS] });
    await act(async () => {});
    jest.spyOn(utils.api, "leaveCoach").mockImplementation(async () => {
      utils.api.myCoaching = { coaches: [MARCUS], asOf: "b" };
      return fail({
        kind: "api",
        code: "not_found",
        status: 404,
        message: "Coach relationship not found",
      });
    });
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    await choose("Leave");
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(utils.queryByTestId("coach-tab-chips")).toBeNull();
    expect(utils.getByTestId("coach-tab-leave")).toBeTruthy();
  });

  it('an unnamed coach is "this coach"', async () => {
    const utils = setup({ server: [{ ...ELLIE, name: " " }] });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    expect(alertSpy.mock.calls[0]![0]).toBe("Leave this coach?");
  });
});

describe("Ending coaching in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("the header, the plan note and the question before leaving", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const utils = setup({ server: [quiet(ELLIE)] });
    await act(async () => {});
    act(() => setCurrentLanguage("de"));
    expect(utils.getByText("Coaching mit Ellie")).toBeTruthy();
    expect(utils.getByText("Coacht dich seit August")).toBeTruthy();
    expect(
      utils.getByText("Noch kein Programm oder Ernährungsplan von Ellie."),
    ).toBeTruthy();
    fireEvent.press(utils.getByTestId("coach-tab-leave"));
    const [title, body] = alert.mock.calls.at(-1)!;
    expect(`${title} ${body}`).toContain("Ellie");
    expect(`${title} ${body}`).not.toMatch(/coaching with|Leave|they/i);
    alert.mockRestore();
  });
});
