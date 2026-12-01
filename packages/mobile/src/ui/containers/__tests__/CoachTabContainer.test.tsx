import { act, fireEvent } from "@testing-library/react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { MyCoach } from "@/domain/models/myCoaching";
import { ok } from "@/shared/errors";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type {
  AthleteFormHistory,
  AthleteFormRequest,
  LocalFormState,
} from "@/domain/models/athleteForms";
import type { Adapters } from "@/shared/types";
import type { ChatThread } from "@/domain/models/chat";
import type { MyCoachSession } from "@/domain/models/coachCalendar";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  CoachTabContainer,
  coachingSince,
  latestFromCoach,
} from "@/ui/containers/CoachTabContainer";
import { notifyChatChanged } from "@/application/commands/chat.command";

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
const MARCUS = coach("rel-marcus", "Marcus Lee", "2026-09-12T09:00:00Z");

function setup(opts: {
  server: MyCoach[];
  cached?: MyCoach[] | null;
  requests?: AthleteFormRequest[];
  locals?: LocalFormState[];
  online?: boolean;
  /** PER-154: the server's form history, and a cached copy. */
  history?: AthleteFormHistory;
  cachedHistory?: AthleteFormHistory;
}) {
  const api = new InMemoryApiAdapter();
  api.myCoaching = { coaches: opts.server, asOf: "2026-11-23T09:00:00Z" };
  api.formRequests = { requests: opts.requests ?? [], asOf: "a" };
  if (opts.history) api.formHistory = opts.history;
  const storage = new InMemoryStorageAdapter();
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
  const tree = () => (
    <AdapterProvider adapters={adapters}>
      <CoachTabContainer />
    </AdapterProvider>
  );
  const utils = renderWithTheme(tree());
  /** Re-render as a new navigation to the (still mounted) tab would. */
  const renavigate = () => utils.rerender(tree());
  return { api, storage, netInfo, renavigate, ...utils };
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

  it("one coach: C2e header, no chips", async () => {
    const utils = setup({ server: [ELLIE] });
    await act(async () => {});
    expect(utils.getByText("Ellie Hart")).toBeTruthy();
    expect(utils.getByText("Coaching you since August")).toBeTruthy();
    expect(utils.queryByTestId("coach-tab-chips")).toBeNull();
    expect(utils.api.getMyCoachingCalls).toBeGreaterThan(0);
  });

  it("two coaches: one chip each, the first selected, a tap switches coach", async () => {
    const utils = setup({ server: [ELLIE, MARCUS] });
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
    expect(utils.getByText("Ellie Hart")).toBeTruthy();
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

  it("marks every not-yet-built C2e section as in development", async () => {
    const utils = setup({ server: [ELLIE] });
    await act(async () => {});
    for (const key of ["plan"]) {
      expect(utils.getByTestId(`coach-tab-dev-${key}`)).toBeTruthy();
    }
    expect(utils.getByText("Your plan from Ellie")).toBeTruthy();
    expect(utils.getAllByText(/In development/).length).toBe(1);
    // PER-136: messages are built, so they're no longer a placeholder.
    expect(utils.queryByTestId("coach-tab-dev-messages")).toBeNull();
    expect(utils.queryByTestId("coach-tab-dev-forms")).toBeNull();
    // PER-143: Resources is live.
    expect(utils.queryByTestId("coach-tab-dev-resources")).toBeNull();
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
    expect(utils.getByTestId("coach-forms-to-fill")).toBeTruthy();
    expect(utils.getByText("Form a")).toBeTruthy();
    expect(utils.queryByText("Form m")).toBeNull();
    expect(utils.getByText("No due date")).toBeTruthy();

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

describe("Coach tab messages (PER-136, C2e)", () => {
  beforeEach(() => {
    mockPush.mockReset();
    delete mockParams.coachId;
    delete mockParams.nav;
  });

  it("shows the latest message, unread, and opens the thread", async () => {
    const utils = setup({ server: [ELLIE] });
    seedThread(utils.storage, "t-rel-ellie", {
      unread: 1,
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
    expect(utils.getByTestId("coach-tab-messages-unread")).toBeTruthy();
    fireEvent.press(utils.getByTestId("coach-tab-messages"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/chat/coach-t-rel-ellie");
    fireEvent.press(utils.getByTestId("coach-tab-message"));
    expect(mockPush).toHaveBeenCalledTimes(2);
  });

  it("before any message it invites one; with no thread it says it's coming", async () => {
    const utils = setup({ server: [ELLIE] });
    await act(async () => {});
    expect(utils.getByTestId("coach-tab-messages-pending")).toBeTruthy();
    expect(utils.queryByTestId("coach-tab-message")).toBeNull();
    seedThread(utils.storage, "t-rel-ellie");
    await act(async () => notifyChatChanged());
    expect(utils.getByText("No messages yet. Say hello.")).toBeTruthy();
  });

  it("hidden when the coach switched Messages off", async () => {
    const off = { ...ELLIE, features: { ...ELLIE.features, messages: false } };
    const utils = setup({ server: [off] });
    seedThread(utils.storage, "t-rel-ellie");
    await act(async () => notifyChatChanged());
    expect(utils.queryByTestId("coach-tab-messages")).toBeNull();
    expect(utils.queryByTestId("coach-tab-message")).toBeNull();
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
    expect(utils.getByText("Thu 10 Jan · 07:00")).toBeTruthy();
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
      expect(utils.getByText("Marcus Lee")).toBeTruthy();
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
      expect(utils.getByText("Ellie Hart")).toBeTruthy();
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
        sentAt: day(3),
        dueAt: day(2),
        status: "completed",
        replaced: false,
        response: {
          id: "resp-1",
          submittedAt: day(3),
          late: false,
          answers: {},
          reviewedAt: day(2),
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
        sentAt: day(20),
        dueAt: day(19),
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
    expect(utils.getByText("Done and missed")).toBeTruthy();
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
