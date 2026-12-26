import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FormResponse, RosterClient } from "../api/types";
import { clock, weekdayName } from "../calendar/lib";
import {
  ClientWeekPanel,
  ClientWeekPanelContainer,
} from "../chat/ClientWeekPanel";
import { WEEK_CLOCK_MS, useMinuteClock } from "../chat/useMinuteClock";
import {
  flaggedAnswers,
  latestCheckIn,
  sessionsFigure,
  weekRows,
  weekSessionLine,
} from "../chat/clientWeek";
import { fakeCalendarApi, session, withCalendar } from "./calendarFixtures";
import { CLIENT_ID, ROSTER, fakeApi, renderCoach, response } from "./helpers";

/** PER-224: "Priya this week" beside the Messages thread (C6a). */

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 4, 10, 0).getTime(); // Fri 4 Dec 2026

const PAIN = {
  id: "pain",
  type: "yes_no",
  prompt: "Any pain or injury?",
  required: true,
  detailsIfYes: true,
};

const client = (over: Partial<RosterClient> = {}): RosterClient => ({
  ...ROSTER.data[0]!,
  name: "Priya Shah",
  adherenceByArea: {
    training: {
      done: 3,
      target: 4,
      label: "3 of 4 in the last 7 days",
      state: "behind",
    },
    calories: { daysOnTarget: 5, daysCounted: 7, daysNotLogged: 0 },
  },
  // Sunday 29 Nov, within the last 6 days → "Sun".
  checkIn: { state: "toReview", at: new Date(2026, 10, 29, 9).toISOString() },
  programmes: [
    { name: "Fat loss", week: 3, weeks: 10, endDate: "2027-01-31" },
    { name: "Mobility", week: 1, weeks: null, endDate: null },
  ],
  ...over,
});

const painResponse = (answer: unknown, over: Partial<FormResponse> = {}) =>
  response({
    answers: { pain: answer },
    version: { id: "v9", version: 1, questions: [PAIN] },
    // Submitted yesterday, so it counts as this week's check-in.
    submittedAt: new Date(Date.now() - DAY).toISOString(),
    ...over,
  });

afterEach(() => {
  vi.useRealTimers();
});

describe("weekRows in German (PER-246)", () => {
  afterEach(() => setCurrentLanguage("en"));

  it("still knows today's check-in when its day is translated", async () => {
    const today = client({
      checkIn: {
        state: "toReview",
        at: new Date(NOW - 3_600_000).toISOString(),
      },
    });
    const sent = () =>
      weekRows(today, null, null, NOW).find((r) => r.key === "check-in")!.value;
    expect(sent()).toMatch(/^Sent today · /);
    await loadLanguage("de");
    setCurrentLanguage("de");
    expect(sent()).toMatch(/^Gesendet heute · /);
  });
});

describe("latestCheckIn (Inspector Brad, PR #626)", () => {
  const sore = { value: true, details: "knee a bit sore" };
  const ago = (days: number) => new Date(NOW - days * DAY).toISOString();

  it("takes a fresh repeating check-in (weekly or daily)", () => {
    const weekly = painResponse(sore, { submittedAt: ago(2) });
    expect(latestCheckIn([weekly], NOW)).toBe(weekly);
    const daily = painResponse(sore, { trigger: "daily", submittedAt: ago(0) });
    expect(latestCheckIn([daily], NOW)).toBe(daily);
    expect(latestCheckIn(null, NOW)).toBeNull();
    expect(latestCheckIn([], NOW)).toBeNull();
  });

  it("skips an intake form, even a newer one, for the check-in behind it", () => {
    const intake = painResponse(sore, {
      id: "intake",
      trigger: "on_join",
      submittedAt: ago(0),
    });
    const once = painResponse(sore, {
      id: "once",
      trigger: "once",
      submittedAt: ago(0),
    });
    const checkIn = painResponse(sore, { submittedAt: ago(3) });
    expect(latestCheckIn([intake, once, checkIn], NOW)).toBe(checkIn);
    expect(latestCheckIn([intake, once], NOW)).toBeNull();
  });

  it("never shows an exit form from an earlier coaching stint", () => {
    const exit = painResponse(sore, {
      id: "exit",
      trigger: "on_end",
      submittedAt: ago(1),
    });
    expect(latestCheckIn([exit], NOW)).toBeNull();
  });

  it("a check-in stamped a few minutes ahead (coach's clock behind) still counts", () => {
    const ahead = painResponse(sore, {
      submittedAt: new Date(NOW + 5 * 60_000).toISOString(),
    });
    expect(latestCheckIn([ahead], NOW)).toBe(ahead);
    const rows = weekRows(client(), null, latestCheckIn([ahead], NOW), NOW);
    expect(rows.some((r) => r.value === "“knee a bit sore”")).toBe(true);
  });

  it("an old check-in is not this week's news, and hides older ones too", () => {
    const old = painResponse(sore, { submittedAt: ago(8) });
    const older = painResponse(sore, { id: "older", submittedAt: ago(20) });
    expect(latestCheckIn([old, older], NOW)).toBeNull();
    // Exactly 7 days back still counts; a bad timestamp never does.
    const edge = painResponse(sore, { submittedAt: ago(7) });
    expect(latestCheckIn([edge], NOW)).toBe(edge);
    const bad = painResponse(sore, { submittedAt: "not a date" });
    expect(latestCheckIn([bad], NOW)).toBeNull();
    // Notes rows only come from the fresh one.
    const rows = weekRows(client(), null, latestCheckIn([old], NOW), NOW);
    expect(rows.some((r) => r.value === "“knee a bit sore”")).toBe(false);
    const fresh = weekRows(
      client(),
      null,
      latestCheckIn([painResponse(sore, { submittedAt: ago(1) })], NOW),
      NOW,
    );
    expect(fresh.some((r) => r.value === "“knee a bit sore”")).toBe(true);
  });
});

describe("useMinuteClock", () => {
  it("ticks every minute and stops when unmounted", () => {
    vi.useFakeTimers({ now: NOW });
    const { result, unmount } = renderHook(() => useMinuteClock());
    expect(result.current).toBe(NOW);
    act(() => {
      vi.advanceTimersByTime(WEEK_CLOCK_MS);
    });
    expect(result.current).toBe(NOW + WEEK_CLOCK_MS);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("clientWeek helpers", () => {
  it("writes the next session the canvas way: kind, or the workout", () => {
    const s = session({
      startsAt: new Date(2026, 11, 4, 12, 30).toISOString(),
      kind: "video",
      workout: null,
    });
    expect(weekSessionLine(s)).toBe("Fri 12:30 · video");
    expect(weekSessionLine({ ...s, kind: "in_person" })).toBe(
      "Fri 12:30 · in person",
    );
    expect(
      weekSessionLine({ ...s, workout: { id: "w", name: "Upper B" } }),
    ).toBe("Fri 12:30 · Upper B");
  });

  it("sessions read 'x of y', or the count with no target", () => {
    const t = { done: 3, target: 4, label: "", state: "behind" as const };
    expect(sessionsFigure(t)).toBe("3 of 4");
    expect(sessionsFigure({ ...t, target: null, state: "noTarget" })).toBe("3");
  });

  it("flags only yes-with-details answers on yes/no questions", () => {
    expect(flaggedAnswers(null)).toEqual([]);
    expect(
      flaggedAnswers(
        painResponse({ value: true, details: " knee a bit sore " }),
      ),
    ).toEqual([{ prompt: "Any pain or injury?", details: "knee a bit sore" }]);
    // No, blank details, a bare boolean, a missing answer: nothing to flag.
    expect(
      flaggedAnswers(painResponse({ value: false, details: "was sore" })),
    ).toEqual([]);
    expect(
      flaggedAnswers(painResponse({ value: true, details: "  " })),
    ).toEqual([]);
    expect(flaggedAnswers(painResponse({ value: true, details: 4 }))).toEqual(
      [],
    );
    expect(flaggedAnswers(painResponse(true))).toEqual([]);
    expect(flaggedAnswers(painResponse(null))).toEqual([]);
    // A text answer is not a flag, even when it reads like one.
    expect(flaggedAnswers(response({ answers: { w3: "sore knee" } }))).toEqual(
      [],
    );
  });

  it("builds the canvas rows in order, training only (never blended)", () => {
    const rows = weekRows(
      client(),
      "Fri 12:30 · video",
      painResponse({ value: true, details: "knee a bit sore" }),
      NOW,
    );
    expect(rows.map((r) => [r.label, r.value, r.tone])).toEqual([
      ["Sessions", "3 of 4", "warn"],
      ["Next", "Fri 12:30 · video", null],
      ["Check-in", "Sent Sun · to review", null],
      ["Any pain or injury?", "“knee a bit sore”", "warn"],
      ["Programme", "Fat loss · wk 3/10", null],
    ]);
    // No calories cell and no blended adherence figure.
    expect(rows.some((r) => /calor|adherence/i.test(r.label))).toBe(false);
  });

  it("met training is plain; reviewed, today and overdue check-ins", () => {
    const met = weekRows(
      client({
        adherenceByArea: {
          training: { done: 4, target: 4, label: "", state: "met" },
        },
        checkIn: {
          state: "reviewed",
          at: new Date(NOW - 3600_000).toISOString(),
        },
      }),
      null,
      null,
      NOW,
    );
    expect(met[0]).toMatchObject({ value: "4 of 4", tone: null });
    expect(met[1]).toMatchObject({ label: "Next", value: "None booked" });
    expect(met[2]).toMatchObject({ value: "Sent today · reviewed" });

    const overdue = weekRows(
      client({
        checkIn: {
          state: "overdue",
          at: new Date(NOW - 3 * DAY).toISOString(),
        },
      }),
      undefined,
      null,
      NOW,
    );
    expect(overdue[1]).toMatchObject({ label: "Next", value: "…" });
    expect(overdue[2]).toMatchObject({
      label: "Check-in",
      value: "Overdue 3 d",
      tone: "bad",
    });
  });

  it("leaves out rows with nothing to say; Programme always answers", () => {
    const bare = weekRows(
      client({
        adherenceByArea: {},
        checkIn: null,
        programmes: [],
        programLabel: null,
      }),
      null,
      null,
      NOW,
    );
    expect(bare.map((r) => [r.label, r.value])).toEqual([
      ["Next", "None booked"],
      ["Programme", "No programme"],
    ]);
    // An older server: no per-area adherence or programmes, a single label.
    const older = weekRows(
      client({
        adherenceByArea: undefined,
        checkIn: undefined,
        programmes: undefined,
        programLabel: "Lean bulk · Wk 6 / 12",
      }),
      null,
      null,
      NOW,
    );
    expect(older.at(-1)).toMatchObject({ value: "Lean bulk · Wk 6 / 12" });
  });
});

describe("ClientWeekPanel", () => {
  it("titles itself with the first name and colours by tone", () => {
    render(
      <div className="persistence-coach">
        <ClientWeekPanel
          clientId={client().id}
          name="Priya Shah"
          rows={weekRows(
            client({
              checkIn: {
                state: "overdue",
                at: new Date(NOW - 2 * DAY).toISOString(),
              },
            }),
            "Fri 12:30 · video",
            null,
            NOW,
          )}
        />
      </div>,
    );
    const panel = screen.getByRole("region", { name: "Priya this week" });
    expect(within(panel).getByText("Priya this week")).toBeTruthy();
    expect(within(panel).getByText("3 of 4").getAttribute("data-tone")).toBe(
      "warn",
    );
    expect(
      within(panel).getByText("Overdue 2 d").getAttribute("data-tone"),
    ).toBe("bad");
    expect(
      within(panel).getByText("Fri 12:30 · video").hasAttribute("data-tone"),
    ).toBe(false);
  });
});

describe("ClientWeekPanelContainer", () => {
  const soon = () => {
    const d = new Date(Date.now() + 2 * DAY);
    d.setHours(12, 30, 0, 0);
    return d;
  };

  it("reads the calendar and the latest check-in for this client", async () => {
    const when = soon();
    const calendar = fakeCalendarApi({
      range: vi.fn().mockResolvedValue({
        from: "",
        to: "",
        asOf: "",
        formsDue: [],
        sessions: [
          // Someone else's earlier session, and a cancelled one: skipped.
          session({
            id: "other",
            startsAt: new Date(Date.now() + DAY).toISOString(),
            attendees: [],
          }),
          session({
            id: "gone",
            startsAt: new Date(Date.now() + DAY).toISOString(),
            cancelledAt: new Date().toISOString(),
          }),
          session({
            startsAt: when.toISOString(),
            kind: "video",
            workout: null,
          }),
        ],
      }),
    });
    const api = fakeApi({
      responses: vi.fn().mockResolvedValue({
        data: [
          // A newer intake form never stands in for the check-in.
          painResponse(
            { value: true, details: "intake, ignored" },
            {
              id: "intake",
              trigger: "on_join",
              submittedAt: new Date().toISOString(),
            },
          ),
          painResponse({ value: true, details: "knee a bit sore" }),
          painResponse({ value: true, details: "older, ignored" }),
        ],
        nextCursor: null,
      }),
    });
    renderCoach(
      withCalendar(<ClientWeekPanelContainer client={client()} />, calendar),
      { route: "/", path: "/", api },
    );
    expect(
      await screen.findByText(`${weekdayName(when)} ${clock(when)} · video`),
    ).toBeTruthy();
    expect(await screen.findByText("“knee a bit sore”")).toBeTruthy();
    expect(screen.queryByText("“older, ignored”")).toBeNull();
    expect(screen.queryByText("“intake, ignored”")).toBeNull();
    expect(api.responses).toHaveBeenCalledWith(CLIENT_ID);
    expect(calendar.range).toHaveBeenCalledTimes(1);
  });

  it("keeps Next current while the page stays open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const start = new Date(Date.now() + 30_000);
    const calendar = fakeCalendarApi({
      range: vi.fn().mockResolvedValue({
        from: "",
        to: "",
        asOf: "",
        formsDue: [],
        sessions: [
          session({
            startsAt: start.toISOString(),
            kind: "video",
            workout: null,
          }),
        ],
      }),
    });
    renderCoach(
      withCalendar(<ClientWeekPanelContainer client={client()} />, calendar),
      { route: "/", path: "/", api: fakeApi() },
    );
    expect(
      await screen.findByText(`${weekdayName(start)} ${clock(start)} · video`),
    ).toBeTruthy();
    // A minute later the session has started: it is no longer "Next".
    act(() => {
      vi.advanceTimersByTime(WEEK_CLOCK_MS);
    });
    expect(await screen.findByText("None booked")).toBeTruthy();
    expect(calendar.range).toHaveBeenCalledTimes(1);
  });

  it("says when the calendar can't load, and drops notes on a failed read", async () => {
    const calendar = fakeCalendarApi({
      range: vi.fn().mockRejectedValue(new Error("down")),
    });
    const api = fakeApi({
      responses: vi.fn().mockRejectedValue(new Error("down")),
    });
    renderCoach(
      withCalendar(<ClientWeekPanelContainer client={client()} />, calendar),
      { route: "/", path: "/", api },
    );
    expect(screen.getByText("…")).toBeTruthy();
    expect(await screen.findByText("Couldn’t load")).toBeTruthy();
    await waitFor(() => expect(api.responses).toHaveBeenCalled());
    expect(screen.getByText("Fat loss · wk 3/10")).toBeTruthy();
    expect(screen.queryByText(/“/)).toBeNull();
  });
});
