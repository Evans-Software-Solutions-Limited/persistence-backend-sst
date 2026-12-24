import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../__tests__/coachLeftInEnglish";
import { StyleSheet } from "react-native";
import { act, fireEvent } from "@testing-library/react-native";
import type { MySubscription } from "@/domain/models/subscription";
import type { TrainerClient } from "@/domain/models/trainerClient";
import { COACH_TODAY_ACTIONED_ENTITY } from "@/application/commands/coachNotifications.command";
import { useUserMode } from "@/state/user-mode";
import { CoachTodayContainer } from "@/ui/containers/CoachTodayContainer";
import { TabChromeProvider } from "@/ui/navigation/TabChrome";
import { session } from "@/domain/services/__tests__/coachCalendarFixtures";
import {
  ME,
  NOW,
  SAM,
  TOM,
  at,
  coachEvent,
  harness,
  todayItem,
} from "./coachNotificationsKit";

const mockPush = jest.fn();
const mockShowCalendar = jest.fn();
let mockFocus: () => void = () => {};
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const React = jest.requireActual("react") as typeof import("react");
    mockFocus = cb;
    React.useEffect(() => cb(), [cb]);
  },
}));
const mockSync = jest.fn(async () => ({}));
jest.mock("@/application/commands/sync.command", () => ({
  ...jest.requireActual("@/application/commands/sync.command"),
  processSyncQueue: () => mockSync(),
}));

// PER-186: the plan's seat cap feeds the Clients cell ("2/20").
let mockSubscription: Partial<MySubscription> | undefined;
jest.mock("@/ui/hooks/useMySubscription", () => ({
  useMySubscription: () => ({ data: mockSubscription }),
}));
const PRO = {
  paymentStatus: "active",
  expiresAt: null,
  trainerClientLimit: 20,
} as Partial<MySubscription>;

beforeEach(() => {
  // The screen renders again as each minute starts. Stop the date on the
  // minute so that can't happen partway through a test; timers stay real.
  jest.useFakeTimers({
    now: NOW,
    doNotFake: [
      "clearImmediate",
      "clearInterval",
      "clearTimeout",
      "hrtime",
      "nextTick",
      "performance",
      "queueMicrotask",
      "setImmediate",
      "setInterval",
      "setTimeout",
    ],
  });
  mockPush.mockReset();
  mockSync.mockClear();
  mockSubscription = PRO;
  useUserMode.setState({ mode: "coach" });
});
afterEach(() => {
  useUserMode.setState({ mode: "athlete" });
  jest.useRealTimers();
});

const roster = [
  { id: "c-sam", status: "active" },
  { id: "c-tom", status: "active" },
  { id: "c-x", status: "pending" },
] as unknown as TrainerClient[];

function queue() {
  return [
    todayItem({ eventId: "t1" }),
    todayItem({
      eventId: "t2",
      kind: "message_received",
      action: "reply",
      client: TOM,
      facts: { preview: "Swap Thursday?" },
    }),
    todayItem({
      eventId: "t3",
      kind: "invite_expired",
      action: "resend_invite",
      client: null,
      facts: { profileId: "p1", displayName: "Lena Ortiz" },
    }),
    todayItem({
      eventId: "t4",
      kind: "programme_ending",
      action: "plan_next_programme",
      facts: { programName: "Strength", remaining: 1 },
    }),
    todayItem({
      eventId: "t5",
      kind: "odd_kind",
      action: "unknown",
      client: null,
      facts: {},
    }),
    todayItem({ eventId: "t6", kind: "form_missed", action: "nudge_client" }),
    todayItem({
      eventId: "t7",
      kind: "client_accepted",
      action: "welcome_client",
      readAt: at(25, 13),
    }),
  ];
}

function setUp(online = true) {
  const h = harness({ online });
  h.api.trainerClients = roster;
  h.api.coachToday = {
    queue: queue(),
    counts: {
      total: 7,
      byKind: {
        check_in_completed: 1,
        message_received: 1,
        invite_expired: 1,
        programme_ending: 1,
        odd_kind: 1,
        form_missed: 1,
        client_accepted: 1,
      },
    },
    schedule: [],
    strip: { training: { done: 9, target: 12, clients: 3 } },
  };
  h.api.coachFeed = {
    data: [coachEvent(), coachEvent({ id: "e2" })],
    nextCursor: null,
    unreadCount: 4,
  };
  return h;
}

const settle = () => act(async () => {});

/** SQLite tells the bell its table was written; the fake leaves that to us. */
const feedWritten = (h: ReturnType<typeof setUp>) =>
  act(() => h.storage.emitChange("cached_coach_notifications"));

describe("CoachTodayContainer (C2b)", () => {
  it("shows the header, strip, chips and five rows", async () => {
    const h = setUp();
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    expect(v.getByText("Wed 25 Nov")).toBeTruthy();
    expect(v.getByLabelText("7 Need you")).toBeTruthy();
    expect(v.getByLabelText("2/20 Clients")).toBeTruthy();
    expect(v.getByLabelText("9/12 Training")).toBeTruthy();
    expect(v.queryByTestId("coach-today-cell-calories")).toBeNull();
    expect(v.queryByTestId("coach-today-chip-sessions")).toBeNull();
    expect(v.getByLabelText("All, 7")).toBeTruthy();
    expect(v.getByLabelText("Flags, 2")).toBeTruthy();
    expect(v.getByTestId("coach-today-row-t5")).toBeTruthy();
    expect(v.queryByTestId("coach-today-row-t6")).toBeNull();
    expect(
      v.getByText("+2 more · a missed form and a new client"),
    ).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-today-more"));
    expect(v.getByTestId("coach-today-row-t7")).toBeTruthy();
    expect(v.queryByTestId("coach-today-more")).toBeNull();
    expect(
      v.getByLabelText("Message: Sam Patel, Accepted your invite"),
    ).toBeTruthy();
  });

  it("each action opens its place and marks the item done (queued)", async () => {
    const h = setUp();
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();

    fireEvent.press(v.getByTestId("coach-today-action-t1"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]",
      params: { id: "c-sam", tab: "check-ins" },
    });
    await settle();
    expect(v.queryByTestId("coach-today-row-t1")).toBeNull();
    expect(
      h.storage
        .getUncompletedMutations()
        .filter((e) => e.entityType === COACH_TODAY_ACTIONED_ENTITY)
        .map((e) => e.entityId),
    ).toEqual([`${ME}:t1`]);
    expect(mockSync).toHaveBeenCalled();

    fireEvent.press(v.getByTestId("coach-today-action-t2"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/chat/[channelId]",
      params: { channelId: "client-c-tom", back: "Today" },
    });
    fireEvent.press(v.getByTestId("coach-today-action-t3"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/coach-clients/[profileId]",
      params: { profileId: "p1" },
    });
    fireEvent.press(v.getByTestId("coach-today-action-t4"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]",
      params: { id: "c-sam" },
    });
    mockPush.mockClear();
    await settle();
    // A plain Done only marks it.
    fireEvent.press(v.getByTestId("coach-today-action-t5"));
    await settle();
    expect(mockPush).not.toHaveBeenCalled();
    expect(v.queryByTestId("coach-today-row-t5")).toBeNull();
    expect(v.getByLabelText("All, 2")).toBeTruthy();
  });

  it("a done mark reloads the feed, so the bell drops the event the server read", async () => {
    const h = setUp();
    const v = h.render(
      <TabChromeProvider>
        <CoachTodayContainer
          now={() => NOW}
          onShowCalendar={mockShowCalendar}
        />
      </TabChromeProvider>,
    );
    await settle();
    expect(v.getByLabelText("Notifications, 4 new")).toBeTruthy();

    // The actioned POST also sets readAt server-side: the next feed is lower.
    h.api.coachFeed = { ...h.api.coachFeed!, unreadCount: 3 };
    fireEvent.press(v.getByTestId("coach-today-action-t5"));
    await settle();
    expect(mockSync).toHaveBeenCalled();
    feedWritten(h);
    expect(v.getByLabelText("Notifications, 3 new")).toBeTruthy();
  });

  it("two quick Done taps: the second reload waits for the first, not dropped", async () => {
    const h = setUp();
    const v = h.render(
      <TabChromeProvider>
        <CoachTodayContainer
          now={() => NOW}
          onShowCalendar={mockShowCalendar}
        />
      </TabChromeProvider>,
    );
    await settle();
    expect(v.getByLabelText("Notifications, 4 new")).toBeTruthy();

    // A's feed GET is still out (sent before B's mark landed) when B's
    // drain finishes and B asks for its own reload.
    const real = h.api.getCoachNotifications.bind(h.api);
    let releaseA: (() => void) | null = null;
    let calls = 0;
    h.api.getCoachNotifications = async () => {
      calls += 1;
      if (calls === 1) {
        await new Promise<void>((r) => {
          releaseA = r;
        });
        return real();
      }
      return real();
    };
    h.api.coachFeedResults = [
      { ok: true, value: { ...h.api.coachFeed!, unreadCount: 3 } },
    ];
    h.api.coachFeed = { ...h.api.coachFeed!, unreadCount: 2 };

    fireEvent.press(v.getByTestId("coach-today-action-t5"));
    await settle();
    fireEvent.press(v.getByTestId("coach-today-action-t6"));
    await settle();
    expect(calls).toBe(1);

    await act(async () => {
      releaseA?.();
    });
    await settle();
    expect(calls).toBe(2);
    feedWritten(h);
    expect(v.getByLabelText("Notifications, 2 new")).toBeTruthy();
  });

  it("tapping a person opens them; the practice row has no person to open", async () => {
    const h = setUp();
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("coach-today-person-t2"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]",
      params: { id: "c-tom" },
    });
    fireEvent.press(v.getByTestId("coach-today-person-t3"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/coach-clients/[profileId]",
      params: { profileId: "p1" },
    });
    expect(v.queryByTestId("coach-today-person-t5")).toBeNull();
  });

  it("Calendar is a tab", async () => {
    const h = setUp();
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    // PER-195 (C4b): Calendar is a tab now, not a page.
    mockShowCalendar.mockClear();
    fireEvent.press(v.getByTestId("today-tabs-calendar"));
    expect(mockShowCalendar).toHaveBeenCalledTimes(1);
    expect(mockShowCalendar).toHaveBeenCalledWith();
    fireEvent(v.getByTestId("coach-today-scroll"), "refresh");
    await settle();
  });

  it("Clients shows no cap while the plan is unknown or uncapped", async () => {
    mockSubscription = undefined;
    const h = setUp();
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    expect(v.getByLabelText("2 Clients")).toBeTruthy();
    v.unmount();

    mockSubscription = { ...PRO, trainerClientLimit: null };
    const v2 = setUp().render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    expect(v2.getByLabelText("2 Clients")).toBeTruthy();
  });

  it("chips filter, and fall back to All when theirs empties", async () => {
    const h = setUp();
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("coach-today-chip-messages"));
    expect(v.getByTestId("coach-today-row-t2")).toBeTruthy();
    expect(v.queryByTestId("coach-today-row-t1")).toBeNull();
    fireEvent.press(v.getByTestId("coach-today-action-t2"));
    await settle();
    expect(v.queryByTestId("coach-today-chip-messages")).toBeNull();
    expect(v.getByTestId("coach-today-row-t1")).toBeTruthy();
  });

  it("all clear, no bookings, no unread", async () => {
    const h = harness();
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    expect(v.getByTestId("coach-today-empty")).toBeTruthy();
    // Retest (11 Dec): the title had no colour and rendered near-black on the
    // dark card. It now uses the primary text colour, unlike the dim body.
    const titleColour = StyleSheet.flatten(
      v.getByTestId("coach-today-empty-title").props.style,
    ).color;
    expect(titleColour).toBeDefined();
    expect(titleColour).not.toBe(
      StyleSheet.flatten(
        v.getByText("Nothing needs you right now.").props.style,
      ).color,
    );
    expect(v.getByLabelText("Notifications")).toBeTruthy();
    expect(v.queryByTestId("coach-today-notifications-badge")).toBeNull();
  });

  it("offline: the cached Today shows, and says so", async () => {
    const h = setUp(false);
    h.storage.cacheCoachToday(ME, {
      queue: [todayItem({ client: SAM })],
      counts: { total: 1, byKind: { check_in_completed: 1 } },
      schedule: [],
      strip: {},
    });
    h.api.shouldFail = true;
    h.api.failError = { kind: "api", code: "not_found", message: "x" };
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    expect(v.getByTestId("coach-today-notice")).toBeTruthy();
    expect(v.getByTestId("coach-today-row-t1")).toBeTruthy();
    // The roster didn't load: no Clients cell rather than a wrong one.
    expect(v.queryByTestId("coach-today-cell-clients")).toBeNull();
  });

  it("nothing cached and the read fails: online and offline copy", async () => {
    const h = harness();
    h.api.shouldFail = true;
    h.api.failError = { kind: "api", code: "not_found", message: "x" };
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    expect(v.getByTestId("coach-today-loader")).toBeTruthy();
    await settle();
    expect(v.getByText("Couldn't load Today.")).toBeTruthy();

    const off = harness({ online: false });
    off.api.shouldFail = true;
    off.api.failError = { kind: "api", code: "not_found", message: "x" };
    const o = off.render(
      <CoachTodayContainer onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    expect(o.getByText("You're offline. Connect to load Today.")).toBeTruthy();
  });

  it("pull to refresh reads Today again", async () => {
    const h = setUp();
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    h.api.coachToday = {
      ...h.api.coachToday,
      counts: { total: 3, byKind: { check_in_completed: 3 } },
    };
    const [scroll] = v.UNSAFE_root.findAll((n) => !!n.props.refreshControl);
    await act(async () => scroll!.props.refreshControl.props.onRefresh());
    expect(v.getByLabelText("3 Need you")).toBeTruthy();
  });
});

/** PER-247 (canvas C4, C5). It is Wed 25 Nov, 14:00. */
describe("CoachTodayContainer: sessions booked today", () => {
  const person = (
    clientId: string,
    name: string,
    status: "accepted" | "invited",
  ) => ({
    clientId,
    relationshipId: `r-${clientId}`,
    name,
    avatarUrl: null,
    status,
    remindedAt: null,
  });
  const today = () => [
    session({
      id: "tom",
      startsAt: at(25, 21, 30),
      endsAt: at(25, 22, 30),
      attendees: [person("c-tom", "Tom Reid", "invited")],
    }),
    session({
      id: "priya",
      kind: "video",
      startsAt: at(25, 16),
      endsAt: at(25, 16, 45),
      workout: { id: "w", name: "Lower Body check-in" },
      attendees: [person("c-priya", "Priya Shah", "accepted")],
    }),
    session({ id: "gone", startsAt: at(25, 8), endsAt: at(25, 9) }),
    session({ id: "later", startsAt: at(26, 8), endsAt: at(26, 9) }),
  ];
  const labels = (v: ReturnType<ReturnType<typeof harness>["render"]>) => [
    ...new Set(
      v
        .getAllByTestId(/^coach-today-row-/)
        .map((n) => String(n.props.testID).replace("coach-today-row-", "")),
    ),
  ];

  it("lead the queue in time order, and count in Need you, All and the fold", async () => {
    const h = setUp();
    h.api.calendarSessions = today();
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    expect(labels(v)).toEqual([
      "session-priya",
      "session-tom",
      "t1",
      "t2",
      "t3",
    ]);
    expect(v.getByLabelText("9 Need you")).toBeTruthy();
    expect(v.getByLabelText("All, 9")).toBeTruthy();
    expect(v.getByLabelText("Sessions, 2")).toBeTruthy();
    expect(v.getByText("in 2 h")).toBeTruthy();
    expect(v.getByText(/^\+4 more/)).toBeTruthy();

    fireEvent.press(v.getByTestId("coach-today-chip-sessions"));
    expect(labels(v)).toEqual(["session-priya", "session-tom"]);
    fireEvent.press(v.getByTestId("coach-today-chip-check-ins"));
    expect(labels(v)).toEqual(["t1"]);
  });

  describe("the coach's own training is listed, but isn't in Need you", () => {
    const own = () =>
      session({
        id: "own",
        kind: "own_training",
        startsAt: at(25, 18),
        endsAt: at(25, 19),
        workout: { id: "w-own", name: "Upper A" },
      });
    const open = async (
      sessions: ReturnType<typeof session>[],
      quiet: boolean,
    ) => {
      const h = setUp();
      if (quiet) {
        h.api.coachToday = {
          ...h.api.coachToday!,
          queue: [],
          counts: { total: 0, byKind: {} },
        };
      }
      h.api.calendarSessions = sessions;
      const v = h.render(
        <CoachTodayContainer
          now={() => NOW}
          onShowCalendar={mockShowCalendar}
        />,
      );
      await settle();
      return v;
    };

    it("only own training: it shows, and nobody needs the coach", async () => {
      const v = await open([own()], true);
      expect(labels(v)).toEqual(["session-own"]);
      expect(v.getByLabelText("0 Need you")).toBeTruthy();
      expect(v.getByLabelText("All, 1")).toBeTruthy();
      expect(v.getByLabelText("Sessions, 1")).toBeTruthy();
      // There is a row to show, so the page isn't empty either.
      expect(v.queryByTestId("coach-today-empty")).toBeNull();
    });

    it("beside client sessions: it keeps its place, and only they count", async () => {
      const declined = session({
        id: "sam",
        startsAt: at(25, 20),
        endsAt: at(25, 21),
        attendees: [
          { ...person("c-sam", "Sam Patel", "invited"), status: "declined" },
        ],
      });
      const v = await open([...today(), own(), declined], true);
      expect(labels(v)).toEqual([
        "session-priya",
        "session-own",
        "session-sam",
        "session-tom",
      ]);
      expect(v.getByLabelText("3 Need you")).toBeTruthy();
      expect(v.getByLabelText("All, 4")).toBeTruthy();
      expect(v.getByLabelText("Sessions, 4")).toBeTruthy();
    });

    it("All and Sessions each count the rows they list", async () => {
      const v = await open([...today(), own()], false);
      expect(v.getByLabelText("9 Need you")).toBeTruthy();
      expect(v.getByLabelText("All, 10")).toBeTruthy();
      fireEvent.press(v.getByTestId("coach-today-more"));
      expect(labels(v)).toHaveLength(10);
      expect(v.getByLabelText("Sessions, 3")).toBeTruthy();
      fireEvent.press(v.getByTestId("coach-today-chip-sessions"));
      expect(labels(v)).toHaveLength(3);
    });
  });

  it("Open goes to the session in Calendar; Message to who hasn't accepted", async () => {
    mockShowCalendar.mockClear();
    const h = setUp();
    h.api.calendarSessions = today();
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("coach-today-action-session-priya"));
    expect(mockShowCalendar).toHaveBeenLastCalledWith("priya");
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.press(v.getByTestId("coach-today-action-session-tom"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/chat/[channelId]",
      params: { channelId: "client-c-tom", back: "Today" },
    });
    // Neither one is an event to mark done.
    expect(h.storage.getUncompletedMutations()).toEqual([]);
    fireEvent.press(v.getByTestId("coach-today-person-session-tom"));
    expect(mockShowCalendar).toHaveBeenLastCalledWith("tom");
  });

  it("folds sessions past the fifth, and Show more brings them back", async () => {
    const h = setUp();
    h.api.calendarSessions = [15, 16, 17, 18, 19, 20].map((hour) =>
      session({
        id: `h${hour}`,
        startsAt: at(25, hour),
        endsAt: at(25, hour + 1),
      }),
    );
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    expect(labels(v)).toHaveLength(5);
    expect(v.getByText("+8 more")).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-today-more"));
    expect(labels(v)).toHaveLength(13);
  });

  it("a session drops off once it ends, without a refresh", async () => {
    const h = setUp();
    h.api.calendarSessions = today();
    let clock = NOW;
    const ui = () => (
      <CoachTodayContainer
        now={() => clock}
        onShowCalendar={mockShowCalendar}
      />
    );
    jest.useFakeTimers({ now: NOW });
    try {
      const v = h.render(ui());
      await settle();
      expect(v.getByTestId("coach-today-row-session-priya")).toBeTruthy();
      clock = new Date(2026, 10, 25, 16, 45);
      act(() => jest.advanceTimersByTime(60_000));
      expect(v.queryByTestId("coach-today-row-session-priya")).toBeNull();
      expect(v.getByLabelText("8 Need you")).toBeTruthy();
      v.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(["a pull", "coming back to the tab"])(
    "%s picks up a session booked since",
    async (how) => {
      const h = setUp();
      const v = h.render(
        <CoachTodayContainer
          now={() => NOW}
          onShowCalendar={mockShowCalendar}
        />,
      );
      await settle();
      expect(v.queryByTestId("coach-today-chip-sessions")).toBeNull();
      h.api.calendarSessions = today();
      const [scroll] = v.UNSAFE_root.findAll((n) => !!n.props.refreshControl);
      await act(async () =>
        how === "a pull"
          ? scroll!.props.refreshControl.props.onRefresh()
          : mockFocus(),
      );
      await settle();
      expect(v.getByLabelText("Sessions, 2")).toBeTruthy();
    },
  );

  it.each(["a pull", "coming back to the tab", "marking done"])(
    "a request that throws on %s leaves the queue as it was",
    async (how) => {
      const h = setUp();
      h.api.calendarSessions = today();
      const v = h.render(
        <CoachTodayContainer
          now={() => NOW}
          onShowCalendar={mockShowCalendar}
        />,
      );
      await settle();
      const calendar = jest
        .spyOn(h.api, "getCoachCalendar")
        .mockRejectedValue(new Error("boom"));
      const feed = jest
        .spyOn(h.api, "getCoachNotifications")
        .mockRejectedValue(new Error("boom"));
      const unhandled = jest.fn();
      process.on("unhandledRejection", unhandled);
      try {
        const [scroll] = v.UNSAFE_root.findAll((n) => !!n.props.refreshControl);
        await act(async () => {
          if (how === "a pull") scroll!.props.refreshControl.props.onRefresh();
          else if (how === "marking done")
            fireEvent.press(v.getByTestId("coach-today-action-t1"));
          else mockFocus();
        });
        await act(() => new Promise((done) => setTimeout(done, 20)));
        expect(feed).toHaveBeenCalled();
        if (how !== "marking done") expect(calendar).toHaveBeenCalled();
        expect(unhandled).not.toHaveBeenCalled();
      } finally {
        process.off("unhandledRejection", unhandled);
      }
      expect(labels(v).slice(0, 2)).toEqual(["session-priya", "session-tom"]);
    },
  );

  it("offline: the calendar on the phone still gives today's sessions", async () => {
    const h = setUp(false);
    h.storage.cacheCoachToday(ME, h.api.coachToday!);
    h.storage.cacheCoachCalendar(ME, {
      from: at(9, 0),
      to: new Date(2026, 11, 14).toISOString(),
      sessions: today(),
      formsDue: [],
      asOf: at(24, 9),
    });
    h.api.shouldFail = true;
    const v = h.render(
      <CoachTodayContainer now={() => NOW} onShowCalendar={mockShowCalendar} />,
    );
    await settle();
    expect(labels(v).slice(0, 2)).toEqual(["session-priya", "session-tom"]);
  });
});

describe("CoachTodayContainer in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("the queue, chips and cells follow the language", async () => {
    const h = setUp();
    h.api.calendarSessions = [
      session({ id: "s", startsAt: at(25, 16), endsAt: at(25, 17) }),
    ];
    const v = h.render(
      <TabChromeProvider>
        <CoachTodayContainer
          now={() => NOW}
          onShowCalendar={mockShowCalendar}
        />
      </TabChromeProvider>,
    );
    await settle();
    expect(leftAfterGerman(v, ["Swap Thursday?", "Weekly check-in"])).toEqual(
      [],
    );
    // The feed is fetched again in the new language.
    await settle();
    expect(v.getByText("Warteschlange")).toBeTruthy();
    expect(v.getByLabelText("Bereiche von „Heute“")).toBeTruthy();
    expect(v.getByText("Strength · noch 1 Workout")).toBeTruthy();
  });
});
