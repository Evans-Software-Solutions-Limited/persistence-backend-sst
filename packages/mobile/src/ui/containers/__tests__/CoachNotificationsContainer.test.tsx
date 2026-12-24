import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../__tests__/coachLeftInEnglish";
import { Alert, StyleSheet, type ViewStyle } from "react-native";
import { act, fireEvent, within } from "@testing-library/react-native";
import {
  COACH_EVENT_READ_ENTITY,
  COACH_EVENT_REMOVED_ENTITY,
} from "@/application/commands/coachNotifications.command";
import { NO_FEED_FILTER } from "@/domain/services/coachNotifications.service";
import { useCoachNotificationsFilter } from "@/state/coach-notifications-filter";
import {
  CoachNotificationsContainer,
  FILTER_PEOPLE_SHOWN,
} from "@/ui/containers/CoachNotificationsContainer";
import { CoachNotificationsPresenter } from "@/ui/presenters/coachNotifications/CoachNotificationsPresenter";
import {
  ME,
  NOW,
  SAM,
  TOM,
  at,
  coachEvent,
  harness,
} from "./coachNotificationsKit";

import type { TranslationConsent } from "@/domain/models/translationConsent";
import { agreedOn, consentOf } from "./translationConsentKit";

const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const React = jest.requireActual("react") as typeof import("react");
    React.useEffect(() => cb(), [cb]);
  },
}));
const mockSync = jest.fn(async () => ({}));
jest.mock("@/application/commands/sync.command", () => ({
  ...jest.requireActual("@/application/commands/sync.command"),
  processSyncQueue: () => mockSync(),
}));

beforeEach(() => {
  mockPush.mockReset();
  mockBack.mockReset();
  useCoachNotificationsFilter.getState().setFilter(NO_FEED_FILTER);
});

const LENA = { id: "c-lena", name: "Lena Ortiz", avatarUrl: null };

function events() {
  return [
    coachEvent({ id: "s1" }),
    coachEvent({
      id: "s2",
      kind: "workout_completed",
      payload: { workoutName: "Upper B", rating: 4, note: "Heavy" },
    }),
    coachEvent({
      id: "t1",
      kind: "form_missed",
      client: TOM,
      payload: { formTitle: "Weekly check-in" },
    }),
    coachEvent({
      id: "t2",
      kind: "message_received",
      client: TOM,
      payload: {},
      readAt: at(25, 10),
    }),
    coachEvent({
      id: "l1",
      kind: "client_accepted",
      client: LENA,
      readAt: at(24, 10),
    }),
    coachEvent({
      id: "p1",
      kind: "invite_expired",
      client: null,
      payload: { profileId: "prof-1", displayName: "Kai Evans" },
      readAt: at(24, 9),
    }),
    coachEvent({
      id: "x1",
      kind: "brand_new",
      client: null,
      payload: {},
      readAt: at(23, 9),
    }),
  ];
}

function setUp(unreadCount = 3, online = true) {
  const h = harness({ online });
  h.api.coachFeed = { data: events(), nextCursor: null, unreadCount };
  return h;
}

const settle = () => act(async () => {});
const reads = (h: ReturnType<typeof harness>) =>
  h.storage
    .getUncompletedMutations()
    .filter((e) => e.entityType === COACH_EVENT_READ_ENTITY)
    .map((e) => JSON.parse(e.payload) as unknown);

describe("a client's note, translated (PER-246, H9)", () => {
  const note = { id: "t1", text: "Schwer", sourceLanguage: "de" };
  async function open(consents: TranslationConsent[]) {
    const h = harness();
    h.api.coachFeed = {
      data: [
        coachEvent({
          id: "s2",
          kind: "workout_completed",
          payload: { workoutName: "Upper B", rating: 4, note: "Heavy" },
          translations: { note },
        }),
      ],
      nextCursor: null,
      unreadCount: 1,
    };
    h.api.translationConsents = consents;
    const v = h.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    return v;
  }
  const withSam = { role: "coach" as const, other: { id: SAM.id } };

  it("shows it once agreed", async () => {
    const v = await open([agreedOn(withSam)]);
    expect(v.getByText(/Schwer/)).toBeTruthy();
    expect(v.queryByText("Not translated")).toBeNull();
  });

  it("without agreement: as written, says so, and offers nothing", async () => {
    const v = await open([consentOf({ ...withSam, state: "off" })]);
    expect(v.getByText(/Heavy/)).toBeTruthy();
    expect(v.queryByText(/Schwer/)).toBeNull();
    expect(v.getByText("Not translated")).toBeTruthy();
    expect(v.queryByText("Show translation")).toBeNull();
  });

  it("switched off, or agreed with someone else: just as written", async () => {
    for (const consents of [[], [agreedOn({ role: "coach" })]]) {
      const v = await open(consents);
      expect(v.getByText(/Heavy/)).toBeTruthy();
      expect(v.queryByText(/Schwer|Not translated/)).toBeNull();
      v.unmount();
    }
  });
});

describe("CoachNotificationsContainer (C10k)", () => {
  it("groups by client with counts; quiet clients fold away", async () => {
    const h = setUp();
    const v = h.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    expect(v.getByLabelText("All, 3")).toBeTruthy();
    expect(v.getByLabelText("Check-ins, 1")).toBeTruthy();
    expect(v.getByLabelText("Workouts, 1")).toBeTruthy();
    expect(v.getByLabelText("Missed and outstanding, 1")).toBeTruthy();
    expect(v.getByText("2 new")).toBeTruthy();
    expect(v.getByText("1 new · 1 outstanding")).toBeTruthy();
    expect(v.getByText("Today 09:00 · rated 4/5 · “Heavy”")).toBeTruthy();
    expect(v.getByText("Not done")).toBeTruthy();
    expect(v.queryByTestId("coach-note-group-client:c-lena")).toBeNull();
    fireEvent.press(v.getByTestId("coach-notes-show-quiet"));
    expect(v.getByTestId("coach-note-group-client:c-lena")).toBeTruthy();
    expect(v.getByText("Joined")).toBeTruthy();
    expect(v.queryByTestId("coach-notes-show-quiet")).toBeNull();
    // The practice can't be opened.
    expect(v.queryByTestId("coach-note-open-practice")).toBeNull();
  });

  it("opens people and actions, back, and settings", async () => {
    const h = setUp();
    const v = h.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    fireEvent.press(v.getByTestId("coach-note-open-client:c-sam"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]",
      params: { id: "c-sam" },
    });
    fireEvent.press(v.getByTestId("coach-note-action-s1"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]",
      params: { id: "c-sam", tab: "check-ins" },
    });
    fireEvent.press(v.getByTestId("coach-notes-show-quiet"));
    fireEvent.press(v.getByTestId("coach-note-action-t2"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/chat/[channelId]",
      params: { channelId: "client-c-tom", back: "Notifications" },
    });
    fireEvent.press(v.getByTestId("coach-note-action-p1"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/coach-clients/[profileId]",
      params: { profileId: "prof-1" },
    });
    // Settings open from Coach You now (C2c, PER-216): no gear here.
    expect(v.queryByTestId("coach-notes-settings")).toBeNull();
    fireEvent.press(v.getByTestId("coach-notes-back"));
    expect(mockBack).toHaveBeenCalled();
  });

  it("marks one client, then everything, read (queued, shown at once)", async () => {
    const h = setUp();
    const v = h.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    fireEvent.press(v.getByTestId("coach-note-mark-client:c-tom"));
    await settle();
    expect(reads(h)).toEqual([{ ids: ["t1"] }]);
    expect(v.getByLabelText("All, 2")).toBeTruthy();
    expect(v.queryByTestId("coach-note-mark-client:c-tom")).toBeNull();
    fireEvent.press(v.getByTestId("coach-notes-mark-all"));
    await settle();
    expect(reads(h)).toEqual([{ ids: ["t1"] }, { ids: ["s1", "s2"] }]);
    expect(v.queryByTestId("coach-notes-mark-all")).toBeNull();
  });

  it("mark all sends all when some unread events aren't loaded", async () => {
    const h = setUp(40);
    const v = h.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    fireEvent.press(v.getByTestId("coach-notes-mark-all"));
    await settle();
    expect(reads(h)).toEqual([{ all: true }]);
  });

  it("type chips filter, and the filter page picks types and clients", async () => {
    const h = setUp();
    const v = h.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    fireEvent.press(v.getByTestId("coach-notes-chip-workouts"));
    expect(v.queryByTestId("coach-note-row-s1")).toBeNull();
    expect(v.getByTestId("coach-note-row-s2")).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-notes-chip-all"));
    expect(v.getByTestId("coach-note-row-s1")).toBeTruthy();

    fireEvent.press(v.getByTestId("coach-notes-clients"));
    expect(v.getByTestId("coach-notes-filter-view")).toBeTruthy();
    expect(v.getByText("Show 7 notifications")).toBeTruthy();
    // Every type starts ticked; unticking one keeps the others.
    fireEvent.press(v.getByTestId("coach-filter-type-workouts"));
    expect(v.getByText("Show 2 notifications")).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-filter-type-forms"));
    fireEvent.press(v.getByTestId("coach-filter-type-missed"));
    expect(v.getByText("Show 1 notification")).toBeTruthy();
    // The last ticked type stays ticked.
    fireEvent.press(v.getByTestId("coach-filter-type-check-ins"));
    expect(v.getByText("Show 1 notification")).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-filter-reset"));
    expect(v.getByText("Show 7 notifications")).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-filter-type-workouts"));
    fireEvent.press(v.getByTestId("coach-filter-type-workouts"));
    expect(v.getByText("Show 7 notifications")).toBeTruthy();

    fireEvent.press(v.getByTestId("coach-filter-person-client:c-tom"));
    fireEvent.press(v.getByTestId("coach-filter-person-client:c-sam"));
    expect(v.getByText("Show 4 notifications")).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-filter-person-client:c-sam"));
    fireEvent.press(v.getByTestId("coach-filter-apply"));
    expect(v.getByLabelText("Clients: Tom Reid")).toBeTruthy();
    expect(v.queryByTestId("coach-note-group-client:c-sam")).toBeNull();
    expect(useCoachNotificationsFilter.getState().filter.who).toEqual([
      "client:c-tom",
    ]);

    fireEvent.press(v.getByTestId("coach-notes-filter"));
    fireEvent.press(v.getByTestId("coach-filter-person-client:c-sam"));
    fireEvent.press(v.getByTestId("coach-filter-apply"));
    expect(v.getByLabelText("Clients: 2 clients")).toBeTruthy();

    fireEvent.press(v.getByTestId("coach-notes-filter"));
    fireEvent.press(v.getByTestId("coach-filter-all-clients"));
    fireEvent.press(v.getByTestId("coach-filter-type-workouts"));
    fireEvent.press(v.getByTestId("coach-filter-type-forms"));
    fireEvent.press(v.getByTestId("coach-filter-apply"));
    // Two types picked: no single chip is on.
    expect(
      v.getByTestId("coach-notes-chip-all").props.accessibilityState,
    ).toEqual({ selected: false });

    // Closing the sheet keeps the applied filter and drops the draft.
    fireEvent.press(v.getByTestId("coach-notes-filter"));
    fireEvent.press(v.getByTestId("coach-filter-type-check-ins"));
    fireEvent.press(v.getByTestId("coach-filter-close"));
    expect(v.queryByTestId("coach-notes-filter-view")).toBeNull();
    expect(useCoachNotificationsFilter.getState().filter.types).toEqual([
      "check-ins",
      "missed",
    ]);
  });

  it("C10l is a sheet over the list with square checkboxes (PER-187)", async () => {
    const h = setUp();
    const v = h.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    // C10k: the full-width client field and the round search button; the
    // gear went to Coach You → Settings (PER-216).
    expect(v.getByText("All clients")).toBeTruthy();
    expect(v.getByLabelText("Filter notifications")).toBeTruthy();
    expect(v.queryByLabelText("Notification settings")).toBeNull();
    expect(v.queryByTestId("coach-notes-filter-view")).toBeNull();

    fireEvent.press(v.getByTestId("coach-notes-filter"));
    // The list stays underneath the sheet.
    expect(v.getByTestId("coach-notes-filter-view")).toBeTruthy();
    expect(v.getByTestId("coach-note-group-client:c-sam")).toBeTruthy();
    // Ticked boxes are filled; "All clients" starts ticked, people don't.
    const box = (id: string) =>
      (StyleSheet.flatten(
        v.getByTestId(`coach-filter-${id}-box`).props.style,
      ) ?? {}) as ViewStyle;
    expect(box("type-workouts").backgroundColor).toBe("#A78BFA");
    expect(box("all-clients").backgroundColor).toBe("#A78BFA");
    expect(box("person-client:c-sam").backgroundColor).not.toBe("#A78BFA");
    expect(
      v.getByTestId("coach-filter-person-client:c-sam").props
        .accessibilityState,
    ).toEqual({ checked: false });
    fireEvent.press(v.getByTestId("coach-filter-person-client:c-sam"));
    expect(box("person-client:c-sam").backgroundColor).toBe("#A78BFA");
    expect(box("all-clients").backgroundColor).not.toBe("#A78BFA");
  });

  it("a stale group, event or empty mark-all does nothing", async () => {
    const h = setUp(0);
    h.api.coachFeed = {
      data: events().map((e) => ({ ...e, readAt: at(23, 8) })),
      nextCursor: null,
      unreadCount: 0,
    };
    const v = h.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    const props = v.UNSAFE_getByType(CoachNotificationsPresenter).props;
    // The practice group can't be opened; a gone client or event is ignored.
    props.onOpenGroup("practice");
    props.onOpenGroup("client:gone");
    props.onAction("gone");
    // A finished workout has no action.
    props.onAction("s2");
    // Nothing unread: mark all sends nothing.
    props.onMarkAll();
    await settle();
    expect(mockPush).not.toHaveBeenCalled();
    expect(reads(h)).toEqual([]);
  });

  it("lists five clients in the filter, then +N more", async () => {
    const h = harness();
    const people = Array.from({ length: FILTER_PEOPLE_SHOWN + 2 }, (_, i) => ({
      id: `c${i}`,
      name: `Client ${String.fromCharCode(65 + i)}`,
      avatarUrl: null,
    }));
    h.api.coachFeed = {
      data: people.map((c, i) => coachEvent({ id: `e${i}`, client: c })),
      nextCursor: null,
      unreadCount: people.length,
    };
    const v = h.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    fireEvent.press(v.getByTestId("coach-notes-filter"));
    const sheet = () => within(v.getByTestId("coach-filter-sheet"));
    expect(sheet().getByText("+2 more clients")).toBeTruthy();
    expect(sheet().queryByText("Client G")).toBeNull();
    fireEvent.press(v.getByTestId("coach-filter-more-people"));
    expect(sheet().getByText("Client G")).toBeTruthy();
  });

  it("a remembered client that's left the feed is ignored", async () => {
    useCoachNotificationsFilter
      .getState()
      .setFilter({ types: [], who: ["client:gone"] });
    const h = setUp();
    const v = h.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    expect(v.getByLabelText("Clients: All clients")).toBeTruthy();
    expect(v.getByTestId("coach-note-group-client:c-sam")).toBeTruthy();
  });

  it("empty, offline with a cache, and failed loads", async () => {
    const empty = harness();
    const e = empty.render(<CoachNotificationsContainer />);
    await settle();
    expect(e.getByTestId("coach-notes-empty")).toBeTruthy();

    const off = setUp(3, false);
    off.storage.cacheCoachNotifications(ME, {
      data: [coachEvent({ client: SAM })],
      nextCursor: null,
      unreadCount: 1,
    });
    off.api.shouldFail = true;
    off.api.failError = { kind: "api", code: "not_found", message: "x" };
    const o = off.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    expect(o.getByTestId("coach-notes-notice")).toBeTruthy();
    fireEvent(o.getByTestId("coach-notes"), "touchStart");

    const bad = harness();
    bad.api.shouldFail = true;
    bad.api.failError = { kind: "api", code: "not_found", message: "x" };
    const b = bad.render(<CoachNotificationsContainer />);
    expect(b.getByTestId("coach-notes-loader")).toBeTruthy();
    await settle();
    expect(b.getByText("Couldn't load your notifications.")).toBeTruthy();

    const badOff = harness({ online: false });
    badOff.api.shouldFail = true;
    badOff.api.failError = { kind: "api", code: "not_found", message: "x" };
    const bo = badOff.render(<CoachNotificationsContainer />);
    await settle();
    expect(
      bo.getByText("You're offline. Connect to load your notifications."),
    ).toBeTruthy();
  });
});

describe("removing notifications (PER-242)", () => {
  const removals = (h: ReturnType<typeof harness>) =>
    h.storage
      .getUncompletedMutations()
      .filter((e) => e.entityType === COACH_EVENT_REMOVED_ENTITY)
      .map((e) => JSON.parse(e.payload) as unknown);
  const open = async (h = setUp()) => {
    const v = h.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    return { h, v };
  };
  const hidden = { includeHiddenElements: true };
  /** Press Clear all, and hand back what it asks without answering. */
  const ask = (v: Awaited<ReturnType<typeof open>>["v"]) => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    fireEvent.press(v.getByTestId("coach-notes-clear-all"));
    const [title, , buttons] = alert.mock.calls.at(-1)!;
    alert.mockRestore();
    return { title, buttons: buttons! };
  };

  it("a swiped row goes at once, and stays away on a refresh before it is sent", async () => {
    const { h, v } = await open();
    fireEvent.press(v.getByTestId("coach-note-swipe-s1-remove", hidden));
    await settle();
    expect(v.queryByTestId("coach-note-row-s1")).toBeNull();
    expect(v.getByTestId("coach-note-row-s2")).toBeTruthy();
    expect(removals(h)).toEqual([{ ids: ["s1"] }]);
    await act(async () =>
      v.UNSAFE_getByType(CoachNotificationsPresenter).props.onRefresh(),
    );
    expect(v.queryByTestId("coach-note-row-s1")).toBeNull();
    expect(
      v.UNSAFE_getByType(CoachNotificationsPresenter).props.unreadTotal,
    ).toBe(2);
  });

  it("a screen reader removes a row from its title; the client goes with the last one", async () => {
    const { h, v } = await open();
    fireEvent.press(v.getByTestId("coach-notes-show-quiet"));
    fireEvent(v.getByTestId("coach-note-title-l1"), "accessibilityAction", {
      nativeEvent: { actionName: "remove" },
    });
    await settle();
    expect(removals(h)).toEqual([{ ids: ["l1"] }]);
    expect(v.queryByTestId("coach-note-group-client:c-lena")).toBeNull();
  });

  it("Clear all asks, keeps what arrives meanwhile, and Cancel changes nothing", async () => {
    const { h, v } = await open();
    const { title, buttons } = ask(v);
    expect(title).toBe("Clear all your notifications?");
    expect(buttons.map((b) => b.text)).toEqual(["Cancel", "Clear all"]);
    expect(removals(h)).toEqual([]);
    h.api.coachFeed = {
      data: [coachEvent({ id: "new" }), ...events()],
      nextCursor: null,
      unreadCount: 4,
    };
    await act(async () =>
      v.UNSAFE_getByType(CoachNotificationsPresenter).props.onRefresh(),
    );
    await act(async () => buttons[1]!.onPress!());
    expect(removals(h)).toEqual([
      { ids: ["s1", "s2", "t1", "t2", "l1", "p1", "x1"] },
    ]);
    expect(v.getByTestId("coach-note-row-new")).toBeTruthy();
    expect(v.queryByTestId("coach-note-row-s1")).toBeNull();
  });

  it("Clear all removes only what the filter shows", async () => {
    const { h, v } = await open();
    fireEvent.press(v.getByTestId("coach-notes-chip-workouts"));
    const { title, buttons } = ask(v);
    expect(title).toBe("Clear all notifications that match your filter?");
    await act(async () => buttons[1]!.onPress!());
    expect(removals(h)).toEqual([{ ids: ["s2"] }]);
    // Nothing left for this filter, so nothing to clear.
    expect(v.queryByTestId("coach-notes-clear-all")).toBeNull();
    fireEvent.press(v.getByTestId("coach-notes-chip-all"));
    expect(v.getByTestId("coach-note-row-s1")).toBeTruthy();
  });

  it("fetches the older events that move up when few are left", async () => {
    const h = setUp(5);
    h.api.coachFeed = { ...h.api.coachFeed!, nextCursor: "more" };
    const { v } = await open(h);
    h.api.coachFeed = {
      data: [
        ...events().slice(1),
        coachEvent({ id: "older", occurredAt: at(20, 9) }),
      ],
      nextCursor: null,
      unreadCount: 3,
    };
    fireEvent.press(v.getByTestId("coach-note-swipe-s1-remove", hidden));
    await settle();
    expect(v.getByTestId("coach-note-row-older")).toBeTruthy();
    expect(v.queryByTestId("coach-note-row-s1")).toBeNull();
  });

  it("ignores Clear all with nothing there", async () => {
    const { h, v } = await open(harness());
    v.UNSAFE_getByType(CoachNotificationsPresenter).props.onClearAll();
    expect(removals(h)).toEqual([]);
  });
});

describe("CoachNotificationsContainer in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("the groups, rows and filter follow the language", async () => {
    const h = setUp();
    const v = h.render(<CoachNotificationsContainer now={() => NOW} />);
    await settle();
    fireEvent.press(v.getByLabelText(/^Open Sam Patel/));
    expect(leftAfterGerman(v, ["Weekly check-in"])).toEqual([]);
    // The feed is fetched again in the new language.
    await settle();
    expect(v.getByLabelText(/^Upper B erledigt, neu$/)).toBeTruthy();
    expect(v.getByLabelText("Zurück zu Heute")).toBeTruthy();
    fireEvent.press(v.getByLabelText("Mitteilungen filtern"));
    expect(v.getByText("Arten")).toBeTruthy();
    expect(v.getByText("7 Mitteilungen anzeigen")).toBeTruthy();
  });
});
