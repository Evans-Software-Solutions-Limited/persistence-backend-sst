import { useState } from "react";
import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../__tests__/coachLeftInEnglish";
import { setCurrentLanguage } from "@persistence/i18n";
import { StyleSheet } from "react-native";
import { act, fireEvent, within } from "@testing-library/react-native";
import type { TrainerClient } from "@/domain/models/trainerClient";
import {
  COACH_SESSION_ENTITY,
  queueEditSessionCommand,
} from "@/application/commands/coachCalendar.command";
import { fail } from "@/shared/errors/result";
import {
  at,
  formDue,
  session,
} from "@/domain/services/__tests__/coachCalendarFixtures";
import {
  CoachCalendarContainer,
  sessionRows,
} from "@/ui/containers/CoachCalendarContainer";
import { ME, harness } from "./coachNotificationsKit";
import { holdCall } from "../../../../__tests__/holdCall";
import { SessionSheetPresenter } from "@/ui/presenters/coachCalendar/SessionSheetPresenter";
import { ScheduleSheetContainer } from "@/ui/containers/coachCalendar/ScheduleSheetContainer";

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockShowQueue = jest.fn();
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

/** Wed 28 Oct 2026, 10:00 local. */
const NOW = new Date(2026, 9, 28, 10);
const now = () => NOW;

const roster = [
  { id: "c-sam", name: "Sam Patel", status: "active" },
  { id: "c-tom", name: "Tom Reid", status: "active" },
  { id: "c-x", name: "Old", status: "ended" },
] as unknown as TrainerClient[];

function setUp(online = true) {
  const h = harness({ online });
  h.api.trainerClients = roster;
  h.api.calendarSessions = [
    session(),
    session({
      id: "next",
      kind: "video",
      startsAt: at(28, 12, 30),
      endsAt: at(28, 13, 15),
      durationMin: 45,
      location: null,
      videoUrl: "https://meet.example/x",
      attendees: [
        {
          clientId: "c-sam",
          relationshipId: "r2",
          name: "Sam Patel",
          avatarUrl: null,
          status: "invited",
          remindedAt: null,
        },
      ],
      notes: "Bring bands",
    }),
    session({
      id: "rep",
      seriesId: "S1",
      startsAt: at(28, 17),
      endsAt: at(28, 18),
      workout: { id: "w1", name: "Upper B" },
    }),
    session({
      id: "rep2",
      seriesId: "S1",
      startsAt: at(29, 17),
      endsAt: at(29, 18),
    }),
  ];
  h.api.calendarFormsDue = [
    formDue(),
    formDue({
      requestId: "q2",
      client: { id: "c-tom", name: "Tom Reid", avatarUrl: null },
      late: true,
    }),
  ];
  return h;
}

const settle = () => act(async () => {});

beforeEach(() => {
  mockPush.mockReset();
  mockBack.mockReset();
  mockShowQueue.mockReset();
  mockSync.mockClear();
});

describe("CoachCalendarContainer (C4b)", () => {
  it("reads the week ± 2 weeks and shows the day agenda", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    expect(h.api.getCoachCalendarCalls[0]).toEqual({
      from: new Date(2026, 9, 12).toISOString(),
      to: new Date(2026, 10, 16).toISOString(),
    });
    expect(v.getAllByText("Wed 28 Oct").length).toBeGreaterThan(0);
    // PER-195 (C4b): no week label or arrows; the strip names the week.
    expect(v.queryByTestId("calendar-week-label")).toBeNull();
    expect(v.queryByTestId("calendar-next-week")).toBeNull();
    expect(
      v.getByTestId("calendar-week-strip").props.accessibilityLabel,
    ).toMatch(/26 Oct – 1 Nov/);
    expect(v.getByLabelText("Wed 28 Oct, 3 sessions")).toBeTruthy();
    expect(v.getByText("Done")).toBeTruthy();
    expect(v.getByText("Next")).toBeTruthy();
    expect(v.getAllByText("In person · Studio A · 1 h")).toHaveLength(2);
    expect(v.getByText("Daily check-ins")).toBeTruthy();
    expect(v.getByText("2 clients · 1 late")).toBeTruthy();

    // Forms due open to who owes them; a client opens their Check-ins.
    fireEvent.press(v.getByTestId("calendar-forms-forms|2026-10-28|f1"));
    fireEvent.press(v.getByTestId("calendar-forms-client-c-tom"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]",
      params: { id: "c-tom", tab: "check-ins" },
    });
    expect(v.getByText("Late")).toBeTruthy();
    fireEvent.press(v.getByTestId("calendar-forms-forms|2026-10-28|f1"));
    expect(v.queryByTestId("calendar-forms-client-c-tom")).toBeNull();

    // PER-195 (C4b): Queue | Calendar tabs, not a back link.
    expect(v.queryByTestId("calendar-back")).toBeNull();
    fireEvent.press(v.getByTestId("today-tabs-queue"));
    expect(mockShowQueue).toHaveBeenCalledTimes(1);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("opens on the session a queue row asked for", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer
        now={now}
        onShowQueue={mockShowQueue}
        openSessionId="next"
      />,
    );
    await settle();
    expect(v.getByText("Bring bands")).toBeTruthy();
    v.unmount();
    // No session asked for: just the day.
    const plain = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    expect(plain.queryByText("Bring bands")).toBeNull();
  });

  it("moves between days and weeks, reading again past the cache", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-day-2026-10-30"));
    expect(v.getByTestId("calendar-empty")).toBeTruthy();
    // Retest (11 Dec): the title had no colour (near-black on the dark card).
    expect(
      StyleSheet.flatten(v.getByTestId("calendar-empty-title").props.style)
        .color,
    ).toBeDefined();
    expect(
      v.getByText("Tap + to schedule a session on Fri 30 Oct."),
    ).toBeTruthy();
    // PER-195: a swipe left on the strip is next week.
    const strip = () => v.getByTestId("calendar-week-strip");
    const swipe = (dx: number, dy = 0) => {
      fireEvent(strip(), "touchStart", {
        nativeEvent: { pageX: 200, pageY: 100 },
      });
      fireEvent(strip(), "touchEnd", {
        nativeEvent: { pageX: 200 + dx, pageY: 100 + dy },
      });
    };
    swipe(-80);
    await settle();
    expect(h.api.getCoachCalendarCalls).toHaveLength(1);
    expect(v.getByLabelText("Fri 6 Nov, 0 sessions")).toBeTruthy();
    // VoiceOver's Next week action does the same.
    fireEvent(strip(), "accessibilityAction", {
      nativeEvent: { actionName: "nextWeek" },
    });
    await settle();
    expect(h.api.getCoachCalendarCalls).toHaveLength(2);
    expect(h.api.getCoachCalendarCalls[1]!.from).toBe(
      new Date(2026, 9, 26).toISOString(),
    );
    // A tap, a mostly-down drag or a cancelled touch doesn't turn the week.
    swipe(5);
    swipe(60, 120);
    fireEvent(strip(), "touchStart", { nativeEvent: { pageX: 0, pageY: 0 } });
    fireEvent(strip(), "touchCancel");
    fireEvent(strip(), "touchEnd", { nativeEvent: { pageX: -300, pageY: 0 } });
    fireEvent(strip(), "accessibilityAction", {
      nativeEvent: { actionName: "activate" },
    });
    expect(v.getByLabelText("Fri 13 Nov, 0 sessions")).toBeTruthy();
    fireEvent(strip(), "accessibilityAction", {
      nativeEvent: { actionName: "previousWeek" },
    });
    swipe(90);
    await settle();
    expect(v.getByLabelText("Fri 30 Oct, 0 sessions")).toBeTruthy();
    swipe(-90);
    // Tapping Calendar again comes back to today.
    fireEvent.press(v.getByTestId("today-tabs-calendar"));
    expect(v.getByText("Daily check-ins")).toBeTruthy();
    expect(mockShowQueue).not.toHaveBeenCalled();
    fireEvent(v.getByTestId("calendar-scroll"), "refresh");
    await settle();
    expect(h.api.getCoachCalendarCalls.length).toBeGreaterThan(2);
  });

  it("opens a session and cancels it", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-row-next"));
    expect(v.getByTestId("session-sheet")).toBeTruthy();
    expect(v.getByTestId("session-attendee-c-sam")).toBeTruthy();
    expect(v.getByText("https://meet.example/x")).toBeTruthy();
    expect(v.getByText("Bring bands")).toBeTruthy();
    expect(v.getByText("Invited")).toBeTruthy();
    fireEvent.press(v.getByTestId("session-cancel"));
    fireEvent.press(v.getByTestId("session-keep"));
    fireEvent.press(v.getByTestId("session-cancel"));
    await act(async () => {
      fireEvent.press(v.getByTestId("session-cancel-confirm"));
    });
    expect(h.api.cancelCoachSessionCalls).toEqual([
      { id: "next", scope: "this" },
    ]);
    expect(v.getByText("Session cancelled.")).toBeTruthy();
    fireEvent.press(v.getByTestId("calendar-toast-dismiss"));
    expect(v.queryByTestId("calendar-toast")).toBeNull();
    expect(v.getByText("Cancelled")).toBeTruthy();
  });

  it("another session opened while one is cancelling stays open", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-row-next"));
    fireEvent.press(v.getByTestId("session-cancel"));
    const held = holdCall(h.api, "cancelCoachSession");
    fireEvent.press(v.getByTestId("session-cancel-confirm"));
    await settle();
    expect(held.calls).toHaveLength(1);
    act(() => void v.UNSAFE_getByType(SessionSheetPresenter).props.onClose());
    fireEvent.press(v.getByTestId("calendar-row-rep"));
    await held.release();
    expect(v.getByTestId("session-sheet")).toBeTruthy();
    expect(v.getByText("Session cancelled.")).toBeTruthy();
  });

  it("a session opened to edit while another booking saves stays open", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-row-next"));
    fireEvent.press(v.getByTestId("session-edit"));
    fireEvent.changeText(v.getByTestId("schedule-video"), "https://x.example");
    const held = holdCall(h.api, "updateCoachSession");
    fireEvent.press(v.getByTestId("schedule-submit"));
    await settle();
    expect(held.calls).toHaveLength(1);
    act(() => void v.UNSAFE_getByType(ScheduleSheetContainer).props.onClose());
    fireEvent.press(v.getByTestId("calendar-row-rep"));
    fireEvent.press(v.getByTestId("session-edit"));
    await held.release();
    expect(v.getByTestId("schedule-submit")).toBeTruthy();
  });

  it("cancels this and later on a repeating session, and says when it fails", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-row-rep"));
    // PER-195: the series' weekdays, as C4c writes them.
    expect(v.getByText("Weekly · Wed and Thu")).toBeTruthy();
    expect(v.getByText("Upper B")).toBeTruthy();
    fireEvent.press(v.getByTestId("session-cancel"));
    h.api.cancelCoachSessionResults.push(
      fail({ kind: "api", code: "server", message: "boom", status: 500 }),
    );
    await act(async () => {
      fireEvent.press(v.getByTestId("session-cancel-series"));
    });
    expect(
      v.getByText("We couldn't cancel this session. Try again."),
    ).toBeTruthy();
    h.api.cancelCoachSessionResults.push(
      fail({ kind: "api", code: "not_found", message: "gone", status: 404 }),
    );
    await act(async () => {
      fireEvent.press(v.getByTestId("session-cancel-this"));
    });
    expect(v.getByText("This session no longer exists.")).toBeTruthy();
    await act(async () => {
      fireEvent.press(v.getByTestId("session-cancel-series"));
    });
    expect(h.api.cancelCoachSessionCalls.at(-1)).toEqual({
      id: "rep",
      scope: "series",
    });
  });

  it("shows a finished session without Edit or Cancel", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-row-s1"));
    expect(v.queryByTestId("session-edit")).toBeNull();
    expect(v.getByText("Accepted")).toBeTruthy();
    expect(v.getByText("2 h before")).toBeTruthy();
  });

  it("edits a session, sending only what changed", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-row-next"));
    fireEvent.press(v.getByTestId("session-edit"));
    expect(v.getByText("Edit session")).toBeTruthy();
    expect(v.getByText("Sam gets")).toBeTruthy();
    fireEvent.press(v.getByTestId("schedule-length"));
    fireEvent.press(v.getByTestId("schedule-length-options-60"));
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.updateCoachSessionCalls).toEqual([
      {
        id: "next",
        patch: { expectedRevision: 1, durationMin: 60 },
        scope: "this",
      },
    ]);
    expect(v.getByText("Session updated")).toBeTruthy();
  });

  it("an edit with no change just closes; a repeating one asks for scope", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-row-rep"));
    fireEvent.press(v.getByTestId("session-edit"));
    expect(v.getByTestId("schedule-scope")).toBeTruthy();
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.updateCoachSessionCalls).toHaveLength(0);
    expect(v.queryByTestId("schedule-sheet")).toBeNull();

    fireEvent.press(v.getByTestId("calendar-row-rep"));
    fireEvent.press(v.getByTestId("session-edit"));
    fireEvent.press(v.getByTestId("schedule-scope-series"));
    fireEvent.changeText(v.getByTestId("schedule-where"), "Studio B");
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.updateCoachSessionCalls[0]).toMatchObject({
      id: "rep",
      scope: "series",
      patch: { location: "Studio B" },
    });
    expect(v.getByText("2 sessions updated")).toBeTruthy();
  });

  it("a 409 on edit shows the latest copy and says so", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-row-next"));
    fireEvent.press(v.getByTestId("session-edit"));
    h.api.updateCoachSessionResults.push(
      fail({
        kind: "api",
        code: "unknown",
        message: "conflict",
        status: 409,
        serverCode: "revision_conflict",
        current: session({ id: "next", startsAt: at(28, 12, 30), revision: 5 }),
      }),
    );
    fireEvent.changeText(v.getByTestId("schedule-video"), "https://x.example");
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(v.getByText(/This session changed on another device/)).toBeTruthy();
    expect(
      h.storage
        .getCachedCoachCalendar(ME)!
        .sessions.find((s) => s.id === "next")!.revision,
    ).toBe(5);
  });

  it("schedules from the calendar with a client picker", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-schedule"));
    await settle();
    expect(v.getAllByText("Schedule").length).toBeGreaterThan(0);
    expect(v.queryByTestId("schedule-who-c-x")).toBeNull();
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(v.getByText("Pick who this session is with.")).toBeTruthy();
    fireEvent.press(v.getByTestId("schedule-who-c-sam"));
    fireEvent.press(v.getByTestId("schedule-who-c-tom"));
    expect(v.getByText("Clients get")).toBeTruthy();
    fireEvent.press(v.getByTestId("schedule-who-c-tom"));
    expect(v.getByText("Sam gets")).toBeTruthy();
    fireEvent.changeText(v.getByTestId("schedule-where"), "Studio B");
    fireEvent.press(v.getByTestId("schedule-repeat"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-mode-weekly"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-weeks-4"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-done"));
    expect(v.getByText("Weekly · Wed")).toBeTruthy();
    fireEvent.press(v.getByTestId("schedule-reminder"));
    fireEvent.press(v.getByTestId("schedule-reminder-options-1440"));
    fireEvent.press(v.getByTestId("schedule-workout"));
    fireEvent.press(v.getByTestId("schedule-workout-options-none"));
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    const call = h.api.createCoachSessionCalls[0]!;
    expect(call.input).toMatchObject({
      kind: "in_person",
      startsAt: new Date(2026, 9, 28, 11).toISOString(),
      location: "Studio B",
      clientIds: ["c-sam"],
      reminderMinutes: 1440,
      repeat: { frequency: "weekly", count: 4 },
    });
    expect(call.key).toMatch(/^ses-/);
    expect(v.getByText("4 sessions scheduled")).toBeTruthy();
  });

  it("books your own training and a video call", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-schedule"));
    fireEvent.press(v.getByTestId("schedule-who-c-sam"));
    fireEvent.press(v.getByTestId("schedule-kind-own_training"));
    expect(v.queryByTestId("schedule-who")).toBeNull();
    expect(v.queryByTestId("schedule-reminder")).toBeNull();
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.createCoachSessionCalls[0]!.input).toMatchObject({
      kind: "own_training",
      clientIds: [],
      reminderMinutes: null,
    });
    expect(v.getByText("Session scheduled")).toBeTruthy();

    fireEvent.press(v.getByTestId("calendar-schedule"));
    fireEvent.press(v.getByTestId("schedule-kind-video"));
    fireEvent.press(v.getByTestId("schedule-who-c-tom"));
    fireEvent.changeText(v.getByTestId("schedule-video"), "http://nope");
    fireEvent.press(v.getByTestId("schedule-time"));
    fireEvent.press(v.getByTestId("schedule-time-options-09:00"));
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(v.getByText("Use an https:// link.")).toBeTruthy();
    expect(v.getByText("Pick a time that hasn't passed.")).toBeTruthy();
    fireEvent.press(v.getByTestId("schedule-kind-check_in_call"));
    expect(v.queryByTestId("schedule-video")).toBeNull();
  });

  it("puts the server's 422 and 404 on fields, other refusals in words", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-schedule"));
    fireEvent.press(v.getByTestId("schedule-who-c-sam"));
    fireEvent.press(v.getByTestId("schedule-kind-video"));
    fireEvent.changeText(v.getByTestId("schedule-video"), "https://ok");
    h.api.createCoachSessionResults.push(
      fail({
        kind: "api",
        code: "unknown",
        message: "videoUrl must be an https link",
        status: 422,
        serverCode: "invalid_session",
        body: {
          code: "invalid_session",
          message: "videoUrl must be an https link",
        },
      }),
      fail({
        kind: "api",
        code: "not_found",
        message: "x",
        status: 404,
        serverCode: "workout_not_found",
        body: { code: "workout_not_found" },
      }),
      fail({
        kind: "api",
        code: "unknown",
        message: "x",
        status: 403,
        serverCode: "not_your_client",
        body: { code: "not_your_client" },
      }),
      fail({
        kind: "api",
        code: "server",
        message: "x",
        status: 500,
        body: null,
      }),
    );
    for (let i = 0; i < 4; i += 1) {
      await act(async () => {
        fireEvent.press(v.getByTestId("schedule-submit"));
      });
      if (i === 0) {
        expect(v.getByTestId("schedule-video-error")).toBeTruthy();
        fireEvent.press(v.getByTestId("schedule-kind-in_person"));
      }
      if (i === 1) {
        expect(
          v.getByText("That workout isn't in your library any more."),
        ).toBeTruthy();
      }
    }
    expect(
      v.getByText("We couldn't save this session. Try again."),
    ).toBeTruthy();
    fireEvent.press(v.getByTestId("schedule-date"));
    fireEvent.press(v.getByTestId("schedule-date-modal-day-2026-10-30"));
    expect(v.getByText("Fri 30 Oct")).toBeTruthy();
  });

  it("offline: books on the phone, then a waiting booking can only be dropped", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    await act(async () => h.netInfo.setConnected(false));
    expect(
      v.getByText("You're offline. This is the calendar as last loaded."),
    ).toBeTruthy();
    fireEvent.press(v.getByTestId("calendar-schedule"));
    await settle();
    expect(v.getByTestId("schedule-offline")).toBeTruthy();
    fireEvent.press(v.getByTestId("schedule-who-c-tom"));
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.createCoachSessionCalls).toHaveLength(0);
    expect(
      v.getByText("Scheduled on this phone. It sends when you're back online."),
    ).toBeTruthy();
    const local = h.storage
      .getCachedCoachCalendar(ME)!
      .sessions.find((s) => s.id.startsWith("local-"))!;
    expect(v.getByText(/Waiting to send/)).toBeTruthy();
    fireEvent.press(v.getByTestId(`calendar-row-${local.id}`));
    expect(v.getByTestId("session-waiting")).toBeTruthy();
    expect(v.queryByTestId("session-edit")).toBeNull();
    fireEvent.press(v.getByTestId("session-cancel"));
    await act(async () => {
      fireEvent.press(v.getByTestId("session-cancel-confirm"));
    });
    expect(v.getByText("Booking removed.")).toBeTruthy();
    expect(
      h.storage
        .getUncompletedMutations()
        .filter((e) => e.entityType === COACH_SESSION_ENTITY),
    ).toHaveLength(0);
  });

  it("offline: edits and cancels are queued", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    await act(async () => h.netInfo.setConnected(false));
    fireEvent.press(v.getByTestId("calendar-row-next"));
    fireEvent.press(v.getByTestId("session-edit"));
    await settle();
    fireEvent.changeText(
      v.getByTestId("schedule-video"),
      "https://off.example",
    );
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(
      v.getByText("Saved on this phone. It sends when you're back online."),
    ).toBeTruthy();
    fireEvent.press(v.getByTestId("calendar-row-next"));
    fireEvent.press(v.getByTestId("session-cancel"));
    await act(async () => {
      fireEvent.press(v.getByTestId("session-cancel-confirm"));
    });
    expect(
      v.getByText("Cancelled on this phone. It sends when you're back online."),
    ).toBeTruthy();
    const queued = h.storage
      .getUncompletedMutations()
      .filter((e) => e.entityType === COACH_SESSION_ENTITY);
    expect(queued.map((e) => e.method)).toEqual(["DELETE"]);
  });

  it("a booking being sent can't change yet", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    await act(async () => h.netInfo.setConnected(false));
    fireEvent.press(v.getByTestId("calendar-schedule"));
    await settle();
    fireEvent.press(v.getByTestId("schedule-who-c-tom"));
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    const [create] = h.storage.getUncompletedMutations();
    h.storage.markMutationInFlight(create!.id);
    h.storage.markMutationDispatched(create!.id);
    const local = h.storage
      .getCachedCoachCalendar(ME)!
      .sessions.find((s) => s.id.startsWith("local-"))!;
    fireEvent.press(v.getByTestId(`calendar-row-${local.id}`));
    expect(v.getByTestId("session-sending")).toBeTruthy();
    expect(v.queryByTestId("session-cancel")).toBeNull();
    fireEvent.press(v.getByTestId("session-sheet"));
  });

  it("says when the week can't load, online and offline", async () => {
    const h = setUp();
    h.api.getCoachCalendarResults.push(
      fail({ kind: "api", code: "server", message: "x" }),
      fail({ kind: "api", code: "server", message: "x" }),
      fail({ kind: "api", code: "server", message: "x" }),
    );
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 6000));
    });
    expect(v.getByText("Couldn't load the calendar.")).toBeTruthy();
    await act(async () => h.netInfo.setConnected(false));
    expect(
      v.getByText("You're offline. Connect to load this week."),
    ).toBeTruthy();
  }, 20_000);

  it("says once that a session changed on another device", async () => {
    const h = setUp();
    h.storage.cacheCoachCalendar(ME, {
      from: new Date(2026, 9, 12).toISOString(),
      to: new Date(2026, 10, 16).toISOString(),
      sessions: [session()],
      formsDue: [],
      asOf: at(27, 1),
      conflict: true,
    });
    h.api.getCoachCalendarResults.push(new Promise(() => {}) as never);
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    expect(v.getByTestId("calendar-conflict")).toBeTruthy();
    fireEvent.press(v.getByTestId("calendar-conflict-dismiss"));
    expect(v.queryByTestId("calendar-conflict")).toBeNull();
  });

  it("online: an edit or cancel of a session with a queued write queues behind it", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    const next = h.storage
      .getCachedCoachCalendar(ME)!
      .sessions.find((s) => s.id === "next")!;
    // An offline edit still waiting (in backoff, or before the drain runs).
    queueEditSessionCommand(
      { storage: h.storage, userId: ME },
      next,
      { notes: "queued note" },
      "this",
      null,
    );
    fireEvent.press(v.getByTestId("calendar-row-next"));
    fireEvent.press(v.getByTestId("session-edit"));
    fireEvent.press(v.getByTestId("schedule-length"));
    fireEvent.press(v.getByTestId("schedule-length-options-60"));
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.updateCoachSessionCalls).toHaveLength(0);
    const queued = () =>
      h.storage
        .getUncompletedMutations()
        .filter((e) => e.entityType === COACH_SESSION_ENTITY);
    expect(queued()).toHaveLength(1);
    expect(JSON.parse(queued()[0]!.payload)).toEqual({
      notes: "queued note",
      durationMin: 60,
      expectedRevision: 1,
    });

    fireEvent.press(v.getByTestId("calendar-row-next"));
    fireEvent.press(v.getByTestId("session-cancel"));
    await act(async () => {
      fireEvent.press(v.getByTestId("session-cancel-confirm"));
    });
    expect(h.api.cancelCoachSessionCalls).toHaveLength(0);
    expect(queued().map((e) => e.method)).toEqual(["DELETE"]);
  });

  it("online: an edit that gets no answer is queued as maybe sent", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    h.api.updateCoachSessionResults.push(
      fail({ kind: "api", code: "timeout", message: "slow" }),
    );
    fireEvent.press(v.getByTestId("calendar-row-next"));
    fireEvent.press(v.getByTestId("session-edit"));
    fireEvent.changeText(
      v.getByTestId("schedule-video"),
      "https://first.example",
    );
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.updateCoachSessionCalls).toHaveLength(1);
    const [row] = h.storage
      .getUncompletedMutations()
      .filter((e) => e.entityType === COACH_SESSION_ENTITY);
    expect(row!.dispatchCount).toBe(1);
    expect(JSON.parse(row!.payload)).toEqual({
      videoUrl: "https://first.example",
      expectedRevision: 1,
    });
  });

  it("repeats on several weekdays, up to 26 sessions (PER-195)", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-schedule"));
    fireEvent.press(v.getByTestId("schedule-who-c-sam"));
    expect(v.getByText("Doesn't repeat")).toBeTruthy();
    fireEvent.press(v.getByTestId("schedule-repeat"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-mode-weekly"));
    // Wednesday is the date's own day: always on.
    expect(
      v.getByTestId("schedule-repeat-options-day-3").props.accessibilityState,
    ).toMatchObject({ checked: true, disabled: true });
    fireEvent.press(v.getByTestId("schedule-repeat-options-day-5"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-weeks-4"));
    expect(v.getByText("Weekly · Wed and Fri")).toBeTruthy();
    // Every day: 7 a week leaves 2 weeks (14 sessions) under 26.
    for (const d of [1, 2, 4, 6, 7]) {
      fireEvent.press(v.getByTestId(`schedule-repeat-options-day-${d}`));
    }
    expect(v.queryByTestId("schedule-repeat-options-weeks-4")).toBeNull();
    expect(
      v.getByTestId("schedule-repeat-options-weeks-2").props.accessibilityState,
    ).toMatchObject({ selected: true });
    for (const d of [1, 2, 4, 6, 7]) {
      fireEvent.press(v.getByTestId(`schedule-repeat-options-day-${d}`));
    }
    fireEvent.press(v.getByTestId("schedule-repeat-options-weeks-4"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-backdrop"));
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.createCoachSessionCalls[0]!.input.repeat).toEqual({
      frequency: "weekly",
      count: 8,
      weekdays: [3, 5],
      // The phone's zone, so the server reads Wed and Fri as the coach does.
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    expect(v.getByText("8 sessions scheduled")).toBeTruthy();
  });

  it("offers the client's programme first, on their Next (PER-195)", async () => {
    const h = setUp();
    h.api.workouts = [
      { id: "w-lib", name: "Mobility", createdBy: "test-user" },
      { id: "w-up", name: "Upper B", createdBy: "test-user" },
    ] as never;
    h.api.clientActiveProgrammes["c-sam"] = {
      assignmentId: "a1",
      programId: "p1",
      name: "Lean bulk",
      week: 6,
      totalWeeks: 12,
      endDate: null,
      startDate: "2026-09-21",
      scheduleMode: "sequence",
    };
    h.api.programDetail = {
      id: "p1",
      name: "Lean bulk",
      workouts: [
        { id: "e2", workoutId: "w-up", position: 1, name: "Upper B" },
        { id: "e1", workoutId: "w-lo", position: 0, name: "Lower A" },
        { id: "e3", workoutId: "w-up", position: 2, name: "Upper B" },
      ],
      assignments: [
        {
          id: "a1",
          clientId: "c-sam",
          next: {
            workoutId: "w-up",
            workoutName: "Upper B",
            number: 2,
            of: 48,
          },
        },
      ],
    } as never;
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-schedule"));
    expect(v.getByTestId("schedule-workout").props.accessibilityLabel).toBe(
      "Workout: None",
    );
    fireEvent.press(v.getByTestId("schedule-who-c-sam"));
    await settle();
    expect(h.api.getClientActiveProgrammeCalls).toContain("c-sam");
    // C4c: "Upper B · from Lean bulk", no dates.
    expect(v.getByText("Upper B · from Lean bulk")).toBeTruthy();
    fireEvent.press(v.getByTestId("schedule-workout"));
    const labels = within(v.getByTestId("schedule-workout-options-list"))
      .getAllByRole("radio")
      .map((n) => n.props.accessibilityLabel as string);
    expect(labels).toEqual([
      "None",
      "Lower A · from Lean bulk",
      "Upper B · from Lean bulk",
      "Mobility",
    ]);
    fireEvent.press(v.getByTestId("schedule-workout-options-w-lo"));
    expect(v.getByText("Lower A · from Lean bulk")).toBeTruthy();
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.createCoachSessionCalls[0]!.input.workoutId).toBe("w-lo");
  });

  /** Sam on Lean bulk (Next: Upper B); Tom has no programme. */
  function samOnLeanBulk() {
    const h = setUp();
    h.api.workouts = [
      { id: "w-lib", name: "Mobility", createdBy: "test-user" },
    ] as never;
    h.api.clientActiveProgrammes["c-sam"] = {
      assignmentId: "a1",
      programId: "p1",
      name: "Lean bulk",
      week: 6,
      totalWeeks: 12,
      endDate: null,
      startDate: "2026-09-21",
      scheduleMode: "sequence",
    };
    h.api.programDetail = {
      id: "p1",
      name: "Lean bulk",
      workouts: [
        { id: "e1", workoutId: "w-lo", position: 0, name: "Lower A" },
        { id: "e2", workoutId: "w-up", position: 1, name: "Upper B" },
      ],
      assignments: [
        {
          id: "a1",
          clientId: "c-sam",
          next: {
            workoutId: "w-up",
            workoutName: "Upper B",
            number: 2,
            of: 48,
          },
        },
      ],
    } as never;
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    return { h, v };
  }

  it("drops Sam's Next when another client joins (PER-195)", async () => {
    const { h, v } = samOnLeanBulk();
    await settle();
    fireEvent.press(v.getByTestId("calendar-schedule"));
    fireEvent.press(v.getByTestId("schedule-who-c-sam"));
    await settle();
    expect(v.getByText("Upper B · from Lean bulk")).toBeTruthy();
    // Tom alone (no programme): no workout.
    fireEvent.press(v.getByTestId("schedule-who-c-sam"));
    fireEvent.press(v.getByTestId("schedule-who-c-tom"));
    await settle();
    expect(v.getByTestId("schedule-workout").props.accessibilityLabel).toBe(
      "Workout: None",
    );
    // Sam alone again: back on Sam's Next.
    fireEvent.press(v.getByTestId("schedule-who-c-tom"));
    fireEvent.press(v.getByTestId("schedule-who-c-sam"));
    await settle();
    expect(v.getByText("Upper B · from Lean bulk")).toBeTruthy();
    // Tom joins: Sam's Next isn't Tom's, so neither is booked onto it.
    fireEvent.press(v.getByTestId("schedule-who-c-tom"));
    await settle();
    expect(v.getByTestId("schedule-workout").props.accessibilityLabel).toBe(
      "Workout: None",
    );
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.createCoachSessionCalls[0]!.input).toMatchObject({
      workoutId: null,
      clientIds: ["c-sam", "c-tom"],
    });
  });

  it("keeps, and still lists, a workout the coach picked by hand (PER-195)", async () => {
    const { h, v } = samOnLeanBulk();
    await settle();
    fireEvent.press(v.getByTestId("calendar-schedule"));
    fireEvent.press(v.getByTestId("schedule-who-c-sam"));
    await settle();
    fireEvent.press(v.getByTestId("schedule-workout"));
    fireEvent.press(v.getByTestId("schedule-workout-options-w-lo"));
    fireEvent.press(v.getByTestId("schedule-who-c-tom"));
    await settle();
    expect(v.getByText("Lower A · from Lean bulk")).toBeTruthy();
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.createCoachSessionCalls[0]!.input).toMatchObject({
      workoutId: "w-lo",
      clientIds: ["c-sam", "c-tom"],
    });
  });

  it("keeps None when the coach chose it, whoever is booked (PER-195)", async () => {
    const { h, v } = samOnLeanBulk();
    await settle();
    fireEvent.press(v.getByTestId("calendar-schedule"));
    fireEvent.press(v.getByTestId("schedule-who-c-sam"));
    await settle();
    fireEvent.press(v.getByTestId("schedule-workout"));
    fireEvent.press(v.getByTestId("schedule-workout-options-none"));
    fireEvent.press(v.getByTestId("schedule-who-c-sam"));
    fireEvent.press(v.getByTestId("schedule-who-c-sam"));
    await settle();
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.createCoachSessionCalls[0]!.input.workoutId).toBeNull();
  });
});

describe("sessionRows", () => {
  it("names a series' days, and leaves the reminder off your own training", () => {
    const own = session({
      kind: "own_training",
      seriesId: "S9",
      reminderMinutes: null,
      attendees: [],
    });
    const rows = sessionRows(own);
    expect(rows.find((r) => r.label === "Repeats")?.value).toBe("Weekly · Wed");
    expect(rows.some((r) => r.label === "Reminder")).toBe(false);
    const quiet = sessionRows(session({ reminderMinutes: null }));
    expect(quiet.find((r) => r.label === "Reminder")?.value).toBe("None");
    expect(quiet.some((r) => r.label === "Repeats")).toBe(false);
  });
});

describe("CoachCalendarContainer in German (PER-246)", () => {
  afterEach(backToEnglish);
  const typed = ["Bring bands"];

  it("the week, an open session and its cancel follow the language", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    fireEvent.press(v.getByTestId("calendar-forms-forms|2026-10-28|f1"));
    expect(leftAfterGerman(v, typed)).toEqual([]);
    expect(v.getByLabelText("Mi, 28. Okt., 3 Einheiten")).toBeTruthy();
    expect(v.getByText("2 Kunden · 1 verspätet")).toBeTruthy();
    expect(
      v.getByLabelText("Tom Reid, verspätet: Check-ins öffnen"),
    ).toBeTruthy();
    backToEnglish();
    fireEvent.press(v.getByTestId("calendar-row-rep"));
    fireEvent.press(v.getByTestId("session-cancel"));
    h.api.cancelCoachSessionResults.push(
      fail({ kind: "api", code: "server", message: "boom", status: 500 }),
    );
    await act(async () => {
      fireEvent.press(v.getByTestId("session-cancel-series"));
    });
    // The error on screen follows too, not only the next one.
    expect(leftAfterGerman(v, typed)).toEqual([]);
    expect(v.getByText(/^Wir konnten diese Einheit nicht/)).toBeTruthy();
    expect(v.getByText("Diese und spätere absagen")).toBeTruthy();
    expect(v.getByText("Wöchentlich · Mi und Do")).toBeTruthy();
    backToEnglish();
    await act(async () => {
      fireEvent.press(v.getByTestId("session-cancel-this"));
    });
    expect(v.getByText("Session cancelled.")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(v.getByText("Einheit abgesagt.")).toBeTruthy();
  });

  it("offline, and a day with nothing booked", async () => {
    const h = setUp();
    const v = h.render(
      <CoachCalendarContainer now={now} onShowQueue={mockShowQueue} />,
    );
    await settle();
    await act(async () => h.netInfo.setConnected(false));
    fireEvent.press(v.getByTestId("calendar-day-2026-10-30"));
    expect(leftAfterGerman(v)).toEqual([]);
    expect(
      v.getByText("Du bist offline. Das ist der zuletzt geladene Kalender."),
    ).toBeTruthy();
    expect(v.getByText("Nichts gebucht")).toBeTruthy();
  });
});

describe("CoachCalendarContainer on a day asked for (PER-266)", () => {
  it("opens on it, and follows a later request", async () => {
    const h = harness({ online: true });
    h.api.calendarSessions = [];
    let ask = (_key: string) => {};
    function Linked() {
      const [openDay, setOpenDay] = useState({ key: "2026-10-30" });
      ask = (key) => setOpenDay({ key });
      return (
        <CoachCalendarContainer
          onShowQueue={() => {}}
          openDay={openDay}
          now={now}
        />
      );
    }
    const v = h.render(<Linked />);
    await act(async () => {});
    expect(v.getByTestId("calendar-day-2026-10-30")).toBeTruthy();
    expect(
      v.getByTestId("calendar-day-2026-10-30").props.accessibilityState,
    ).toMatchObject({ selected: true });
    await act(async () => ask("2026-11-04"));
    expect(
      v.getByTestId("calendar-day-2026-11-04").props.accessibilityState,
    ).toMatchObject({ selected: true });
  });
});
