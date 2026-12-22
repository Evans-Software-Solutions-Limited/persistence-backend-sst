import {
  at,
  formDue,
  formDue as form,
  mySession as mine,
  session,
} from "./coachCalendarFixtures";
import {
  KIND_TONE,
  addDays,
  agendaForDay,
  agendaSubtitle,
  applyCancel,
  applyPatch,
  calendarWindow,
  canAnswer,
  canChange,
  clientsLabel,
  clock,
  dayDots,
  dayKey,
  firstNameOf,
  formsDueForDay,
  isLocalSessionId,
  isoWeek,
  isoWeekday,
  lengthLabel,
  localSessions,
  longDay,
  mergeSessions,
  mySessionDetail,
  parseDay,
  personName,
  rangeCovers,
  reminderLabel,
  repeatStarts,
  scopeIds,
  seriesWeekdays,
  cachedRange,
  overlayRange,
  sessionTitle,
  startOfDay,
  upcomingSessions,
  weekDays,
  weekStart,
  weekTitle,
  weekdayName,
  weekdaysLabel,
  weeklyLabel,
  whenLabel,
} from "../coachCalendar.service";

describe("dates", () => {
  it("finds the Monday, days and labels of a week", () => {
    const tue = new Date(2026, 9, 28, 15);
    const mon = weekStart(tue);
    expect(dayKey(mon)).toBe("2026-10-26");
    expect(dayKey(weekStart(new Date(2026, 10, 1)))).toBe("2026-10-26");
    expect(weekDays(mon).map((d) => d.getDate())).toEqual([
      26, 27, 28, 29, 30, 31, 1,
    ]);
    expect(weekTitle(mon)).toBe(`Week ${isoWeek(mon)} · 26 Oct – 1 Nov`);
    expect(longDay(tue)).toBe("Wed 28 Oct");
    expect(weekdayName(tue)).toBe("Wed");
    expect(clock(new Date(2026, 9, 28, 7, 5))).toBe("07:05");
    expect(dayKey(startOfDay(tue))).toBe("2026-10-28");
    expect(addDays(mon, 7).getDate()).toBe(2);
  });

  it("parses only real days", () => {
    expect(parseDay("2026-10-28")?.getDate()).toBe(28);
    expect(parseDay("2026-02-30")).toBeNull();
    expect(parseDay("28/10/2026")).toBeNull();
    expect(parseDay(null)).toBeNull();
  });

  it("labels lengths and reminders", () => {
    expect(lengthLabel(45)).toBe("45 min");
    expect(lengthLabel(60)).toBe("1 h");
    expect(lengthLabel(90)).toBe("1 h 30 min");
    expect(reminderLabel(120)).toBe("2 h");
    expect(reminderLabel(1440)).toBe("1 day");
    expect(reminderLabel(2880)).toBe("2 days");
  });

  it("reads the visible week ± 2 weeks and knows what a range covers", () => {
    const w = calendarWindow(new Date(2026, 9, 28));
    expect(dayKey(w.from)).toBe("2026-10-12");
    expect(dayKey(w.to)).toBe("2026-11-16");
    const range = { from: w.from.toISOString(), to: w.to.toISOString() };
    expect(
      rangeCovers(range, new Date(2026, 9, 26), new Date(2026, 10, 2)),
    ).toBe(true);
    expect(
      rangeCovers(range, new Date(2026, 10, 10), new Date(2026, 10, 17)),
    ).toBe(false);
    expect(rangeCovers(null, w.from, w.to)).toBe(false);
  });
});

describe("agenda", () => {
  it("titles a session by who it's with", () => {
    expect(sessionTitle(session())).toBe("Tom Reid");
    expect(sessionTitle(session({ kind: "own_training" }))).toBe(
      "Your training",
    );
    const two = session({
      attendees: [
        ...session().attendees,
        { ...session().attendees[0]!, clientId: "c2", name: "Ann" },
        { ...session().attendees[0]!, clientId: "c3", status: "cancelled" },
      ],
    });
    expect(sessionTitle(two)).toBe("Group · 2 booked");
    expect(sessionTitle(session({ kind: "video", attendees: [] }))).toBe(
      "Video call",
    );
    expect(personName("  ")).toBe("Client");
    expect(firstNameOf("Sam Patel")).toBe("Sam");
  });

  it("writes the C4b subtitle", () => {
    expect(agendaSubtitle(session())).toBe("In person · Studio A · 1 h");
    expect(agendaSubtitle(session({ kind: "video", durationMin: 45 }))).toBe(
      "Video call · 45 min",
    );
    expect(
      agendaSubtitle(
        session({
          kind: "own_training",
          workout: { id: "w", name: "Lower A" },
        }),
      ),
    ).toBe("Lower A");
    expect(agendaSubtitle(session({ kind: "own_training" }))).toBe("Training");
    expect(agendaSubtitle(session({ cancelledAt: at(27, 9) }))).toBe(
      "Cancelled · in person",
    );
  });

  it("marks Done, Next, Declined and Cancelled, then the day's forms", () => {
    const now = new Date(2026, 9, 28, 10);
    const range = {
      sessions: [
        session({ id: "b", startsAt: at(28, 12, 30), endsAt: at(28, 13, 15) }),
        session(),
        session({ id: "c", startsAt: at(28, 17), endsAt: at(28, 18) }),
        session({
          id: "d",
          startsAt: at(28, 18),
          endsAt: at(28, 19),
          attendees: [{ ...session().attendees[0]!, status: "declined" }],
        }),
        session({ id: "e", startsAt: at(28, 9), cancelledAt: at(27, 9) }),
        session({ id: "other-day", startsAt: at(29, 9), endsAt: at(29, 10) }),
      ],
      formsDue: [
        form(),
        form({
          requestId: "q2",
          client: { id: "c2", name: null, avatarUrl: null },
          late: true,
        }),
        form({ requestId: "q3", formId: "f2", formTitle: "Weekly check-ins" }),
        form({ requestId: "q4", dueAt: at(29, 9) }),
      ],
    };
    const items = agendaForDay(range, new Date(2026, 9, 28), now);
    const pills = items.map((i) =>
      i.type === "session" ? `${i.key}:${i.pill}` : i.key,
    );
    expect(pills).toEqual([
      "s1:done",
      "e:cancelled",
      "b:next",
      "c:null",
      "d:declined",
      "forms|2026-10-28|f1",
      "forms|2026-10-28|f2",
    ]);
    const daily = items[5]!;
    expect(daily).toMatchObject({
      type: "forms",
      title: "Daily check-ins",
      detail: "2 clients",
      late: 1,
    });
    expect(items[6]).toMatchObject({
      title: "Weekly check-ins",
      detail: "1 client",
    });
    expect(items[0]).toMatchObject({
      time: "07:00",
      tone: KIND_TONE.in_person,
    });
    // Another day has no Next.
    const tomorrow = agendaForDay(range, new Date(2026, 9, 29), now);
    expect(tomorrow[0]).toMatchObject({ key: "other-day", pill: null });
    expect(agendaForDay(null, new Date(), now)).toEqual([]);
    expect(clientsLabel(1)).toBe("1 client");
  });

  it("groups forms per day and form", () => {
    expect(formsDueForDay([form()], new Date(2026, 9, 28))[0]!.title).toBe(
      "Daily check-in",
    );
  });

  it("puts up to three dots under a day", () => {
    const range = {
      sessions: [
        session({ startsAt: at(28, 9) }),
        session({ id: "v", kind: "video", startsAt: at(28, 10) }),
        session({ id: "v2", kind: "video", startsAt: at(28, 11) }),
        session({ id: "o", kind: "own_training", startsAt: at(28, 12) }),
        session({ id: "x", kind: "check_in_call", cancelledAt: at(27, 1) }),
      ],
      formsDue: [form()],
    };
    expect(dayDots(range, new Date(2026, 9, 28))).toEqual([
      KIND_TONE.in_person,
      KIND_TONE.video,
      KIND_TONE.own_training,
    ]);
    expect(
      dayDots({ sessions: [], formsDue: [form()] }, new Date(2026, 9, 28)),
    ).toEqual([KIND_TONE.forms]);
    expect(dayDots(null, new Date())).toEqual([]);
  });

  it("offers changes only before a session starts", () => {
    expect(canChange(session(), new Date(2026, 9, 28, 6))).toBe(true);
    expect(canChange(session(), new Date(2026, 9, 28, 7))).toBe(false);
    expect(
      canChange(session({ cancelledAt: at(27, 1) }), new Date(2026, 9, 1)),
    ).toBe(false);
  });
});

describe("optimistic writes", () => {
  it("makes a session per weekly occurrence", () => {
    const made = localSessions(
      {
        kind: "in_person",
        startsAt: at(28, 7),
        durationMin: 45,
        location: "Studio A",
        workoutId: "w1",
        clientIds: ["c-sam", "c-x"],
        repeat: { frequency: "weekly", count: 3 },
      },
      "local-abc",
      {
        names: { "c-sam": "Sam Patel" },
        workoutName: "Upper B",
        nowIso: at(20, 1),
      },
    );
    expect(made.map((s) => s.id)).toEqual([
      "local-abc",
      "local-abc-2",
      "local-abc-3",
    ]);
    expect(made[1]!.startsAt).toBe(new Date(2026, 10, 4, 7).toISOString());
    expect(made[0]!.seriesId).toBe("local-abc");
    expect(made[0]!.workout).toEqual({ id: "w1", name: "Upper B" });
    expect(made[0]!.attendees.map((a) => a.name)).toEqual(["Sam Patel", null]);
    const single = localSessions(
      { kind: "own_training", startsAt: at(28, 7), durationMin: 30 },
      "local-x",
      { names: {}, workoutName: null, nowIso: at(20, 1) },
    );
    expect(single[0]).toMatchObject({
      seriesId: null,
      workout: null,
      attendees: [],
      location: null,
    });
    expect(isLocalSessionId("local-x")).toBe(true);
    expect(isLocalSessionId("s1")).toBe(false);
  });

  const series = [
    session({ id: "a", seriesId: "S", startsAt: at(7, 7) }),
    session({ id: "b", seriesId: "S", startsAt: at(14, 7) }),
    session({
      id: "c",
      seriesId: "S",
      startsAt: at(21, 7),
      cancelledAt: at(1, 1),
    }),
    session({ id: "d", seriesId: "S", startsAt: at(28, 7) }),
    session({ id: "x", startsAt: at(14, 9) }),
  ];

  it("scopes a write to one session, or this and later in the series", () => {
    expect([...scopeIds(series, series[1]!, "this")]).toEqual(["b"]);
    expect([...scopeIds(series, series[1]!, "series")].sort()).toEqual([
      "b",
      "d",
    ]);
    expect([...scopeIds(series, series[4]!, "series")]).toEqual(["x"]);
  });

  it("applies an edit, moving later occurrences by the same amount", () => {
    const moved = applyPatch(
      series,
      "b",
      {
        startsAt: new Date(2026, 9, 14, 8).toISOString(),
        durationMin: 30,
        location: null,
        videoUrl: "https://x",
        notes: "n",
        reminderMinutes: null,
        kind: "video",
        workoutId: "w1",
      },
      "series",
      { workoutName: "Upper", nowIso: at(1, 1) },
    );
    const d = moved.find((s) => s.id === "d")!;
    expect(d.startsAt).toBe(new Date(2026, 9, 28, 8).toISOString());
    expect(d.endsAt).toBe(new Date(2026, 9, 28, 8, 30).toISOString());
    expect(d).toMatchObject({
      kind: "video",
      location: null,
      videoUrl: "https://x",
      notes: "n",
      reminderMinutes: null,
      workout: { id: "w1", name: "Upper" },
    });
    expect(moved.find((s) => s.id === "a")).toEqual(series[0]);
    const cleared = applyPatch(series, "x", { workoutId: null }, "this", {
      nowIso: at(1, 1),
    });
    expect(cleared.find((s) => s.id === "x")!.workout).toBeNull();
    const named = applyPatch(series, "x", { workoutId: "w9" }, "this", {
      nowIso: at(1, 1),
    });
    expect(named.find((s) => s.id === "x")!.workout).toEqual({
      id: "w9",
      name: "Workout",
    });
    expect(applyPatch(series, "nope", {}, "this", { nowIso: "" })).toEqual(
      series,
    );
  });

  it("cancels one or this and later, and merges server copies", () => {
    const cancelled = applyCancel(series, "b", "series", at(1, 1));
    expect(
      cancelled
        .filter((s) => s.cancelledAt)
        .map((s) => s.id)
        .sort(),
    ).toEqual(["b", "c", "d"]);
    expect(cancelled.find((s) => s.id === "c")!.cancelledAt).toBe(at(1, 1));
    expect(applyCancel(series, "nope", "this", "")).toEqual(series);
    const merged = mergeSessions(
      [series[4]!, series[0]!],
      [{ ...series[0]!, revision: 2 }, series[3]!],
    );
    expect(merged.map((s) => `${s.id}:${s.revision}`)).toEqual([
      "a:2",
      "x:1",
      "d:1",
    ]);
  });
});

describe("the athlete's sessions", () => {
  const now = new Date(2026, 9, 28, 12);

  it("keeps upcoming ones, soonest first, per coach", () => {
    const list = [
      mine({ id: "later", startsAt: at(30, 7), endsAt: at(30, 8) }),
      mine(),
      mine({ id: "past", startsAt: at(27, 7), endsAt: at(27, 8) }),
      mine({ id: "gone", status: "cancelled" }),
      mine({ id: "other", coach: { id: "t2", name: null, avatarUrl: null } }),
    ];
    expect(upcomingSessions(list, now).map((s) => s.id)).toEqual([
      "m1",
      "other",
      "later",
    ]);
    expect(upcomingSessions(list, now, "t1").map((s) => s.id)).toEqual([
      "m1",
      "later",
    ]);
  });

  it("says when and what", () => {
    expect(whenLabel(at(28, 18), now)).toBe("Today · 18:00");
    expect(whenLabel(at(29, 7), now)).toBe("Tomorrow · 07:00");
    expect(whenLabel(at(31, 7), now)).toBe("Sat 31 Oct · 07:00");
    expect(
      mySessionDetail(mine({ workout: { id: "w", name: "Upper B" } })),
    ).toBe("In person · Studio A · 1 h · Upper B");
    expect(mySessionDetail(mine({ kind: "video", location: null }))).toBe(
      "Video call · 1 h",
    );
  });

  it("can answer until it starts", () => {
    expect(canAnswer(mine(), now)).toBe(true);
    expect(canAnswer(mine({ cancelledAt: at(27, 1) }), now)).toBe(false);
    expect(canAnswer(mine({ startsAt: at(28, 11) }), now)).toBe(false);
  });
});

describe("repeats on several weekdays (PER-195)", () => {
  it("names weekdays the way C4c writes them", () => {
    expect(isoWeekday(new Date(2026, 9, 26))).toBe(1); // Mon
    expect(isoWeekday(new Date(2026, 10, 1))).toBe(7); // Sun
    expect(weekdaysLabel([])).toBe("");
    expect(weekdaysLabel([4])).toBe("Thu");
    expect(weekdaysLabel([4, 1, 4])).toBe("Mon and Thu");
    expect(weekdaysLabel([5, 1, 3, 9])).toBe("Mon, Wed and Fri");
    expect(weekdaysLabel([7, 6])).toBe("Sat and Sun");
    expect(weeklyLabel([1, 4])).toBe("Weekly · Mon and Thu");
  });

  it("finds the starts on the chosen days, the first's day always in", () => {
    const thu = new Date(2026, 9, 29, 7); // Thu 29 Oct 07:00
    expect(repeatStarts(thu, 4, [1, 4]).map(dayKey)).toEqual([
      "2026-10-29",
      "2026-11-02",
      "2026-11-05",
      "2026-11-09",
    ]);
    expect(repeatStarts(thu, 4, [1, 4]).map(clock)).toEqual(
      Array(4).fill("07:00"),
    );
    // No days: once a week, as before.
    expect(repeatStarts(thu, 3).map(dayKey)).toEqual([
      "2026-10-29",
      "2026-11-05",
      "2026-11-12",
    ]);
    expect(repeatStarts(thu, 1, [1, 2, 3])).toEqual([thu]);
  });

  it("makes a local session per occurrence on each day", () => {
    const made = localSessions(
      {
        kind: "in_person",
        startsAt: new Date(2026, 9, 29, 7).toISOString(),
        durationMin: 60,
        repeat: { frequency: "weekly", count: 3, weekdays: [1, 4] },
      },
      "local-abc",
      { names: {}, workoutName: null, nowIso: at(20, 1) },
    );
    expect(made.map((m) => dayKey(new Date(m.startsAt)))).toEqual([
      "2026-10-29",
      "2026-11-02",
      "2026-11-05",
    ]);
    expect(made.every((m) => m.seriesId === "local-abc")).toBe(true);
  });

  it("reads a series' weekdays from the occurrences held", () => {
    const mon = session({
      id: "a",
      seriesId: "S",
      startsAt: new Date(2026, 9, 26, 7).toISOString(),
    });
    const thu = session({
      id: "b",
      seriesId: "S",
      startsAt: new Date(2026, 9, 29, 7).toISOString(),
    });
    const gone = session({
      id: "c",
      seriesId: "S",
      startsAt: new Date(2026, 9, 30, 7).toISOString(),
      cancelledAt: at(25, 1),
    });
    const other = session({
      id: "d",
      seriesId: "T",
      startsAt: new Date(2026, 9, 27, 7).toISOString(),
    });
    expect(seriesWeekdays(thu, [mon, thu, gone, other])).toEqual([1, 4]);
    expect(seriesWeekdays(thu, [])).toEqual([4]);
    expect(seriesWeekdays(session({ startsAt: thu.startsAt }), [mon])).toEqual([
      4,
    ]);
  });
});

describe("overlayRange and cachedRange (PER-247)", () => {
  const range = (from: number, to: number, over = {}) => ({
    from: at(from, 0),
    to: at(to, 0),
    sessions: [],
    formsDue: [],
    asOf: at(1, 0),
    ...over,
  });

  it("lays a later read over the days both hold", () => {
    const kept = range(12, 28, {
      sessions: [
        session({ id: "before", startsAt: at(13, 7) }),
        session({ id: "gone", startsAt: at(21, 7) }),
        session({ id: "moved", startsAt: at(14, 7) }),
      ],
      formsDue: [
        formDue({ requestId: "before", dueAt: at(13, 20) }),
        formDue({ requestId: "gone", dueAt: at(21, 20) }),
      ],
    });
    const read = range(20, 31, {
      sessions: [
        session({ id: "moved", startsAt: at(22, 7) }),
        session({ id: "beyond", startsAt: at(29, 7) }),
      ],
      formsDue: [
        formDue({ requestId: "new", dueAt: at(23, 20) }),
        formDue({ requestId: "beyond", dueAt: at(29, 20) }),
      ],
    });
    const out = overlayRange(kept, read);
    expect([out.from, out.to]).toEqual([kept.from, kept.to]);
    expect(out.sessions.map((s) => s.id)).toEqual(["before", "moved"]);
    expect(out.sessions[1]!.startsAt).toBe(at(22, 7));
    expect(out.formsDue.map((f) => f.requestId)).toEqual(["before", "new"]);
  });

  it("finds whichever range holds the days asked for", () => {
    const near = range(12, 28);
    const cache = { ...range(28, 31), aroundToday: near };
    expect(cachedRange(cache, new Date(at(29, 0)), new Date(at(30, 0)))).toBe(
      cache,
    );
    expect(cachedRange(cache, new Date(at(13, 0)), new Date(at(14, 0)))).toBe(
      near,
    );
    expect(cachedRange(cache, new Date(at(1, 0)), new Date(at(2, 0)))).toBe(
      null,
    );
    expect(cachedRange(null, new Date(), new Date())).toBeNull();
  });
});
