import type { CoachScheduleSession } from "@/domain/models/coachNotifications";
import {
  describeTodaySession,
  sessionsForToday,
} from "../coachTodaySessions.service";

/**
 * PER-247 (canvas C4, C5). Dates are built on the phone's own clock, so these
 * hold in every zone; run with TZ=Europe/London or TZ=America/New_York to
 * cross a real clock change.
 */

const NOW = new Date(2026, 9, 28, 10, 30);
const iso = (mo: number, d: number, h = 0, m = 0) =>
  new Date(2026, mo - 1, d, h, m).toISOString();

const booking = (
  over: Partial<CoachScheduleSession> = {},
): CoachScheduleSession => ({
  id: "s",
  kind: "in_person",
  startsAt: iso(10, 28, 17, 30),
  endsAt: iso(10, 28, 18, 30),
  durationMin: 60,
  location: "Studio A",
  workout: { id: "w", name: "Upper Body A" },
  cancelledAt: null,
  attendees: [{ clientId: "c-tom", name: "Tom Reid", status: "accepted" }],
  ...over,
});
const span = (id: string, startsAt: string, endsAt: string) =>
  booking({ id, startsAt, endsAt });
const range = (sessions: CoachScheduleSession[], from: string, to: string) =>
  ({ from, to, sessions }) as never;
const ids = (list: CoachScheduleSession[]) => list.map((s) => s.id);

describe("sessionsForToday", () => {
  const week = (sessions: CoachScheduleSession[]) =>
    range(sessions, iso(10, 12), iso(11, 16));

  it("keeps today's sessions in time order until each one ends", () => {
    const list = [
      span("late", iso(10, 28, 17), iso(10, 28, 18)),
      span("running", iso(10, 28, 10), iso(10, 28, 11)),
      span("just-ended", iso(10, 28, 9, 30), iso(10, 28, 10, 30)),
      span("tomorrow", iso(10, 29, 9), iso(10, 29, 10)),
      { ...booking({ id: "off" }), cancelledAt: iso(10, 27, 9) },
      span("next", iso(10, 28, 12, 30), iso(10, 28, 13)),
    ];
    expect(ids(sessionsForToday(week(list), [], NOW))).toEqual([
      "running",
      "next",
      "late",
    ]);
  });

  it("splits the day at midnight, and keeps a session running past it", () => {
    const list = [
      span("over", iso(10, 28, 23, 30), iso(10, 29, 0, 30)),
      span("first", iso(10, 29, 0), iso(10, 29, 1)),
      span("last", iso(10, 29, 23, 59), iso(10, 30, 1)),
      span("after", iso(10, 30, 0), iso(10, 30, 1)),
    ];
    const seen = (d: Date) => ids(sessionsForToday(week(list), [], d));
    expect(seen(new Date(2026, 9, 28, 23, 59))).toEqual(["over"]);
    expect(seen(new Date(2026, 9, 29, 0, 0))).toEqual([
      "over",
      "first",
      "last",
    ]);
    expect(seen(new Date(2026, 9, 29, 0, 30))).toEqual(["first", "last"]);
  });

  // Clocks change on 29 Mar and 25 Oct in Europe, 8 Mar and 1 Nov in the US.
  it.each([
    [3, 29],
    [10, 25],
    [3, 8],
    [11, 1],
  ])("a clock change on %i/%i is still one day", (mo, d) => {
    const list = [
      span("early", iso(mo, d, 0, 0), iso(mo, d, 0, 45)),
      span("end", iso(mo, d, 23, 30), iso(mo, d, 23, 59)),
      span("next-day", iso(mo, d + 1, 0, 0), iso(mo, d + 1, 1)),
      span("next-late", iso(mo, d + 1, 23, 30), iso(mo, d + 2, 0, 0)),
    ];
    const cal = range(list, iso(mo, d - 7), iso(mo, d + 14));
    const seen = (at: Date) => ids(sessionsForToday(cal, [], at));
    expect(seen(new Date(2026, mo - 1, d, 0, 10))).toEqual(["early", "end"]);
    expect(seen(new Date(2026, mo - 1, d, 23, 10))).toEqual(["end"]);
    expect(seen(new Date(2026, mo - 1, d + 1, 0, 0))).toEqual([
      "next-day",
      "next-late",
    ]);
    // "in N h" counts real hours, whatever the clock did.
    const start = new Date(2026, mo - 1, d, 5);
    const before = new Date(start.getTime() - 3 * 3_600_000);
    expect(
      describeTodaySession(
        span("x", start.toISOString(), iso(mo, d, 6)),
        before,
      ).time,
    ).toBe("in 3 h");
  });

  it("uses the Today read until the calendar on the phone covers today", () => {
    const schedule = [booking({ id: "from-today" })];
    expect(ids(sessionsForToday(null, schedule, NOW))).toEqual(["from-today"]);
    // The coach looked at a week far ahead: that range says nothing of today.
    const ahead = range([], iso(12, 1), iso(12, 30));
    expect(ids(sessionsForToday(ahead, schedule, NOW))).toEqual(["from-today"]);
    // Cancelled on this phone: the calendar wins over the older read.
    expect(sessionsForToday(week([]), schedule, NOW)).toEqual([]);
  });
});

describe("describeTodaySession", () => {
  it("a confirmed session opens", () => {
    expect(describeTodaySession(booking(), NOW)).toEqual({
      id: "s",
      state: "Session today",
      at: "17:30",
      title: "Tom Reid",
      detail: "In person · Upper Body A",
      time: "17:30",
      confirmed: true,
      action: { kind: "open", label: "Open" },
    });
  });

  it("one the client hasn't accepted messages them", () => {
    const view = (status: string, name: string | null = "Tom Reid") =>
      describeTodaySession(
        booking({ attendees: [{ clientId: "c-tom", name, status }] }),
        NOW,
      );
    expect(view("invited")).toMatchObject({
      state: "Not confirmed",
      detail: "In person · Tom hasn’t accepted yet",
      confirmed: false,
      action: { kind: "message", label: "Message", clientId: "c-tom" },
    });
    expect(view("declined")).toMatchObject({
      state: "Not confirmed",
      detail: "In person · Tom declined",
      action: { kind: "message", clientId: "c-tom" },
    });
    expect(view("invited", null).title).toBe("Client");
  });

  it("a group names who is missing, or how many", () => {
    const group = (...statuses: string[]) =>
      describeTodaySession(
        booking({
          attendees: statuses.map((status, i) => ({
            clientId: `c${i}`,
            name: `Person${i} X`,
            status,
          })),
        }),
        NOW,
      );
    expect(group("accepted", "accepted", "cancelled")).toMatchObject({
      title: "Group · 2 booked",
      confirmed: true,
    });
    expect(group("accepted", "invited")).toMatchObject({
      detail: "In person · Person1 hasn’t accepted yet",
      action: { kind: "message", clientId: "c1" },
    });
    expect(group("invited", "declined")).toMatchObject({
      state: "Not confirmed",
      detail: "In person · 2 haven’t accepted yet",
      action: { kind: "open" },
    });
  });

  it("the coach's own training, and a session with no workout or people", () => {
    expect(
      describeTodaySession(
        booking({ kind: "own_training", attendees: [] }),
        NOW,
      ),
    ).toMatchObject({
      title: "Upper Body A",
      detail: "Your training · 1 h",
      confirmed: true,
    });
    expect(
      describeTodaySession(
        booking({ kind: "own_training", attendees: [], workout: null }),
        NOW,
      ).title,
    ).toBe("Your training");
    expect(
      describeTodaySession(
        booking({
          kind: "video",
          attendees: [],
          workout: null,
          durationMin: 45,
        }),
        NOW,
      ),
    ).toMatchObject({ title: "Video call", detail: "Video call · 45 min" });
  });

  it("counts down inside six hours, then shows the clock", () => {
    const time = (h: number, m: number) =>
      describeTodaySession(booking({ startsAt: iso(10, 28, h, m) }), NOW).time;
    expect(time(10, 0)).toBe("now");
    expect(time(10, 30)).toBe("now");
    expect(time(11, 15)).toBe("in 45 min");
    expect(time(12, 30)).toBe("in 2 h");
    expect(time(16, 29)).toBe("in 6 h");
    expect(time(16, 30)).toBe("16:30");
  });
});
