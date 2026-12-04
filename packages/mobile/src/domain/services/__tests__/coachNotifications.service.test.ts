import type {
  CoachEvent,
  CoachFeedPage,
  CoachScheduleSession,
  CoachTodayItem,
  CoachTodayPayload,
} from "@/domain/models/coachNotifications";
import {
  CHANNEL_LABELS,
  NO_FEED_FILTER,
  calendarDate,
  channelOptions,
  settingsRows,
  dayTime,
  describeEvent,
  describeToday,
  feedPeople,
  filterFeed,
  filterToday,
  groupByClient,
  groupSummary,
  initialsOfName,
  isFiltered,
  markAllTarget,
  moreSummary,
  nextSession,
  quietSummary,
  sessionKindLabel,
  shortDate,
  shortTime,
  stripCells,
  todayBadge,
  todayFilterCounts,
  unreadByType,
  whoOf,
  whoTarget,
  withRead,
  withoutItems,
} from "../coachNotifications.service";

// Wed 25 Nov 2026, 14:00 local.
const NOW = new Date(2026, 10, 25, 14, 0);
const at = (d: number, h: number, m = 0) =>
  new Date(2026, 10, d, h, m).toISOString();

const SAM = { id: "c-sam", name: "Sam Patel", avatarUrl: null };

function event(over: Partial<CoachEvent> = {}): CoachEvent {
  return {
    id: "e1",
    kind: "check_in_completed",
    client: SAM,
    relationshipId: "rel-1",
    entityType: null,
    entityId: null,
    payload: {},
    occurredAt: at(25, 9),
    readAt: null,
    actionedAt: null,
    actionable: true,
    ...over,
  };
}

function item(over: Partial<CoachTodayItem> = {}): CoachTodayItem {
  return {
    eventId: "e1",
    kind: "check_in_completed",
    client: SAM,
    facts: {},
    action: "review_response",
    occurredAt: at(25, 9),
    readAt: null,
    ...over,
  };
}

describe("time and text", () => {
  it("shortTime covers now, minutes, hours, clock, yesterday, weekday, date", () => {
    expect(shortTime(NOW.toISOString(), NOW)).toBe("now");
    expect(shortTime(at(25, 13, 55), NOW)).toBe("5m");
    expect(shortTime(at(25, 12), NOW)).toBe("2h");
    expect(shortTime(at(25, 7, 5), NOW)).toBe("07:05");
    expect(shortTime(at(24, 9), NOW)).toBe("Yest.");
    expect(shortTime(at(22, 9), NOW)).toBe("Sun");
    expect(shortTime(at(3, 9), NOW)).toBe("3 Nov");
    expect(shortTime("nope", NOW)).toBe("");
  });

  it("dayTime covers today, this week and older", () => {
    expect(dayTime(at(25, 8, 12), NOW)).toBe("Today 08:12");
    expect(dayTime(at(22, 10, 14), NOW)).toBe("Sun 10:14");
    expect(dayTime(at(3, 9), NOW)).toBe("3 Nov");
    expect(dayTime("nope", NOW)).toBe("");
  });

  it("shortDate, initials and calendar dates", () => {
    expect(shortDate(NOW)).toBe("Wed 25 Nov");
    expect(initialsOfName("Sam  Patel")).toBe("SP");
    expect(initialsOfName("cher")).toBe("C");
    expect(initialsOfName("  ")).toBe("?");
    expect(calendarDate("2026-11-30").getDate()).toBe(30);
    expect(calendarDate("2026-11-30T10:00:00.000Z").getTime()).toBe(
      Date.parse("2026-11-30T10:00:00.000Z"),
    );
    expect(sessionKindLabel("video")).toBe("Video call");
    expect(sessionKindLabel("odd")).toBe("Session");
  });
});

describe("who an event is about", () => {
  it("a client, an invited profile, or the practice", () => {
    const client = whoOf(SAM, {});
    expect(client).toMatchObject({ key: "client:c-sam", initials: "SP" });
    expect(whoTarget(client)).toEqual({ screen: "client", clientId: "c-sam" });
    expect(whoOf({ ...SAM, name: null }, {}).name).toBe("A client");

    const invited = whoOf(null, { profileId: "p1", displayName: "Lena O" });
    expect(invited).toMatchObject({ key: "profile:p1", name: "Lena O" });
    expect(whoTarget(invited)).toEqual({ screen: "invited", profileId: "p1" });

    const practice = whoOf(null, {});
    expect(practice).toMatchObject({ key: "practice", name: "Your practice" });
    expect(whoTarget(practice)).toBeNull();
  });
});

describe("describeEvent (C10k)", () => {
  it("check-ins and forms review on the Check-ins tab", () => {
    const v = describeEvent(
      event({ payload: { formTitle: "Weekly check-in", late: true } }),
      NOW,
    );
    expect(v).toMatchObject({
      title: "Weekly check-in done",
      detail: "Today 09:00 · answered late",
      pill: "Done",
      action: {
        label: "Review",
        target: { screen: "client", clientId: "c-sam", tab: "check-ins" },
      },
    });
    expect(
      describeEvent(event({ kind: "form_completed" }), NOW).action?.label,
    ).toBe("Read");
    expect(
      describeEvent(event({ kind: "form_completed", client: null }), NOW)
        .action,
    ).toBeNull();
    expect(describeEvent(event(), NOW).title).toBe("A form done");
  });

  it("missed forms say Not done (the iPhone pill)", () => {
    expect(
      describeEvent(
        event({ kind: "form_missed", payload: { formTitle: "Daily" } }),
        NOW,
      ),
    ).toMatchObject({ title: "Daily not done", pill: "Not done" });
    expect(describeEvent(event({ kind: "form_missed" }), NOW).title).toBe(
      "A form not done",
    );
  });

  it("finished workouts show the rating and note, or difficulty", () => {
    expect(
      describeEvent(
        event({
          kind: "workout_completed",
          payload: { workoutName: "Upper B", rating: 4, note: "Bench heavy" },
        }),
        NOW,
      ).detail,
    ).toBe("Today 09:00 · rated 4/5 · “Bench heavy”");
    expect(
      describeEvent(
        event({ kind: "workout_completed", payload: { difficulty: 7 } }),
        NOW,
      ),
    ).toMatchObject({
      title: "A workout done",
      detail: "Today 09:00 · difficulty 7/10",
      pill: "Trained",
    });
  });

  it("records, joined, expired invites", () => {
    expect(
      describeEvent(
        event({
          kind: "record_hit",
          payload: {
            records: [
              { exerciseName: "Squat" },
              { exerciseName: "Squat" },
              null,
            ],
          },
        }),
        NOW,
      ),
    ).toMatchObject({ title: "3 new records", detail: "Today 09:00 · Squat" });
    expect(
      describeEvent(event({ kind: "record_hit", payload: {} }), NOW).title,
    ).toBe("New record");
    expect(describeEvent(event({ kind: "client_accepted" }), NOW).pill).toBe(
      "Joined",
    );
    expect(
      describeEvent(
        event({
          kind: "invite_expired",
          client: null,
          payload: { profileId: "p1" },
        }),
        NOW,
      ).action,
    ).toEqual({
      label: "Resend",
      target: { screen: "invited", profileId: "p1" },
    });
    expect(
      describeEvent(event({ kind: "invite_expired", client: null }), NOW)
        .action,
    ).toBeNull();
  });

  it("programmes ending, behind on training, bookings, messages, other", () => {
    expect(
      describeEvent(
        event({
          kind: "programme_ending",
          payload: {
            programName: "Strength",
            endDate: "2026-11-30",
            remaining: 1,
          },
        }),
        NOW,
      ).detail,
    ).toBe("Today 09:00 · ends 30 Nov · 1 workout left");
    expect(
      describeEvent(
        event({ kind: "programme_ending", payload: { remaining: 3 } }),
        NOW,
      ),
    ).toMatchObject({
      title: "Programme ends soon",
      detail: "Today 09:00 · 3 workouts left",
    });
    expect(
      describeEvent(
        event({ kind: "training_behind", payload: { done: 1, target: 4 } }),
        NOW,
      ).detail,
    ).toBe("Today 09:00 · 1 of 4 sessions");
    expect(
      describeEvent(
        event({ kind: "training_behind", payload: { label: "Quiet week" } }),
        NOW,
      ).detail,
    ).toBe("Today 09:00 · Quiet week");
    expect(describeEvent(event({ kind: "training_behind" }), NOW).detail).toBe(
      "Today 09:00",
    );
    expect(
      describeEvent(
        event({
          kind: "session_booked",
          payload: { sessionKind: "video", startsAt: at(26, 12, 30) },
        }),
        NOW,
      ),
    ).toMatchObject({
      title: "Video call booked",
      detail: "Today 09:00 · for 26 Nov",
    });
    expect(
      describeEvent(
        event({ kind: "session_booked", payload: { action: "cancelled" } }),
        NOW,
      ).title,
    ).toBe("Session cancelled");
    expect(
      describeEvent(
        event({ kind: "session_booked", payload: { action: "moved" } }),
        NOW,
      ).title,
    ).toBe("Session moved");
    expect(
      describeEvent(event({ kind: "message_received" }), NOW).action,
    ).toEqual({
      label: "Reply",
      target: { screen: "thread", clientId: "c-sam" },
    });
    expect(
      describeEvent(event({ kind: "message_received", client: null }), NOW)
        .action,
    ).toBeNull();
    expect(describeEvent(event({ kind: "brand_new" }), NOW).title).toBe(
      "A new update",
    );
  });
});

describe("feed filters, counts and groups", () => {
  const TOM = { id: "c-tom", name: "Tom Reid", avatarUrl: null };
  const events = [
    event({ id: "a" }),
    event({ id: "b", kind: "workout_completed", readAt: at(25, 10) }),
    event({ id: "c", kind: "form_missed", client: TOM }),
    event({ id: "d", kind: "form_completed", client: TOM }),
  ];

  it("filters by types and people; none means all", () => {
    expect(isFiltered(NO_FEED_FILTER)).toBe(false);
    expect(filterFeed(events, NO_FEED_FILTER)).toHaveLength(4);
    expect(
      filterFeed(events, { types: ["workouts"], who: [] }).map((e) => e.id),
    ).toEqual(["b"]);
    expect(
      filterFeed(events, { types: ["check-ins", "missed"], who: [] }).map(
        (e) => e.id,
      ),
    ).toEqual(["a", "c"]);
    const tom = { types: [], who: ["client:c-tom"] };
    expect(isFiltered(tom)).toBe(true);
    expect(filterFeed(events, tom).map((e) => e.id)).toEqual(["c", "d"]);
  });

  it("counts unread per type", () => {
    expect(unreadByType(events)).toEqual({
      all: 3,
      "check-ins": 1,
      forms: 1,
      workouts: 0,
      missed: 1,
    });
  });

  it("groups by person with a summary; people sort by name", () => {
    const groups = groupByClient(events);
    expect(groups.map((g) => g.who.name)).toEqual(["Sam Patel", "Tom Reid"]);
    expect(groupSummary(groups[0]!)).toBe("1 new");
    expect(groupSummary(groups[1]!)).toBe("2 new · 1 outstanding");
    expect(groupSummary({ ...groups[0]!, unread: 0, outstanding: 0 })).toBe(
      "Nothing new",
    );
    expect(feedPeople([...events].reverse()).map((w) => w.name)).toEqual([
      "Sam Patel",
      "Tom Reid",
    ]);
  });

  it("withRead marks ids or everything, and lowers the count", () => {
    const feed: CoachFeedPage = {
      data: events,
      nextCursor: null,
      unreadCount: 5,
    };
    const some = withRead(feed, new Set(["a", "b"]), "T");
    expect(some.data[0]!.readAt).toBe("T");
    expect(some.data[1]!.readAt).toBe(at(25, 10));
    expect(some.unreadCount).toBe(4);
    expect(withRead(feed, new Set(["zzz"]), "T")).toBe(feed);
    const all = withRead(feed, "all", "T");
    expect(all.unreadCount).toBe(0);
    expect(all.data.every((e) => e.readAt)).toBe(true);
    expect(
      withRead({ ...feed, unreadCount: 0 }, new Set(["a", "c", "d"]), "T")
        .unreadCount,
    ).toBe(0);
  });

  it("mark all sends loaded ids, or all when older ones are unread", () => {
    const feed: CoachFeedPage = {
      data: events,
      nextCursor: null,
      unreadCount: 3,
    };
    expect(markAllTarget(feed)).toEqual(["a", "c", "d"]);
    expect(markAllTarget({ ...feed, unreadCount: 9 })).toBe("all");
    expect(
      markAllTarget({ data: [], nextCursor: null, unreadCount: 0 }),
    ).toBeNull();
  });
});

describe("describeToday (C2b)", () => {
  it("rows and their one action", () => {
    expect(
      describeToday(item({ facts: { formTitle: "Weekly check-in" } })),
    ).toEqual({
      label: "Weekly check-in",
      tone: "violet",
      facts: "New answers to review",
      action: {
        kind: "open",
        label: "Review",
        target: { screen: "client", clientId: "c-sam", tab: "check-ins" },
      },
    });
    expect(
      describeToday(item({ kind: "form_completed", facts: { late: true } })),
    ).toMatchObject({ label: "Form completed", facts: "Answered late" });
    expect(
      describeToday(item({ kind: "form_missed", action: "nudge_client" })),
    ).toMatchObject({
      label: "Missed a form",
      tone: "ember",
      action: { kind: "open", label: "Message", target: { screen: "thread" } },
    });
    expect(
      describeToday(
        item({
          kind: "training_behind",
          action: "check_in_with_client",
          facts: { done: 1, target: 3 },
        }),
      ).facts,
    ).toBe("1 of 3 sessions in the last 7 days");
    expect(
      describeToday(item({ kind: "training_behind", facts: { label: "L" } }))
        .facts,
    ).toBe("L");
    expect(describeToday(item({ kind: "training_behind" })).facts).toBe(
      "Fewer sessions than their target",
    );
    expect(
      describeToday(
        item({
          kind: "programme_ending",
          action: "plan_next_programme",
          facts: {
            endDate: "2026-11-30",
            programName: "Strength",
            remaining: 2,
          },
        }),
      ),
    ).toMatchObject({
      label: "Programme ends 30 Nov",
      facts: "Strength · 2 workouts left",
      action: {
        kind: "open",
        label: "Plan next",
        target: { screen: "client", clientId: "c-sam" },
      },
    });
    expect(
      describeToday(
        item({ kind: "programme_ending", facts: { remaining: 1 } }),
      ),
    ).toMatchObject({ label: "Programme ends soon", facts: "1 workout left" });
    expect(
      describeToday(
        item({ kind: "client_accepted", action: "welcome_client" }),
      ),
    ).toMatchObject({
      label: "Accepted your invite",
      action: { label: "Message" },
    });
    expect(
      describeToday(
        item({
          kind: "invite_expired",
          action: "resend_invite",
          client: null,
          facts: { profileId: "p1" },
        }),
      ),
    ).toMatchObject({
      tone: "ember",
      action: {
        kind: "open",
        label: "Resend",
        target: { screen: "invited", profileId: "p1" },
      },
    });
    expect(
      describeToday(
        item({ kind: "invite_expired", action: "resend_invite", client: null }),
      ).action,
    ).toEqual({ kind: "done", label: "Done" });
    expect(
      describeToday(
        item({
          kind: "message_received",
          action: "reply",
          facts: { preview: "Swap Thursday?" },
        }),
      ),
    ).toMatchObject({
      facts: "Swap Thursday?",
      action: { label: "Reply", target: { screen: "thread" } },
    });
    expect(describeToday(item({ kind: "message_received" })).facts).toBe("");
    expect(
      describeToday(item({ kind: "odd", action: "something_new" })),
    ).toEqual({
      label: "Needs you",
      tone: "violet",
      facts: "",
      action: { kind: "done", label: "Done" },
    });
    expect(describeToday(item({ client: null })).action).toEqual({
      kind: "done",
      label: "Done",
    });
  });

  it("chips, filtering and removing items", () => {
    const byKind = { check_in_completed: 2, form_missed: 1 };
    expect(todayFilterCounts(byKind, 3)).toEqual([
      { id: "all", label: "All", count: 3 },
      { id: "check-ins", label: "Check-ins", count: 2 },
      { id: "flags", label: "Flags", count: 1 },
    ]);
    const queue = [
      item({ eventId: "a" }),
      item({ eventId: "b", kind: "form_missed" }),
    ];
    expect(filterToday(queue, "all")).toBe(queue);
    expect(filterToday(queue, "flags").map((i) => i.eventId)).toEqual(["b"]);
    expect(filterToday(queue, "nope" as never)).toBe(queue);

    const today: CoachTodayPayload = {
      queue,
      counts: { total: 2, byKind: { check_in_completed: 1, form_missed: 1 } },
      schedule: [],
      strip: {},
    };
    const next = withoutItems(today, new Set(["b"]));
    expect(next.queue.map((i) => i.eventId)).toEqual(["a"]);
    expect(next.counts).toEqual({
      total: 1,
      byKind: { check_in_completed: 1, form_missed: 0 },
    });
    expect(withoutItems(today, new Set(["zzz"]))).toBe(today);
    const odd = withoutItems(
      { ...today, counts: { total: 0, byKind: {} } },
      new Set(["a"]),
    );
    expect(odd.counts).toEqual({ total: 0, byKind: { check_in_completed: 0 } });
  });

  it("the +N more line names up to three kinds", () => {
    expect(
      moreSummary([
        item({ kind: "record_hit" }),
        item({ kind: "programme_ending" }),
      ]),
    ).toBe("+2 more · a record and a programme ending");
    expect(moreSummary([item({ kind: "odd" })])).toBe("+1 more · an update");
    expect(
      moreSummary([
        item({ kind: "form_missed" }),
        item({ kind: "message_received" }),
        item({ kind: "invite_expired" }),
      ]),
    ).toBe("+3 more · a missed form, a message and an expired invite");
    expect(
      moreSummary([
        item({ kind: "form_missed" }),
        item({ kind: "message_received" }),
        item({ kind: "client_accepted" }),
        item({ kind: "training_behind" }),
      ]),
    ).toBe("+4 more");
  });

  it("the strip: one cell per tracked area, never blended", () => {
    expect(stripCells(7, 14, {})).toEqual([
      { key: "need", value: "7", of: null, label: "Need you" },
      { key: "clients", value: "14", of: null, label: "Clients" },
    ]);
    expect(
      stripCells(0, null, {
        training: { done: 9, target: 12, clients: 4 },
        calories: {
          daysOnTarget: 5,
          daysCounted: 7,
          daysNotLogged: 1,
          clients: 2,
        },
      }).map((c) => [c.key, c.value, c.of]),
    ).toEqual([
      ["need", "0", null],
      ["training", "9", "/12"],
      ["calories", "5", "/7"],
    ]);
    expect(
      stripCells(0, null, {
        training: { done: 0, target: 0, clients: 0 },
        calories: {
          daysOnTarget: 0,
          daysCounted: 0,
          daysNotLogged: 0,
          clients: 0,
        },
      }),
    ).toHaveLength(1);
  });

  it("the strip: Clients carries the seat cap when the plan has one", () => {
    expect(stripCells(7, 14, {}, 20)[1]).toEqual({
      key: "clients",
      value: "14",
      of: "/20",
      label: "Clients",
    });
    // No cap (lapsed or unknown plan), or a zero cap: just the count.
    expect(stripCells(7, 14, {}, null)[1]?.of).toBeNull();
    expect(stripCells(7, 14, {}, 0)[1]?.of).toBeNull();
  });

  it("the queue row badge follows the event kind", () => {
    expect(todayBadge("check_in_completed")).toBe("answers");
    expect(todayBadge("form_completed")).toBe("answers");
    expect(todayBadge("form_missed")).toBe("missed");
    expect(todayBadge("training_behind")).toBe("training");
    expect(todayBadge("programme_ending")).toBe("programme");
    expect(todayBadge("client_accepted")).toBe("client");
    expect(todayBadge("invite_expired")).toBe("client");
    expect(todayBadge("message_received")).toBe("message");
    expect(todayBadge("odd_kind")).toBeNull();
  });

  it("the next booking: not ended, not cancelled, soonest", () => {
    const s = (over: Partial<CoachScheduleSession>): CoachScheduleSession => ({
      id: "s",
      kind: "video",
      startsAt: at(25, 15),
      endsAt: at(25, 16),
      durationMin: 60,
      location: null,
      workout: null,
      cancelledAt: null,
      attendees: [{ clientId: "c1", name: "Priya Shah", status: "confirmed" }],
      ...over,
    });
    expect(
      nextSession(
        [
          s({ id: "late", startsAt: at(25, 17), endsAt: at(25, 18) }),
          s({ id: "done", startsAt: at(25, 7), endsAt: at(25, 8) }),
          s({ id: "x", cancelledAt: at(25, 1) }),
          s({ id: "soon", startsAt: at(25, 12, 30), endsAt: at(25, 15) }),
        ],
        NOW,
      ),
    ).toEqual({
      time: "12:30",
      title: "Priya Shah",
      kind: "Video call",
      video: true,
    });
    expect(
      nextSession(
        [
          s({
            kind: "own_training",
            workout: { id: "w", name: "Upper A" },
            attendees: [],
          }),
        ],
        NOW,
      )?.title,
    ).toBe("Upper A");
    expect(
      nextSession([s({ kind: "own_training", attendees: [] })], NOW)?.title,
    ).toBe("Your training");
    expect(
      nextSession(
        [
          s({
            kind: "in_person",
            attendees: [
              { clientId: "c1", name: null, status: "confirmed" },
              { clientId: "c2", name: "Gone", status: "declined" },
            ],
          }),
        ],
        NOW,
      )?.title,
    ).toBe("A client");
    expect(
      nextSession([s({ kind: "check_in_call", attendees: [] })], NOW),
    ).toMatchObject({ title: "Check-in call", video: false });
    expect(nextSession([], NOW)).toBeNull();
  });
});

describe("settings", () => {
  it("channel choices hide email while it isn't available", () => {
    expect(channelOptions(false, "push")).toEqual(["push", "off"]);
    expect(channelOptions(false, "both")).toEqual(["push", "off", "both"]);
    expect(channelOptions(true, "off")).toEqual([
      "push",
      "email",
      "both",
      "off",
    ]);
    expect(CHANNEL_LABELS.both).toBe("Notification and email");
  });

  it("settings rows follow C6e and wait for the server to know a kind", () => {
    const known = {
      check_in_completed: "push",
      form_missed: "push",
      workout_completed: "off",
      training_behind: "push",
      record_hit: "push",
      message_received: "push",
      form_completed: "push",
      client_accepted: "push",
      invite_expired: "push",
      programme_ending: "push",
      session_booked: "push",
    };
    expect(settingsRows(known).map((r) => r.label)).toEqual([
      "Check-in submitted",
      "Check-in overdue",
      "Workout completed",
      "Workout missed",
      "New record",
      "Message",
      "Form completed",
      "Client joined",
      "Invite code expired",
      "Programme ending",
    ]);
    // Once the server adds the canvas's other events, their rows show in
    // the canvas's places.
    const more = {
      ...known,
      progress_photos_added: "off",
      meal_plan_not_opened: "off",
      habit_streak_broken: "off",
    };
    expect(settingsRows(more).map((r) => r.label)).toEqual([
      "Check-in submitted",
      "Check-in overdue",
      "Workout completed",
      "Workout missed",
      "New record",
      "Progress photos added",
      "Message",
      "Form completed",
      "Meal plan not opened for 3 days",
      "Habit streak broken",
      "Client joined",
      "Invite code expired",
      "Programme ending",
    ]);
  });

  it("quiet hours summary", () => {
    expect(quietSummary({ enabled: true, from: "21:00", until: "07:00" })).toBe(
      "21:00–07:00 · set by you",
    );
    expect(
      quietSummary({ enabled: false, from: "21:00", until: "07:00" }),
    ).toBe("Off");
    expect(quietSummary({ enabled: true, from: null, until: "07:00" })).toBe(
      "Off",
    );
  });
});
