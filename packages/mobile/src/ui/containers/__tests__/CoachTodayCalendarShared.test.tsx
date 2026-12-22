import { act, fireEvent } from "@testing-library/react-native";
import { queueCancelSessionCommand } from "@/application/commands/coachCalendar.command";
import type { CoachSession } from "@/domain/models/coachCalendar";
import type { MySubscription } from "@/domain/models/subscription";
import { session } from "@/domain/services/__tests__/coachCalendarFixtures";
import { useUserMode } from "@/state/user-mode";
import { CoachTodayTabsContainer } from "@/ui/containers/CoachTodayTabsContainer";
import { ME, NOW, at, harness } from "./coachNotificationsKit";

/**
 * PER-247 (C4, C5): Coach Today and its Calendar tab keep their sessions in
 * one cached row. The real two tabs, with calendar reads answered in the
 * order each test picks. It is Wed 25 Nov 2026, 14:00.
 */

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
  router: { setParams: jest.fn() },
  useFocusEffect: (cb: () => void | (() => void)) => {
    const React = jest.requireActual("react") as typeof import("react");
    React.useEffect(() => cb(), [cb]);
  },
}));
jest.mock("@/application/commands/sync.command", () => ({
  ...jest.requireActual("@/application/commands/sync.command"),
  processSyncQueue: jest.fn(async () => ({})),
}));
jest.mock("@/ui/hooks/useMySubscription", () => ({
  useMySubscription: () => ({ data: {} as Partial<MySubscription> }),
}));

beforeEach(() => useUserMode.setState({ mode: "coach" }));
afterEach(() => useUserMode.setState({ mode: "athlete" }));

const settle = () => act(async () => {});
const person = (status: "invited" | "accepted" | "declined") => ({
  clientId: "c-tom",
  relationshipId: "r-tom",
  name: "Tom Reid",
  avatarUrl: null,
  status,
  remindedAt: null,
});
const tonight = (over: Partial<CoachSession> = {}) =>
  session({
    id: "tonight",
    startsAt: at(25, 18),
    endsAt: at(25, 19),
    attendees: [person("accepted")],
    ...over,
  });
/** Four weeks on: Wed 23 Dec. */
const farOff = () =>
  session({
    id: "far",
    startsAt: new Date(2026, 11, 23, 9).toISOString(),
    endsAt: new Date(2026, 11, 23, 10).toISOString(),
  });

function setUp(opts: { online?: boolean } = {}) {
  const h = harness({ online: opts.online ?? true });
  h.api.trainerClients = [];
  h.api.coachToday = {
    queue: [],
    counts: { total: 0, byKind: {} },
    // Empty, so a session on Today can only have come from the calendar.
    schedule: [],
    strip: h.api.coachToday!.strip,
  };
  h.api.calendarSessions = [tonight(), farOff()];
  // SQLite tells its readers about a write; the fake leaves that to tests.
  const write = h.storage.cacheCoachCalendar.bind(h.storage);
  jest
    .spyOn(h.storage, "cacheCoachCalendar")
    .mockImplementation((userId, value) => {
      write(userId, value);
      h.storage.emitChange("cached_coach_calendar");
    });

  // Held reads: taken from the server at once, answered when a test says.
  const read = h.api.getCoachCalendar.bind(h.api);
  const waiting: { from: string; answer(): Promise<void> }[] = [];
  let holding = false;
  jest.spyOn(h.api, "getCoachCalendar").mockImplementation(async (from, to) => {
    const result = await read(from, to);
    if (!holding) return result;
    await new Promise<void>((resolve) => {
      waiting.push({
        from,
        answer: () => act(async () => resolve()),
      });
    });
    return result;
  });
  const clock = { now: NOW };
  const view = () =>
    h.render(<CoachTodayTabsContainer now={() => clock.now} />);
  return {
    ...h,
    view,
    clock,
    waiting,
    hold: (on: boolean) => {
      holding = on;
    },
  };
}
type View = ReturnType<ReturnType<typeof setUp>["view"]>;

const openCalendar = async (v: View) => {
  fireEvent.press(v.getByTestId("today-tabs-calendar"));
  await settle();
};
const openQueue = async (v: View) => {
  fireEvent.press(v.getByTestId("today-tabs-queue"));
  await settle();
};
const nextWeek = async (v: View) => {
  const strip = v.getByTestId("calendar-week-strip");
  fireEvent(strip, "touchStart", { nativeEvent: { pageX: 300, pageY: 100 } });
  fireEvent(strip, "touchEnd", { nativeEvent: { pageX: 100, pageY: 100 } });
  await settle();
};
const pageToFarOff = async (v: View) => {
  for (let i = 0; i < 4; i++) await nextWeek(v);
};
const FAR_DAY = "Wed 23 Dec, 1 session";
const onToday = (v: View, id = "tonight") =>
  v.queryByTestId(`coach-today-row-session-${id}`);
const pull = (v: View) => {
  const [scroll] = v.UNSAFE_root.findAll((n) => !!n.props.refreshControl);
  return act(async () => {
    scroll!.props.refreshControl.props.onRefresh();
  });
};

describe("Coach Today and Calendar share what the phone holds", () => {
  it.each(["opening Today", "a pull on Today"])(
    "a late answer to %s leaves the week Calendar shows",
    async (how) => {
      const t = setUp();
      t.hold(how === "opening Today");
      const v = t.view();
      await settle();
      if (how === "a pull on Today") {
        expect(onToday(v)).toBeTruthy();
        t.hold(true);
        await pull(v);
      }
      expect(t.waiting).toHaveLength(1);
      t.hold(false);
      await openCalendar(v);
      await pageToFarOff(v);
      expect(v.getByLabelText(FAR_DAY)).toBeTruthy();

      await t.waiting[0]!.answer();
      expect(v.getByLabelText(FAR_DAY)).toBeTruthy();
      expect(v.getByTestId("calendar-row-far")).toBeTruthy();

      // And Today has its own sessions when the coach goes back, before any
      // new read answers.
      t.hold(true);
      await openQueue(v);
      expect(onToday(v)).toBeTruthy();
    },
  );

  it("a late answer to Calendar, far ahead, leaves Today's sessions", async () => {
    const t = setUp();
    const v = t.view();
    await settle();
    await openCalendar(v);
    for (let i = 0; i < 3; i++) await nextWeek(v);
    t.hold(true);
    await nextWeek(v);
    const [far] = t.waiting;
    expect(far!.from > at(25, 14)).toBe(true);
    t.hold(false);
    await openQueue(v);
    expect(onToday(v)).toBeTruthy();
    await far!.answer();
    expect(onToday(v)).toBeTruthy();
    expect(v.getByLabelText("Sessions, 1")).toBeTruthy();
  });

  it("paging far ahead keeps today's sessions when Today's own read failed", async () => {
    const t = setUp();
    const real = t.api.getCoachCalendar;
    t.api.getCoachCalendar = async () => ({
      ok: false,
      error: { kind: "api", code: "forbidden", message: "no" } as never,
    });
    const v = t.view();
    await settle();
    t.api.getCoachCalendar = real;
    await openCalendar(v);
    await pageToFarOff(v);
    t.hold(true);
    await openQueue(v);
    expect(onToday(v)).toBeTruthy();
  });

  it("an answer Calendar reads shows on Today at once, and back again", async () => {
    const t = setUp();
    t.api.calendarSessions = [tonight({ attendees: [person("invited")] })];
    const v = t.view();
    await settle();
    expect(v.getByText(/^Not confirmed/i)).toBeTruthy();

    // Tom accepts; Calendar is the first to hear.
    t.api.calendarSessions = [tonight()];
    await openCalendar(v);
    t.hold(true);
    await openQueue(v);
    expect(v.queryByText(/^Not confirmed/i)).toBeNull();

    // Tom declines; Today is the first to hear, then Calendar opens on it.
    t.api.calendarSessions = [
      tonight({ attendees: [person("declined")], notes: "Bring bands" }),
    ];
    t.hold(false);
    for (const w of t.waiting.splice(0)) await w.answer();
    await pull(v);
    expect(v.getByText(/^Not confirmed/i)).toBeTruthy();
    t.hold(true);
    fireEvent.press(v.getByTestId("coach-today-person-session-tonight"));
    await settle();
    expect(v.getByText("Bring bands")).toBeTruthy();
  });

  it("a session cancelled in Calendar leaves Today, even if an older read lands after", async () => {
    const t = setUp();
    const v = t.view();
    await settle();
    t.hold(true);
    await pull(v);
    t.hold(false);
    await openCalendar(v);
    fireEvent.press(v.getByTestId("calendar-row-tonight"));
    fireEvent.press(v.getByTestId("session-cancel"));
    await act(async () => {
      fireEvent.press(v.getByTestId("session-cancel-confirm"));
    });
    // Answered from before the cancel.
    await t.waiting[0]!.answer();
    t.hold(true);
    await openQueue(v);
    expect(onToday(v)).toBeNull();
  });

  it("offline: Open from Today shows the session though Calendar last showed December", async () => {
    const t = setUp();
    const v = t.view();
    await settle();
    await openCalendar(v);
    await pageToFarOff(v);
    t.api.shouldFail = true;
    await openQueue(v);
    fireEvent.press(v.getByTestId("coach-today-action-session-tonight"));
    await settle();
    expect(v.getByTestId("session-sheet")).toBeTruthy();
    expect(v.getByLabelText("Wed 25 Nov, 1 session")).toBeTruthy();
  });

  it("left open past midnight on Sunday, Today's weeks move on", async () => {
    const t = setUp();
    const v = t.view();
    await settle();
    expect(onToday(v)).toBeTruthy();
    const spanFrom = () => t.storage.getCachedCoachCalendar(ME)?.today?.from;
    expect(spanFrom()).toBe(new Date(2026, 10, 9).toISOString());
    // Mon 30 Nov, a week the calendar hasn't browsed.
    t.clock.now = new Date(2026, 10, 30, 0, 1);
    act(() => t.storage.emitChange("cached_coach_calendar"));
    await settle();
    expect(spanFrom()).toBe(new Date(2026, 10, 16).toISOString());
    expect(onToday(v)).toBeNull();
  });

  it("offline: discarding a failed cancel puts the session straight back", async () => {
    const t = setUp();
    const v = t.view();
    await settle();
    t.api.shouldFail = true;
    act(() => {
      queueCancelSessionCommand(
        { storage: t.storage, userId: ME },
        tonight(),
        "this",
      );
    });
    expect(onToday(v)).toBeNull();
    // What the sync screen does; SQLite reports the queue's change itself.
    const [row] = t.storage.getUncompletedMutations();
    act(() => {
      t.storage.markMutationPermanentlyFailed(row!.id, "HTTP 422");
      t.storage.discardEntries([row!.id]);
      t.storage.emitChange("sync_queue");
    });
    expect(onToday(v)).toBeTruthy();
  });

  it("signing out clears both", async () => {
    const t = setUp();
    const v = t.view();
    await settle();
    await openCalendar(v);
    await pageToFarOff(v);
    expect(t.storage.getCachedCoachCalendar(ME)?.today).toBeTruthy();
    v.unmount();
    await t.storage.clearAll();
    expect(t.storage.getCachedCoachCalendar(ME)).toBeNull();
  });
});
