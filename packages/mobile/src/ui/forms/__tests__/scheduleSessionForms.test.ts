import type { FieldErrors } from "react-hook-form";
import { session } from "@/domain/services/__tests__/coachCalendarFixtures";
import {
  blankValues,
  deviceTimeZone,
  earliestDay,
  isEmptyPatch,
  latestDay,
  nextHour,
  normaliseTime,
  repeatCount,
  repeatWeekdays,
  scheduleResolver,
  scheduleRules,
  sessionValues,
  startsAtOf,
  suggestedStart,
  timeOptions,
  toNewSession,
  toPatch,
  weekOptions,
  withCurrent,
  type ScheduleValues,
} from "../scheduleSessionForms";

const resolve = async (v: ScheduleValues, isNew = true) => {
  const r = await scheduleResolver(isNew)(v, undefined, {
    fields: {},
    shouldUseNativeValidation: false,
  });
  return r.errors as FieldErrors<ScheduleValues>;
};

const base = (over: Partial<ScheduleValues> = {}): ScheduleValues => ({
  ...blankValues({
    clientIds: ["c-sam"],
    start: new Date(2030, 0, 10, 7),
  }),
  ...over,
});

describe("the C4c schedule form", () => {
  it("accepts a good session and reads loose times", async () => {
    expect(await resolve(base())).toEqual({});
    expect(await resolve(base({ time: "7:30" }))).toEqual({});
    expect(normaliseTime("0700")).toBe("07:00");
    expect(normaliseTime("7.15")).toBe("07:15");
    expect(normaliseTime("soon")).toBe("soon");
  });

  it("refuses bad fields with the form's copy", async () => {
    const errors = await resolve(
      base({
        time: "25:00",
        kind: "video",
        videoUrl: "http://x",
        notes: "x".repeat(2001),
      }),
    );
    expect(errors.time?.message).toBe("Use a 24-hour time, like 07:00.");
    expect(errors.videoUrl?.message).toBe("Use an https:// link.");
    expect(errors.notes?.message).toBe("Keep notes under 2,000 characters.");
    // A hidden place field never blocks Schedule.
    expect(
      await resolve(base({ kind: "check_in_call", videoUrl: "nope" })),
    ).toEqual({});
  });

  it("checks who it's with and that it hasn't passed", () => {
    const now = new Date(2030, 0, 10, 8);
    expect(
      scheduleRules(base({ clientIds: [] }), { isNew: true, now }),
    ).toEqual({
      clientIds: "Pick who this session is with.",
      time: "Pick a time that hasn't passed.",
    });
    expect(
      scheduleRules(base({ kind: "own_training" }), { isNew: false, now }),
    ).toEqual({
      clientIds: "Your own training can't have clients booked on it.",
    });
    expect(
      scheduleRules(base({ kind: "own_training", clientIds: [] }), {
        isNew: true,
        now: new Date(2029, 0, 1),
      }),
    ).toEqual({});
  });

  it("builds the request", () => {
    const start = startsAtOf(base())!;
    expect(start.getHours()).toBe(7);
    expect(startsAtOf({ date: "nope", time: "07:00" })).toBeNull();
    expect(
      toNewSession(base({ location: " Studio A ", notes: " hi " })),
    ).toEqual({
      kind: "in_person",
      startsAt: start.toISOString(),
      durationMin: 60,
      location: "Studio A",
      videoUrl: null,
      workoutId: null,
      notes: "hi",
      reminderMinutes: 120,
      clientIds: ["c-sam"],
    });
    expect(
      toNewSession(
        base({
          kind: "video",
          videoUrl: "Https://meet",
          repeatWeeks: 4,
          workoutId: "w1",
          reminderMinutes: 0,
        }),
      ),
    ).toMatchObject({
      videoUrl: "https://meet",
      location: null,
      workoutId: "w1",
      reminderMinutes: null,
      repeat: { frequency: "weekly", count: 4 },
    });
    expect(
      toNewSession(base({ kind: "own_training", reminderMinutes: 30 })),
    ).toMatchObject({ clientIds: [], reminderMinutes: null });
  });

  it("sends the phone's zone with a move, and only with a move (PER-195)", () => {
    const s = session({ revision: 2 });
    const same = sessionValues(s);
    // A move: the server shifts a series' later sessions in this zone.
    const moved = toPatch(s, { ...same, time: "08:15" }, "Australia/Sydney");
    expect(moved).toMatchObject({
      expectedRevision: 2,
      startsAt: expect.any(String),
      timeZone: "Australia/Sydney",
    });
    // By default the phone's own zone.
    expect(toPatch(s, { ...same, time: "08:15" }).timeZone).toBe(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    // No move: no zone, and an unchanged form still sends nothing.
    expect(
      toPatch(s, { ...same, durationMin: 45 }, "Australia/Sydney"),
    ).not.toHaveProperty("timeZone");
    expect(isEmptyPatch(toPatch(s, same, "Australia/Sydney"))).toBe(true);
    // A phone that can't say sends the move alone.
    expect(toPatch(s, { ...same, time: "08:15" }, "")).not.toHaveProperty(
      "timeZone",
    );
  });

  it("sends only what changed on Edit", () => {
    const s = session({
      revision: 4,
      notes: "n",
      workout: { id: "w", name: "W" },
    });
    const same = sessionValues(s);
    expect(isEmptyPatch(toPatch(s, same))).toBe(true);
    const patch = toPatch(s, { ...same, durationMin: 45, notes: "" });
    expect(patch).toEqual({
      expectedRevision: 4,
      durationMin: 45,
      notes: null,
    });
    expect(isEmptyPatch(patch)).toBe(false);
    const cancelledAttendee = sessionValues(
      session({
        reminderMinutes: null,
        location: null,
        attendees: [{ ...session().attendees[0]!, status: "cancelled" }],
      }),
    );
    expect(cancelledAttendee).toMatchObject({
      clientIds: [],
      reminderMinutes: 0,
      location: "",
    });
  });

  it("suggests a start and the date range", () => {
    const now = new Date(2030, 0, 10, 8, 20);
    expect(nextHour(now).getHours()).toBe(9);
    expect(suggestedStart(new Date(2030, 0, 10), now).getHours()).toBe(9);
    expect(suggestedStart(new Date(2030, 0, 12), now).getHours()).toBe(9);
    expect(suggestedStart(new Date(2030, 0, 12), now).getDate()).toBe(12);
    expect(suggestedStart(new Date(2030, 0, 9), now).getDate()).toBe(10);
    expect(earliestDay(now)).toBe("2030-01-10");
    expect(latestDay(now)).toBe("2031-01-10");
    expect(
      blankValues({ kind: "own_training", start: now }).reminderMinutes,
    ).toBe(0);
  });

  it("offers the current value among the choices", () => {
    expect(withCurrent([15, 30], 30)).toEqual([15, 30]);
    expect(withCurrent([15, 30], 20)).toEqual([15, 20, 30]);
    expect(withCurrent([15, 30], Number.NaN)).toEqual([15, 30]);
  });
});

describe("PER-195: picked times and weekday repeats", () => {
  it("offers every 15 minutes, plus a time off the grid", () => {
    const all = timeOptions("07:00");
    expect(all).toHaveLength(96);
    expect(all[0]).toBe("00:00");
    expect(all[29]).toBe("07:15");
    expect(all.at(-1)).toBe("23:45");
    const odd = timeOptions("7:10");
    expect(odd).toHaveLength(97);
    expect(odd[29]).toBe("07:10");
    expect(timeOptions("nope")).toHaveLength(96);
  });

  it("counts a repeat's sessions as weeks times days", () => {
    // 10 Jan 2030 is a Thursday.
    const thu = base({ repeatWeeks: 4, repeatDays: [1] });
    expect(repeatWeekdays(thu)).toEqual([1, 4]);
    expect(repeatCount(thu)).toBe(8);
    expect(repeatCount(base({ repeatWeeks: 1, repeatDays: [1] }))).toBe(1);
    expect(repeatCount(base({ repeatWeeks: 4 }))).toBe(4);
    expect(repeatWeekdays(base({ date: "bad", repeatDays: [3, 1] }))).toEqual([
      1, 3,
    ]);
    expect(repeatCount(base({ date: "bad", repeatWeeks: 3 }))).toBe(3);
  });

  it("offers only the weeks that keep a series to 26 sessions", () => {
    expect(weekOptions(1)).toEqual([1, 2, 4, 6, 8, 12, 26]);
    expect(weekOptions(2)).toEqual([1, 2, 4, 6, 8, 12]);
    expect(weekOptions(7)).toEqual([1, 2]);
    expect(weekOptions(0)).toEqual([1, 2, 4, 6, 8, 12, 26]);
  });

  it("sends the weekdays only for a repeat on more than one day", () => {
    expect(
      toNewSession(base({ repeatWeeks: 4, repeatDays: [1] }), "").repeat,
    ).toEqual({ frequency: "weekly", count: 8, weekdays: [1, 4] });
    expect(
      toNewSession(base({ repeatWeeks: 4, repeatDays: [4] }), "").repeat,
    ).toEqual({ frequency: "weekly", count: 4 });
    expect(toNewSession(base({ repeatDays: [1] })).repeat).toBeUndefined();
  });

  it("sends the zone the days were picked in with a repeat (PER-195)", () => {
    // A coach in Sydney: the server lays Mon and Thu out in Sydney, not in
    // the profile's zone.
    expect(
      toNewSession(
        base({ repeatWeeks: 4, repeatDays: [1] }),
        "Australia/Sydney",
      ).repeat,
    ).toEqual({
      frequency: "weekly",
      count: 8,
      weekdays: [1, 4],
      timeZone: "Australia/Sydney",
    });
    // By default it is the phone's own zone.
    expect(toNewSession(base({ repeatWeeks: 2 })).repeat?.timeZone).toBe(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    expect(deviceTimeZone()).toBe(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
  });

  it("leaves the zone out when the phone can't say", () => {
    const spy = jest.spyOn(Intl, "DateTimeFormat").mockImplementation(() => {
      throw new Error("no Intl");
    });
    try {
      expect(deviceTimeZone()).toBeUndefined();
      expect(toNewSession(base({ repeatWeeks: 2 })).repeat).toEqual({
        frequency: "weekly",
        count: 2,
      });
    } finally {
      spy.mockRestore();
    }
  });

  it("refuses a new series of more than 26 sessions", async () => {
    const big = base({ repeatWeeks: 26, repeatDays: [1] });
    expect(
      scheduleRules(big, { isNew: true, now: new Date(2029, 0, 1) }),
    ).toEqual({
      repeatWeeks: "A series can have up to 26 sessions.",
    });
    expect(scheduleRules(big, { isNew: false })).toEqual({});
    expect((await resolve(big)).repeatWeeks?.message).toBe(
      "A series can have up to 26 sessions.",
    );
  });
});
